import { useMemo, type ReactElement } from 'react';
import { DoubleSide, MeshStandardMaterial, type BufferGeometry } from 'three';
import type { RoadNetwork } from '#/roads/network';
import {
    DEPOT_BUILDING,
    DEPOT_GATE_CENTERS,
    DEPOT_GATE_WIDTH,
    DEPOT_LOT,
    DEPOT_PARKING,
    DEPOT_PARKING_SPACE_COUNT,
    getDepotLotPolygon,
    getDepotParkingSpaces,
    type DepotParkingSpace,
    type RoadServiceDepot,
} from '#/roadService/depot';
import {
    resolveDepotDriveways,
    type DepotDriveway,
} from '#/roadService/depotPlacement';
import type { WorkingServiceVehicle } from '#/roadService/serviceVehicles';
import { findWorkingVehicle } from '#/roadService/workZone';
import {
    createDepotDrivewayGeometry,
    DEPOT_LOT_ELEVATION,
} from '#/scene/roadService/depotGeometry';
import { WorkZoneModel } from '#/scene/roadService/workZone/WorkZoneModel';
import { ServiceVehicleModel } from '#/scene/roadService/vehicles/ServiceVehicleModel';
import { AsphaltMaterial } from '#/scene/roads/AsphaltMaterial';
import { createPolygonGeometry } from '#/scene/roads/roadRenderGeometry';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';
import { sceneColors } from '#/shared/theme/colors';
import {
    useDepotPlacementPreview,
    useDepotRemovalTarget,
    useWorkDepot,
    useWorkZonePreview,
} from '#/state/depotActions';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const BUILDING_HEIGHT: number = 0.72;
const ROOF_HEIGHT: number = 0.07;
const ROOF_OVERHANG: number = 0.08;
const BORDER_WIDTH: number = 0.08;
const BORDER_HEIGHT: number = 0.07;
const LINE_WIDTH: number = 0.05;
const LINE_ELEVATION: number = DEPOT_LOT_ELEVATION + 0.008;
const FACADE_DEPTH: number = 0.03;
/** Frame around the lot, visible because it lies just below it. */
const SELECTION_WIDTH: number = 0.12;
const SELECTION_ELEVATION: number = DEPOT_LOT_ELEVATION - 0.015;
const PREVIEW_OPACITY: number = 0.55;

const tintMaterials: Map<string, MeshStandardMaterial> = new Map();

/**
 * Renders the placed depots with their work zones and the preview of the depot
 * tool.
 */
export function RoadServiceDepots(): ReactElement {
    const depots = useRoadEditorStore((state) => state.depots);
    const network = useRoadEditorStore((state) => state.network);
    const preview = useDepotPlacementPreview();
    const removalTarget = useDepotRemovalTarget();
    const workDepot = useWorkDepot();
    const workZonePreview = useWorkZonePreview();

    return (
        <group name="road-service-depots">
            {depots.map((depot) => (
                <PlacedDepot
                    key={depot.id}
                    depot={depot}
                    isRemovalTarget={depot.id === removalTarget?.id}
                    isSelected={depot.id === workDepot?.id}
                    network={network}
                />
            ))}
            {preview === null ? null : (
                <DepotModel
                    depot={preview.depot}
                    driveways={preview.driveways}
                    tint={
                        preview.error === null
                            ? sceneColors.roadPreviewValid
                            : sceneColors.roadPreviewInvalid
                    }
                />
            )}
            {workZonePreview === null ? null : (
                <WorkZoneModel
                    material={getTintMaterial(
                        workZonePreview.error === null
                            ? sceneColors.roadPreviewValid
                            : sceneColors.roadPreviewInvalid,
                    )}
                    vehicleKind="service-car"
                    zone={workZonePreview.zone}
                />
            )}
        </group>
    );
}

function PlacedDepot({
    depot,
    isRemovalTarget,
    isSelected,
    network,
}: {
    readonly depot: RoadServiceDepot;
    readonly isRemovalTarget: boolean;
    readonly isSelected: boolean;
    readonly network: RoadNetwork;
}): ReactElement {
    const driveways: readonly DepotDriveway[] = useMemo(
        () => resolveDepotDriveways(network, depot),
        [depot, network],
    );

    const tint: string | null = isRemovalTarget
        ? sceneColors.roadRemoval
        : null;
    const working: WorkingServiceVehicle | null = findWorkingVehicle(depot);

    return (
        <>
            <DepotModel depot={depot} driveways={driveways} tint={tint} />
            {working === null ? null : (
                <WorkZoneModel
                    material={tint === null ? undefined : getTintMaterial(tint)}
                    vehicleKind={working.kind}
                    zone={working.workZone}
                />
            )}
            {isSelected ? <SelectionFrame depot={depot} /> : null}
        </>
    );
}

/** Marks the depot that sends the next service car. */
function SelectionFrame({
    depot,
}: {
    readonly depot: RoadServiceDepot;
}): ReactElement {
    return (
        <mesh
            position={[depot.position.x, SELECTION_ELEVATION, depot.position.z]}
            rotation={[-Math.PI / 2, 0, depot.rotationRadians]}
        >
            <planeGeometry
                args={[
                    DEPOT_LOT.width + SELECTION_WIDTH * 2,
                    DEPOT_LOT.depth + SELECTION_WIDTH * 2,
                ]}
            />
            <meshBasicMaterial color={sceneColors.serviceDepotSelection} />
        </mesh>
    );
}

interface DepotModelProps {
    readonly depot: RoadServiceDepot;
    readonly driveways: readonly DepotDriveway[];
    /** Replaces all materials with one transparent editor colour. */
    readonly tint: string | null;
}

function DepotModel({ depot, driveways, tint }: DepotModelProps): ReactElement {
    const lotGeometry: BufferGeometry = useMemo(
        () =>
            createPolygonGeometry(
                getDepotLotPolygon(depot),
                DEPOT_LOT_ELEVATION,
            ),
        [depot],
    );
    useResourceDisposal(lotGeometry, disposeResource);

    return (
        <>
            <mesh geometry={lotGeometry} receiveShadow>
                <PavementMaterial tint={tint} />
            </mesh>
            <ParkedVehicles depot={depot} tint={tint} />
            {driveways.map((driveway) => (
                <Driveway key={driveway.kind} driveway={driveway} tint={tint} />
            ))}
            <group
                position={[depot.position.x, 0, depot.position.z]}
                rotation-y={depot.rotationRadians}
            >
                <Building tint={tint} />
                <ParkingLines tint={tint} />
                <LotBorder tint={tint} />
            </group>
        </>
    );
}

function ParkedVehicles({
    depot,
    tint,
}: {
    readonly depot: RoadServiceDepot;
} & TintProps): ReactElement {
    const spaces: readonly DepotParkingSpace[] = getDepotParkingSpaces(depot);

    return (
        <>
            {depot.vehicles.map(({ id, kind, parkingSpaceId, state }) => {
                if (state !== 'parked') return null;
                const space: DepotParkingSpace | undefined = spaces.find(
                    (item) => item.id === parkingSpaceId,
                );
                if (space === undefined) return null;

                return (
                    <ServiceVehicleModel
                        key={id}
                        headingRadians={space.headingRadians}
                        kind={kind}
                        material={
                            tint === null ? undefined : getTintMaterial(tint)
                        }
                        position={[
                            space.center.x,
                            DEPOT_LOT_ELEVATION,
                            space.center.z,
                        ]}
                    />
                );
            })}
        </>
    );
}

function Driveway({
    driveway,
    tint,
}: {
    readonly driveway: DepotDriveway;
    readonly tint: string | null;
}): ReactElement {
    const geometry: BufferGeometry = useMemo(
        () => createDepotDrivewayGeometry(driveway),
        [driveway],
    );
    useResourceDisposal(geometry, disposeResource);

    return (
        <mesh geometry={geometry} receiveShadow>
            <PavementMaterial tint={tint} />
        </mesh>
    );
}

interface TintProps {
    readonly tint: string | null;
}

function Building({ tint }: TintProps): ReactElement {
    const { centerX, centerZ, depth, width } = DEPOT_BUILDING;
    const wallY: number = DEPOT_LOT_ELEVATION + BUILDING_HEIGHT / 2;
    const facadeZ: number = centerZ - depth / 2;

    return (
        <>
            <Box
                color={sceneColors.depotWall}
                position={[centerX, wallY, centerZ]}
                size={[width, BUILDING_HEIGHT, depth]}
                tint={tint}
            />
            <Box
                color={sceneColors.depotRoof}
                position={[
                    centerX,
                    DEPOT_LOT_ELEVATION + BUILDING_HEIGHT + ROOF_HEIGHT / 2,
                    centerZ,
                ]}
                size={[
                    width + ROOF_OVERHANG * 2,
                    ROOF_HEIGHT,
                    depth + ROOF_OVERHANG * 2,
                ]}
                tint={tint}
            />
            <Box
                color={sceneColors.depotAccent}
                position={[centerX, DEPOT_LOT_ELEVATION + 0.64, facadeZ]}
                size={[width, 0.09, FACADE_DEPTH]}
                tint={tint}
            />
            {[-0.85, 0.05].map((x) => (
                <Box
                    key={x}
                    color={sceneColors.depotDoor}
                    position={[
                        centerX + x,
                        DEPOT_LOT_ELEVATION + 0.27,
                        facadeZ,
                    ]}
                    size={[0.75, 0.54, FACADE_DEPTH]}
                    tint={tint}
                />
            ))}
            <Box
                color={sceneColors.depotWindow}
                position={[centerX + 0.92, DEPOT_LOT_ELEVATION + 0.36, facadeZ]}
                size={[0.55, 0.24, FACADE_DEPTH]}
                tint={tint}
            />
        </>
    );
}

function ParkingLines({ tint }: TintProps): ReactElement {
    const { centerX, centerZ, depth, width } = DEPOT_PARKING;
    const left: number = centerX - width / 2;

    return (
        <>
            {Array.from(
                { length: DEPOT_PARKING_SPACE_COUNT + 1 },
                (_, index) => (
                    <Line
                        key={index}
                        position={[
                            left + (index * width) / DEPOT_PARKING_SPACE_COUNT,
                            centerZ,
                        ]}
                        size={[LINE_WIDTH, depth]}
                        tint={tint}
                    />
                ),
            )}
            <Line
                position={[centerX, centerZ + depth / 2]}
                size={[width + LINE_WIDTH, LINE_WIDTH]}
                tint={tint}
            />
        </>
    );
}

function LotBorder({ tint }: TintProps): ReactElement {
    const halfWidth: number = DEPOT_LOT.width / 2;
    const halfDepth: number = DEPOT_LOT.depth / 2;
    const sideX: number = halfWidth - BORDER_WIDTH / 2;
    const endZ: number = halfDepth - BORDER_WIDTH / 2;
    const y: number = DEPOT_LOT_ELEVATION + BORDER_HEIGHT / 2;
    const halfGate: number = DEPOT_GATE_WIDTH / 2;
    const frontRanges: readonly (readonly [number, number])[] = [
        [-halfWidth, DEPOT_GATE_CENTERS.entrance - halfGate],
        [
            DEPOT_GATE_CENTERS.entrance + halfGate,
            DEPOT_GATE_CENTERS.exit - halfGate,
        ],
        [DEPOT_GATE_CENTERS.exit + halfGate, halfWidth],
    ];

    return (
        <>
            {[-sideX, sideX].map((x) => (
                <Box
                    key={x}
                    color={sceneColors.roadCurbTop}
                    position={[x, y, 0]}
                    size={[
                        BORDER_WIDTH,
                        BORDER_HEIGHT,
                        DEPOT_LOT.depth - BORDER_WIDTH * 2,
                    ]}
                    tint={tint}
                />
            ))}
            <Box
                color={sceneColors.roadCurbTop}
                position={[0, y, endZ]}
                size={[DEPOT_LOT.width, BORDER_HEIGHT, BORDER_WIDTH]}
                tint={tint}
            />
            {frontRanges.map(([start, end]) => (
                <Box
                    key={start}
                    color={sceneColors.roadCurbTop}
                    position={[(start + end) / 2, y, -endZ]}
                    size={[end - start, BORDER_HEIGHT, BORDER_WIDTH]}
                    tint={tint}
                />
            ))}
        </>
    );
}

function Box({
    color,
    position,
    size,
    tint,
}: {
    readonly color: string;
    readonly position: readonly [number, number, number];
    readonly size: readonly [number, number, number];
} & TintProps): ReactElement {
    return (
        <mesh castShadow position={[...position]} receiveShadow>
            <boxGeometry args={[...size]} />
            {tint === null ? (
                <meshStandardMaterial color={color} roughness={0.85} />
            ) : (
                <TintMaterial tint={tint} />
            )}
        </mesh>
    );
}

function Line({
    position,
    size,
    tint,
}: {
    readonly position: readonly [number, number];
    readonly size: readonly [number, number];
} & TintProps): ReactElement {
    return (
        <mesh
            position={[position[0], LINE_ELEVATION, position[1]]}
            rotation-x={-Math.PI / 2}
        >
            <planeGeometry args={[...size]} />
            <meshBasicMaterial
                color={sceneColors.roadMarking}
                opacity={tint === null ? 1 : PREVIEW_OPACITY}
                transparent={tint !== null}
            />
        </mesh>
    );
}

function PavementMaterial({ tint }: TintProps): ReactElement {
    return tint === null ? <AsphaltMaterial /> : <TintMaterial tint={tint} />;
}

/** Returns one shared material for each of the few editor colours. */
function getTintMaterial(tint: string): MeshStandardMaterial {
    const existing: MeshStandardMaterial | undefined = tintMaterials.get(tint);
    if (existing !== undefined) return existing;

    const material: MeshStandardMaterial = new MeshStandardMaterial({
        color: tint,
        opacity: PREVIEW_OPACITY,
        transparent: true,
    });
    tintMaterials.set(tint, material);

    return material;
}

function TintMaterial({ tint }: { readonly tint: string }): ReactElement {
    return (
        <meshStandardMaterial
            color={tint}
            opacity={PREVIEW_OPACITY}
            side={DoubleSide}
            transparent
        />
    );
}
