import { useMemo, type ReactElement } from 'react';
import {
    DoubleSide,
    Matrix4,
    MeshStandardMaterial,
    type BufferGeometry,
} from 'three';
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
import type {
    ServiceVehicleKind,
    WorkingServiceVehicle,
} from '#/roadService/serviceVehicles';
import { findWorkingVehicle } from '#/roadService/workZone';
import { PLANT_DETAIL_LIMITS } from '#/scene/lod/detailLevels';
import { LodObjects } from '#/scene/lod/LodObjects';
import type { LodObject } from '#/scene/lod/lodInstances';
import {
    createDepotDrivewayGeometry,
    DEPOT_LOT_ELEVATION,
} from '#/scene/roadService/depotGeometry';
import {
    getDepotMarkingGeometry,
    getDepotModel,
    getDepotModelGeometry,
} from '#/scene/roadService/depotModelGeometry';
import { WorkZoneModel } from '#/scene/roadService/workZone/WorkZoneModel';
import { getWorkZoneLodObjects } from '#/scene/roadService/workZone/workZoneLodObjects';
import { ServiceVehicleModel } from '#/scene/roadService/vehicles/ServiceVehicleModel';
import { getServiceVehicleModel } from '#/scene/roadService/vehicles/serviceVehicleGeometry';
import { AsphaltMaterial } from '#/scene/roads/AsphaltMaterial';
import { plantMaterial } from '#/scene/scenery/plants/plantMaterial';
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
    const removalTargetId: string | undefined = removalTarget?.id;
    // A depot that is about to be removed has the colour of the editor.
    const objects: readonly LodObject[] = useMemo(
        () =>
            depots
                .filter(({ id }) => id !== removalTargetId)
                .flatMap(getDepotLodObjects),
        [depots, removalTargetId],
    );
    const plants: readonly LodObject[] = useMemo(
        () =>
            depots
                .filter(({ id }) => id !== removalTargetId)
                .flatMap(getDepotPlants),
        [depots, removalTargetId],
    );

    return (
        <group name="road-service-depots">
            <LodObjects name="road-service-models" objects={objects} />
            <LodObjects
                limits={PLANT_DETAIL_LIMITS}
                material={plantMaterial}
                name="road-service-plants"
                objects={plants}
            />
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
            {working === null || tint === null ? null : (
                <WorkZoneModel
                    material={getTintMaterial(tint)}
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
            {tint === null ? null : (
                <TintedDepotModels depot={depot} tint={tint} />
            )}
            {driveways.map((driveway) => (
                <Driveway key={driveway.kind} driveway={driveway} tint={tint} />
            ))}
            <group
                position={[depot.position.x, 0, depot.position.z]}
                rotation-y={depot.rotationRadians}
            >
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

/** Returns the building, the parked vehicles, and the work zone of a depot. */
function getDepotLodObjects(depot: RoadServiceDepot): readonly LodObject[] {
    const working: WorkingServiceVehicle | null = findWorkingVehicle(depot);

    return [
        {
            matrix: getDepotMatrix(depot),
            model: getDepotModel(),
        },
        ...getParkedVehicles(depot).map(({ kind, space }) => ({
            matrix: new Matrix4()
                .makeRotationY(-space.headingRadians)
                .setPosition(
                    space.center.x,
                    DEPOT_LOT_ELEVATION,
                    space.center.z,
                ),
            model: getServiceVehicleModel(kind),
        })),
        ...(working === null
            ? []
            : getWorkZoneLodObjects(working.workZone, working.kind)),
    ];
}

function getDepotPlants(depot: RoadServiceDepot): readonly LodObject[] {
    const { plants } = getDepotModel();

    return plants === undefined
        ? []
        : [{ matrix: getDepotMatrix(depot), model: plants }];
}

function getDepotMatrix({
    position,
    rotationRadians,
}: RoadServiceDepot): Matrix4 {
    return new Matrix4()
        .makeRotationY(rotationRadians)
        .setPosition(position.x, DEPOT_LOT_ELEVATION, position.z);
}

interface ParkedVehicle {
    readonly id: string;
    readonly kind: ServiceVehicleKind;
    readonly space: DepotParkingSpace;
}

function getParkedVehicles(depot: RoadServiceDepot): readonly ParkedVehicle[] {
    const spaces: readonly DepotParkingSpace[] = getDepotParkingSpaces(depot);

    return depot.vehicles.flatMap(({ id, kind, parkingSpaceId, state }) => {
        const space: DepotParkingSpace | undefined = spaces.find(
            (item) => item.id === parkingSpaceId,
        );

        return state === 'parked' && space !== undefined
            ? [{ id, kind, space }]
            : [];
    });
}

/** Renders the building and the parked vehicles in one editor colour. */
function TintedDepotModels({
    depot,
    tint,
}: {
    readonly depot: RoadServiceDepot;
    readonly tint: string;
}): ReactElement {
    const material: MeshStandardMaterial = getTintMaterial(tint);

    return (
        <>
            {[
                getDepotModelGeometry(),
                // One colour shows no leaves, so a simple shape is enough.
                getDepotModel().plants?.shadow?.near,
            ].map((geometry, index) => (
                <mesh
                    key={index}
                    castShadow
                    dispose={null}
                    geometry={geometry}
                    material={material}
                    position={[
                        depot.position.x,
                        DEPOT_LOT_ELEVATION,
                        depot.position.z,
                    ]}
                    receiveShadow
                    rotation-y={depot.rotationRadians}
                />
            ))}
            {getParkedVehicles(depot).map(({ id, kind, space }) => (
                <ServiceVehicleModel
                    key={id}
                    headingRadians={space.headingRadians}
                    kind={kind}
                    material={material}
                    position={[
                        space.center.x,
                        DEPOT_LOT_ELEVATION,
                        space.center.z,
                    ]}
                />
            ))}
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
