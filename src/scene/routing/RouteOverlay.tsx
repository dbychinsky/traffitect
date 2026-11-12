import { useMemo, type ReactElement } from 'react';
import type { RoadPoint } from '#/roads/model';
import { ScenePathLine } from '#/scene/lanes/ScenePathLine';
import { sceneColors } from '#/shared/theme/colors';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useVehicleRoutingStore } from '#/state/vehicleRoutingStore';
import type { RoutingLanePosition } from '#/traffic/routing/model';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { resolveVehicleRoutePaths } from '#/traffic/vehicles/routePaths';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
} from '#/traffic/vehicles/vehiclePath';

const ROUTE_ELEVATION: number = 0.24;
const ROUTE_MARKER_ELEVATION: number = 0.27;
const ROUTE_MARKER_RADIUS: number = 0.17;

/** Renders the selected endpoints and physical ordered paths of the calculated route. */
export function RouteOverlay(): ReactElement | null {
    const network = useRoadEditorStore((state) => state.network);
    const destination = useVehicleRoutingStore((state) => state.destination);
    const route = useVehicleRoutingStore((state) => state.route);
    const start = useVehicleRoutingStore((state) => state.start);
    const graph: LaneGraph = useMemo(() => buildLaneGraph(network), [network]);
    const paths = useMemo(
        () => (route === null ? [] : resolveVehicleRoutePaths(graph, route)),
        [graph, route],
    );
    const startPoint: RoadPoint | null = useMemo(
        () => getRoutingPositionPoint(graph, start),
        [graph, start],
    );
    const destinationPoint: RoadPoint | null = useMemo(
        () => getRoutingPositionPoint(graph, destination),
        [destination, graph],
    );

    if (route === null && startPoint === null && destinationPoint === null) {
        return null;
    }

    const routeStartPoint: RoadPoint | undefined = paths[0]?.metrics.points[0];
    const routeDestinationPoint: RoadPoint | undefined = paths
        .at(-1)
        ?.metrics.points.at(-1);

    return (
        <group raycast={ignoreRaycast}>
            {paths.map((path, index) => (
                <ScenePathLine
                    key={`${path.step.kind}:${path.step.id}:${index}`}
                    color={sceneColors.routePath}
                    elevation={ROUTE_ELEVATION}
                    opacity={0.9}
                    points={path.metrics.points}
                />
            ))}
            {routeStartPoint === undefined && startPoint === null ? null : (
                <RouteMarker
                    color={sceneColors.routeStart}
                    point={routeStartPoint ?? startPoint!}
                />
            )}
            {routeDestinationPoint === undefined &&
            destinationPoint === null ? null : (
                <RouteMarker
                    color={sceneColors.routeDestination}
                    point={routeDestinationPoint ?? destinationPoint!}
                />
            )}
        </group>
    );
}

interface RouteMarkerProps {
    readonly color: string;
    readonly point: RoadPoint;
}

function RouteMarker({ color, point }: RouteMarkerProps): ReactElement {
    return (
        <mesh position={[point.x, ROUTE_MARKER_ELEVATION, point.z]}>
            <sphereGeometry args={[ROUTE_MARKER_RADIUS, 12, 8]} />
            <meshBasicMaterial color={color} />
        </mesh>
    );
}

function ignoreRaycast(): void {}

function getRoutingPositionPoint(
    graph: LaneGraph,
    position: RoutingLanePosition | null,
): RoadPoint | null {
    if (position === null) {
        return null;
    }

    const lane = graph.lanes.find(
        (candidate) => candidate.id === position.laneId,
    );

    if (lane === undefined) {
        return null;
    }

    const metrics = createVehiclePathMetrics(lane.centerline);

    if (metrics === null) {
        return null;
    }

    return sampleVehiclePath(metrics, position.distance).position;
}
