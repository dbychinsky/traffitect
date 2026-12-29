import type { RoadNodeId, RoadPoint, RoadSegmentId } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import type {
    ScenarioTrafficLocation,
    TrafficLocationLaneResolution,
} from '#/gameplay/scenarioTraffic';
import {
    findAccessSegmentId,
    resolveTrafficLocationArrivalLanes,
    resolveTrafficLocationDepartureLanes,
} from '#/gameplay/scenarioTraffic';
import type { ParkingPlace } from '#/scenery/parking';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import { resolveParkingAccess } from '#/traffic/parking/parkingAccess';

/**
 * Describes one current or last-known access marker for a scenario location.
 */
export interface ScenarioTrafficAccessMarker {
    readonly arrivalAvailable: boolean;
    readonly departureAvailable: boolean;
    readonly nodeId: RoadNodeId;
    readonly position: RoadPoint;
    readonly segmentId: RoadSegmentId;
}

/**
 * Describes the render positions and current access state of a location.
 */
export interface ScenarioTrafficLocationPresentation {
    readonly accessMarkers: readonly ScenarioTrafficAccessMarker[];
    readonly isAvailable: boolean;
    readonly labelPosition: RoadPoint | null;
    readonly location: ScenarioTrafficLocation;
}

/**
 * Resolves semantic location access against the current network and lane graph.
 *
 * Missing nodes use their initial scenario position only to display an
 * explicitly unavailable marker and preserve the location's visual identity.
 *
 * A location of buildings has a label in their middle and no access markers.
 */
export function resolveScenarioTrafficLocationPresentations(
    network: RoadNetwork,
    graph: LaneGraph,
    locations: readonly ScenarioTrafficLocation[],
    initialNetwork: RoadNetwork,
    parkingPlaces: ReadonlyMap<string, ParkingPlace> = new Map(),
): readonly ScenarioTrafficLocationPresentation[] {
    const currentNodesById = new Map(
        network.nodes.map((node) => [node.id, node] as const),
    );
    const initialNodesById = new Map(
        initialNetwork.nodes.map((node) => [node.id, node] as const),
    );

    return locations.map((location) => {
        if (location.parkingIds !== undefined) {
            const places: readonly ParkingPlace[] = location.parkingIds
                .map((id) => parkingPlaces.get(id))
                .filter((place) => place !== undefined);

            return {
                accessMarkers: [],
                isAvailable: places.some(
                    (place) =>
                        resolveParkingAccess(network, graph, place).arrivals
                            .length > 0,
                ),
                labelPosition: calculateLabelPosition(
                    places.map(({ entrance }) => entrance),
                ),
                location,
            };
        }

        const accessMarkers: readonly ScenarioTrafficAccessMarker[] =
            location.accessPoints.flatMap((accessPoint) => {
                const node =
                    currentNodesById.get(accessPoint.nodeId) ??
                    initialNodesById.get(accessPoint.nodeId);
                if (node === undefined) {
                    return [];
                }

                const accessSegment = {
                    nodeId: accessPoint.nodeId,
                    segmentId:
                        findAccessSegmentId(network, accessPoint) ??
                        accessPoint.segmentId,
                };
                const accessLocation: ScenarioTrafficLocation = {
                    ...location,
                    accessPoints: [accessPoint],
                };
                const arrivalResolution: TrafficLocationLaneResolution =
                    resolveTrafficLocationArrivalLanes(
                        network,
                        graph,
                        accessLocation,
                    );
                const departureResolution: TrafficLocationLaneResolution =
                    resolveTrafficLocationDepartureLanes(
                        network,
                        graph,
                        accessLocation,
                    );

                return [
                    {
                        arrivalAvailable: hasMatchingAccessLane(
                            arrivalResolution,
                            graph,
                            accessSegment,
                        ),
                        departureAvailable: hasMatchingAccessLane(
                            departureResolution,
                            graph,
                            accessSegment,
                        ),
                        nodeId: accessPoint.nodeId,
                        position: node.point,
                        segmentId: accessPoint.segmentId,
                    },
                ];
            });
        const labelPosition: RoadPoint | null =
            calculateLabelPosition(accessMarkers);

        return {
            accessMarkers,
            isAvailable: accessMarkers.some(
                (marker) =>
                    marker.arrivalAvailable || marker.departureAvailable,
            ),
            labelPosition,
            location,
        };
    });
}

function hasMatchingAccessLane(
    resolution: TrafficLocationLaneResolution,
    graph: LaneGraph,
    accessPoint: {
        readonly nodeId: RoadNodeId;
        readonly segmentId: RoadSegmentId;
    },
): boolean {
    if (resolution.status !== 'available') {
        return false;
    }

    const lanesById: ReadonlyMap<string, Lane> = new Map(
        graph.lanes.map((lane) => [lane.id, lane]),
    );

    return resolution.laneEndpoints.some((endpoint) => {
        const lane = lanesById.get(endpoint.laneId);
        return (
            lane?.segmentId === accessPoint.segmentId &&
            (lane.startNodeId === accessPoint.nodeId ||
                lane.endNodeId === accessPoint.nodeId)
        );
    });
}

function calculateLabelPosition(
    accessMarkers: readonly { readonly position: RoadPoint }[],
): RoadPoint | null {
    if (accessMarkers.length === 0) {
        return null;
    }

    const positionTotal = accessMarkers.reduce(
        (total, marker) => ({
            x: total.x + marker.position.x,
            z: total.z + marker.position.z,
        }),
        { x: 0, z: 0 },
    );

    return {
        x: positionTotal.x / accessMarkers.length,
        z: positionTotal.z / accessMarkers.length,
    };
}
