import { useMemo, type ReactElement } from 'react';
import type { RoadPoint } from '#/roads/model';
import { ScenePathLine } from '#/scene/lanes/ScenePathLine';
import { sceneColors } from '#/shared/theme/colors';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    useVehicleRoutingStore,
    type RouteSlotId,
    type VehicleRouteSlot,
} from '#/state/vehicleRoutingStore';
import type { RoutingLanePosition } from '#/traffic/routing/model';
import {
    buildLaneGraph,
    type LaneGraph,
    type Lane,
} from '#/traffic/lanes/laneGraph';
import {
    resolveVehicleRoutePaths,
    type VehicleRoutePath,
} from '#/traffic/vehicles/routePaths';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
    type VehiclePathMetrics,
} from '#/traffic/vehicles/vehiclePath';
import type { RoadNetwork } from '#/roads/network';

const ROUTE_ELEVATION: number = 0.24;
const ROUTE_MARKER_ELEVATION: number = 0.27;
const ROUTE_MARKER_RADIUS: number = 0.17;
const ROUTE_SLOT_IDS: readonly RouteSlotId[] = ['a', 'b'];

/**
 * Renders the selected endpoints and physical paths of both route slots.
 */
export function RouteOverlay(): ReactElement | null {
    const network: RoadNetwork = useRoadEditorStore((state) => state.network);
    const slots: Readonly<Record<RouteSlotId, VehicleRouteSlot>> =
        useVehicleRoutingStore((state) => state.slots);
    const graph: LaneGraph = useMemo(() => buildLaneGraph(network), [network]);
    const routeVisuals: RouteVisualData[] = useMemo(
        () =>
            ROUTE_SLOT_IDS.map((slotId) =>
                createRouteVisual(graph, slotId, slots[slotId]),
            ),
        [graph, slots],
    );

    if (
        routeVisuals.every(
            (visual) =>
                visual.startPoint === null &&
                visual.destinationPoint === null &&
                visual.paths.length === 0,
        )
    ) {
        return null;
    }

    return (
        <group raycast={ignoreRaycast}>
            {routeVisuals.map((visual) => (
                <RouteVisual key={visual.slotId} visual={visual} />
            ))}
        </group>
    );
}

interface RouteVisualData {
    readonly destinationPoint: RoadPoint | null;
    readonly paths: readonly VehicleRoutePath[];
    readonly slotId: RouteSlotId;
    readonly startPoint: RoadPoint | null;
}

interface RouteVisualProps {
    readonly visual: RouteVisualData;
}

function RouteVisual({ visual }: RouteVisualProps): ReactElement {
    const colors: RouteColors = getRouteColors(visual.slotId);
    const routeStartPoint: RoadPoint | undefined =
        visual.paths[0]?.metrics.points[0];
    const routeDestinationPoint: RoadPoint | undefined = visual.paths
        .at(-1)
        ?.metrics.points.at(-1);

    return (
        <group>
            {visual.paths.map((path, index) => (
                <ScenePathLine
                    key={`${path.step.kind}:${path.step.id}:${index}`}
                    color={colors.path}
                    elevation={ROUTE_ELEVATION}
                    opacity={0.9}
                    points={path.metrics.points}
                />
            ))}
            {routeStartPoint === undefined &&
            visual.startPoint === null ? null : (
                <RouteMarker
                    color={colors.start}
                    isDestination={false}
                    point={routeStartPoint ?? visual.startPoint!}
                />
            )}
            {routeDestinationPoint === undefined &&
            visual.destinationPoint === null ? null : (
                <RouteMarker
                    color={colors.destination}
                    isDestination
                    point={routeDestinationPoint ?? visual.destinationPoint!}
                />
            )}
        </group>
    );
}

interface RouteColors {
    readonly destination: string;
    readonly path: string;
    readonly start: string;
}

function getRouteColors(slotId: RouteSlotId): RouteColors {
    return slotId === 'a'
        ? {
              destination: sceneColors.routeADestination,
              path: sceneColors.routeAPath,
              start: sceneColors.routeAStart,
          }
        : {
              destination: sceneColors.routeBDestination,
              path: sceneColors.routeBPath,
              start: sceneColors.routeBStart,
          };
}

interface RouteMarkerProps {
    readonly color: string;
    readonly isDestination: boolean;
    readonly point: RoadPoint;
}

function RouteMarker({
    color,
    isDestination,
    point,
}: RouteMarkerProps): ReactElement {
    return (
        <mesh position={[point.x, ROUTE_MARKER_ELEVATION, point.z]}>
            {isDestination ? (
                <octahedronGeometry args={[ROUTE_MARKER_RADIUS, 0]} />
            ) : (
                <sphereGeometry args={[ROUTE_MARKER_RADIUS, 12, 8]} />
            )}
            <meshBasicMaterial color={color} />
        </mesh>
    );
}

function createRouteVisual(
    graph: LaneGraph,
    slotId: RouteSlotId,
    slot: VehicleRouteSlot,
): RouteVisualData {
    const paths: readonly VehicleRoutePath[] =
        slot.route === null ? [] : resolveVehicleRoutePaths(graph, slot.route);
    const startPoint: RoadPoint | null = getRoutingPositionPoint(
        graph,
        slot.start,
    );
    const destinationPoint: RoadPoint | null = getRoutingPositionPoint(
        graph,
        slot.destination,
    );

    return { destinationPoint, paths, slotId, startPoint };
}

function ignoreRaycast(): void {}

function getRoutingPositionPoint(
    graph: LaneGraph,
    position: RoutingLanePosition | null,
): RoadPoint | null {
    if (position === null) {
        return null;
    }

    const lane: Lane | undefined = graph.lanes.find(
        (candidate) => candidate.id === position.laneId,
    );

    if (lane === undefined) {
        return null;
    }

    const metrics: VehiclePathMetrics | null = createVehiclePathMetrics(
        lane.centerline,
    );

    if (metrics === null) {
        return null;
    }

    return sampleVehiclePath(metrics, position.distance).position;
}
