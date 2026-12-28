import { useMemo, type ReactElement } from 'react';
import { DoubleSide, MeshStandardMaterial, type BufferGeometry } from 'three';
import type { RoadNetwork } from '#/roads/network';
import {
    DEPOT_LOT,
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
import { miniatureMaterial } from '#/scene/models/modelParts';
import {
    createDepotDrivewayGeometry,
    DEPOT_LOT_ELEVATION,
} from '#/scene/roadService/depotGeometry';
import {
    getDepotMarkingGeometry,
    getDepotModelGeometry,
} from '#/scene/roadService/depotModelGeometry';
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
                <mesh
                    castShadow
                    dispose={null}
                    geometry={getDepotModelGeometry()}
                    material={
                        tint === null
                            ? miniatureMaterial
                            : getTintMaterial(tint)
                    }
                    position-y={DEPOT_LOT_ELEVATION}
                    receiveShadow
                />
                <mesh dispose={null} geometry={getDepotMarkingGeometry()}>
                    <meshBasicMaterial
                        opacity={tint === null ? 1 : PREVIEW_OPACITY}
                        transparent={tint !== null}
                        vertexColors
                    />
                </mesh>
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
