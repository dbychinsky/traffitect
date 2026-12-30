import type { RoadNodeId, RoadSegmentId } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    findEntryLaneEndpoints,
    findExitLaneEndpoints,
    type LaneEndpoint,
} from '#/traffic/routing/laneEndpoints';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';
import {
    findShortestRoute,
    type RouteSearchOptions,
} from '#/traffic/routing/routeFinder';

/**
 * Identifies a scenario traffic location independently of generated lane IDs.
 */
export type TrafficLocationId = string;

/**
 * Stores editable demand weights by stable scenario relationship ID.
 */
export type ScenarioTrafficDemandWeights = Readonly<Record<string, number>>;

/**
 * Identifies the kind of place represented by a scenario traffic location.
 */
export type TrafficLocationType =
    'employment' | 'external-connection' | 'residential';

/**
 * References a road segment boundary used by a traffic location.
 */
export interface TrafficLocationRoadAccess {
    readonly nodeId: RoadNodeId;
    readonly segmentId: RoadSegmentId;
}

/**
 * Describes whether trips can enter or leave a traffic location.
 */
export interface TrafficLocationCapabilities {
    readonly canArrive: boolean;
    readonly canDepart: boolean;
}

/**
 * Describes a semantic scenario location and its road access points.
 */
export interface ScenarioTrafficLocation {
    readonly accessPoints: readonly TrafficLocationRoadAccess[];
    readonly capabilities: TrafficLocationCapabilities;
    readonly displayName: string;
    readonly id: TrafficLocationId;
    /**
     * Scenery objects with parking spaces where trips start and end.
     *
     * A residential location owns one car for each of its spaces. A location
     * with this list does not use its access points.
     */
    readonly parkingIds?: readonly string[];
    readonly type: TrafficLocationType;
}

/**
 * Identifies the role of an origin-destination relationship.
 */
export type ScenarioTrafficRelationshipKind =
    'limited-background' | 'limited-reverse' | 'primary-commute';

/**
 * Describes one scenario trip relationship without scheduling demand.
 */
export interface ScenarioTrafficRelationship {
    readonly destinationLocationId: TrafficLocationId;
    readonly id: string;
    readonly kind: ScenarioTrafficRelationshipKind;
    readonly originLocationId: TrafficLocationId;
    readonly weight: number;
}

/**
 * Explains why a traffic location has no usable lane access in one direction.
 */
export type TrafficLocationAccessUnavailableReason =
    | 'arrival-not-supported'
    | 'departure-not-supported'
    | 'no-road-access'
    | 'road-access-unavailable';

/**
 * Reports current lane access for one traffic location.
 */
export type TrafficLocationLaneResolution =
    | {
          readonly laneEndpoints: readonly LaneEndpoint[];
          readonly locationId: TrafficLocationId;
          readonly status: 'available';
      }
    | {
          readonly locationId: TrafficLocationId;
          readonly reason: TrafficLocationAccessUnavailableReason;
          readonly status: 'unavailable';
      };

/**
 * Explains why an origin-destination route cannot currently be resolved.
 */
export type ScenarioTrafficRouteUnavailableReason =
    | 'destination-access-unavailable'
    | 'origin-access-unavailable'
    | 'same-location'
    | 'unknown-destination'
    | 'unknown-origin'
    | 'unreachable';

/**
 * Reports a current legal route between two semantic traffic locations.
 */
export type ScenarioTrafficRouteResolution =
    | {
          readonly destinationLocationId: TrafficLocationId;
          readonly originLocationId: TrafficLocationId;
          readonly alternatives: readonly CalculatedRoute[];
          readonly route: CalculatedRoute;
          readonly status: 'available';
      }
    | {
          readonly destinationLocationId: TrafficLocationId;
          readonly originLocationId: TrafficLocationId;
          readonly reason: 'destination-access-unavailable';
          readonly accessReason: TrafficLocationAccessUnavailableReason;
          readonly status: 'unavailable';
      }
    | {
          readonly destinationLocationId: TrafficLocationId;
          readonly originLocationId: TrafficLocationId;
          readonly reason: 'origin-access-unavailable';
          readonly accessReason: TrafficLocationAccessUnavailableReason;
          readonly status: 'unavailable';
      }
    | {
          readonly destinationLocationId: TrafficLocationId;
          readonly originLocationId: TrafficLocationId;
          readonly reason:
              | 'same-location'
              | 'unknown-destination'
              | 'unknown-origin'
              | 'unreachable';
          readonly status: 'unavailable';
      };

const ROUTE_COST_TIE_EPSILON: number = 0.000001;

/**
 * Resolves departure lanes against the current network and lane graph.
 */
export function resolveTrafficLocationDepartureLanes(
    network: RoadNetwork,
    graph: LaneGraph,
    location: ScenarioTrafficLocation,
): TrafficLocationLaneResolution {
    return resolveTrafficLocationLanes(network, graph, location, 'departure');
}

/**
 * Resolves arrival lanes against the current network and lane graph.
 */
export function resolveTrafficLocationArrivalLanes(
    network: RoadNetwork,
    graph: LaneGraph,
    location: ScenarioTrafficLocation,
): TrafficLocationLaneResolution {
    return resolveTrafficLocationLanes(network, graph, location, 'arrival');
}

/**
 * Resolves the fastest legal route using current location access and graph data.
 */
export function resolveScenarioTrafficRoute(
    network: RoadNetwork,
    graph: LaneGraph,
    locations: readonly ScenarioTrafficLocation[],
    originLocationId: TrafficLocationId,
    destinationLocationId: TrafficLocationId,
    routeOptions: RouteSearchOptions = {},
): ScenarioTrafficRouteResolution {
    const origin: ScenarioTrafficLocation | undefined = locations.find(
        (location) => location.id === originLocationId,
    );
    if (origin === undefined) {
        return {
            destinationLocationId,
            originLocationId,
            reason: 'unknown-origin',
            status: 'unavailable',
        };
    }

    const destination: ScenarioTrafficLocation | undefined = locations.find(
        (location) => location.id === destinationLocationId,
    );
    if (destination === undefined) {
        return {
            destinationLocationId,
            originLocationId,
            reason: 'unknown-destination',
            status: 'unavailable',
        };
    }

    if (origin.id === destination.id) {
        return {
            destinationLocationId,
            originLocationId,
            reason: 'same-location',
            status: 'unavailable',
        };
    }

    const departureResolution: TrafficLocationLaneResolution =
        resolveTrafficLocationDepartureLanes(network, graph, origin);
    if (departureResolution.status === 'unavailable') {
        return {
            accessReason: departureResolution.reason,
            destinationLocationId,
            originLocationId,
            reason: 'origin-access-unavailable',
            status: 'unavailable',
        };
    }

    const arrivalResolution: TrafficLocationLaneResolution =
        resolveTrafficLocationArrivalLanes(network, graph, destination);
    if (arrivalResolution.status === 'unavailable') {
        return {
            accessReason: arrivalResolution.reason,
            destinationLocationId,
            originLocationId,
            reason: 'destination-access-unavailable',
            status: 'unavailable',
        };
    }

    const destinationPositions: readonly RoutingLanePosition[] =
        arrivalResolution.laneEndpoints.map((endpoint) => ({
            distance: endpoint.length,
            laneId: endpoint.laneId,
        }));
    const alternatives: readonly CalculatedRoute[] =
        findLocationRouteAlternatives(
            graph,
            departureResolution.laneEndpoints,
            destinationPositions,
            routeOptions,
        );

    const route: CalculatedRoute | undefined = alternatives[0];

    return route === undefined
        ? {
              destinationLocationId,
              originLocationId,
              reason: 'unreachable',
              status: 'unavailable',
          }
        : {
              destinationLocationId,
              originLocationId,
              alternatives,
              route,
              status: 'available',
          };
}

function resolveTrafficLocationLanes(
    network: RoadNetwork,
    graph: LaneGraph,
    location: ScenarioTrafficLocation,
    direction: 'arrival' | 'departure',
): TrafficLocationLaneResolution {
    const isSupported: boolean =
        direction === 'arrival'
            ? location.capabilities.canArrive
            : location.capabilities.canDepart;
    if (!isSupported) {
        return {
            locationId: location.id,
            reason:
                direction === 'arrival'
                    ? 'arrival-not-supported'
                    : 'departure-not-supported',
            status: 'unavailable',
        };
    }

    if (location.accessPoints.length === 0) {
        return {
            locationId: location.id,
            reason: 'no-road-access',
            status: 'unavailable',
        };
    }

    const endpointLanes: readonly LaneEndpoint[] =
        direction === 'departure'
            ? findEntryLaneEndpoints(graph)
            : findExitLaneEndpoints(graph);
    const availableLanes: readonly LaneEndpoint[] = resolveMatchingAccessLanes(
        network,
        graph,
        location.accessPoints,
        endpointLanes,
        direction,
    );

    return availableLanes.length === 0
        ? {
              locationId: location.id,
              reason: 'road-access-unavailable',
              status: 'unavailable',
          }
        : {
              laneEndpoints: availableLanes,
              locationId: location.id,
              status: 'available',
          };
}

/**
 * Returns the road that serves an access point now.
 *
 * Building a side road splits a road, and the piece at the access point can get
 * a new ID. The only road at the node is then the same street.
 */
export function findAccessSegmentId(
    network: RoadNetwork,
    { nodeId, segmentId }: TrafficLocationRoadAccess,
): RoadSegmentId | null {
    const connected = network.segments.filter(
        (segment) =>
            segment.startNodeId === nodeId || segment.endNodeId === nodeId,
    );
    if (connected.some((segment) => segment.id === segmentId)) {
        return segmentId;
    }

    return connected.length === 1 ? connected[0].id : null;
}

function resolveMatchingAccessLanes(
    network: RoadNetwork,
    graph: LaneGraph,
    accessPoints: readonly TrafficLocationRoadAccess[],
    endpointLanes: readonly LaneEndpoint[],
    direction: 'arrival' | 'departure',
): readonly LaneEndpoint[] {
    const accessSegments: readonly (readonly [RoadNodeId, RoadSegmentId])[] =
        accessPoints.flatMap((accessPoint) => {
            const segmentId: RoadSegmentId | null = findAccessSegmentId(
                network,
                accessPoint,
            );

            return segmentId === null
                ? []
                : [[accessPoint.nodeId, segmentId] as const];
        });
    const lanesById: ReadonlyMap<string, Lane> = new Map(
        graph.lanes.map((lane) => [lane.id, lane]),
    );

    return endpointLanes.filter((endpoint) => {
        const lane: Lane | undefined = lanesById.get(endpoint.laneId);
        if (lane === undefined) {
            return false;
        }

        return accessSegments.some(
            ([nodeId, segmentId]) =>
                lane.segmentId === segmentId &&
                (direction === 'departure'
                    ? lane.startNodeId === nodeId
                    : lane.endNodeId === nodeId),
        );
    });
}

function findLocationRouteAlternatives(
    graph: LaneGraph,
    departures: readonly LaneEndpoint[],
    destinations: readonly RoutingLanePosition[],
    routeOptions: RouteSearchOptions,
): readonly CalculatedRoute[] {
    const routesByKey: Map<string, CalculatedRoute> = new Map();

    for (const departure of departures) {
        const start: RoutingLanePosition = {
            distance: 0,
            laneId: departure.laneId,
        };
        for (const destination of destinations) {
            const result = findShortestRoute(
                graph,
                start,
                destination,
                routeOptions,
            );
            if (result.success) {
                routesByKey.set(createRouteKey(result.route), result.route);
            }
        }
    }

    return [...routesByKey.values()].sort(compareRoutes);
}

function compareRoutes(
    first: CalculatedRoute,
    second: CalculatedRoute,
): number {
    if (
        Math.abs(first.costSeconds - second.costSeconds) >
        ROUTE_COST_TIE_EPSILON
    ) {
        return first.costSeconds < second.costSeconds ? -1 : 1;
    }

    return compareRouteKeys(first, second);
}

function createRouteKey(route: CalculatedRoute): string {
    return [
        route.start.laneId,
        ...route.steps.map((step) => `${step.kind}:${step.id}`),
        route.destination.laneId,
    ].join('|');
}

function compareRouteKeys(
    first: CalculatedRoute,
    second: CalculatedRoute,
): number {
    const firstKey: string = first.steps
        .map((step) => `${step.kind}:${step.id}`)
        .join('|');
    const secondKey: string = second.steps
        .map((step) => `${step.kind}:${step.id}`)
        .join('|');

    return (
        firstKey.localeCompare(secondKey) ||
        first.start.laneId.localeCompare(second.start.laneId) ||
        first.destination.laneId.localeCompare(second.destination.laneId)
    );
}
