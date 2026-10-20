import type { LaneGraph } from '#/routing/laneGraph';
import {
    findDirectedLaneRoute,
    type DirectedLaneRouteResult,
    type FoundDirectedLaneRoute,
    type LaneRouteEndpoint,
} from '#/routing/laneRouter';

/** Describes one deterministic origin-destination demand in vehicles per hour. */
export interface TrafficDemand {
    readonly id: string;
    readonly origin: LaneRouteEndpoint;
    readonly destination: LaneRouteEndpoint;
    readonly rateVehiclesPerHour: number;
}

/** Explains why a demand could not be assigned to a directed lane route. */
export type TrafficDemandRejectionReason =
    'empty-id' | 'duplicate-id' | 'negative-rate' | 'non-finite-rate';

/** Reports a demand that was assigned to a stable directed route. */
export interface AssignedTrafficDemand {
    readonly kind: 'assigned';
    readonly demandId: string;
    readonly rateVehiclesPerHour: number;
    readonly route: FoundDirectedLaneRoute;
}

/** Reports a demand with invalid local input. */
export interface InvalidTrafficDemand {
    readonly kind: 'invalid-demand';
    readonly demandId: string;
    readonly reason: TrafficDemandRejectionReason;
}

/** Reports a valid demand that intentionally contributes no requested flow. */
export interface ZeroTrafficDemand {
    readonly kind: 'zero-demand';
    readonly demandId: string;
}

/** Reports a demand endpoint that is not present in the lane graph. */
export interface InvalidTrafficEndpoint {
    readonly kind: 'invalid-endpoint';
    readonly demandId: string;
    readonly endpoint: 'origin' | 'destination';
    readonly id: string;
}

/** Reports a demand blocked by one or more currently closed source segments. */
export interface ClosedTrafficDemand {
    readonly kind: 'closed';
    readonly demandId: string;
    readonly closedSegmentIds: readonly string[];
}

/** Reports a valid demand with no directed route in the current topology. */
export interface UnreachableTrafficDemand {
    readonly kind: 'unreachable';
    readonly demandId: string;
}

/** Reports a lane graph that cannot provide a valid route query. */
export interface InvalidTrafficGraph {
    readonly kind: 'invalid-graph';
    readonly demandId: string;
    readonly diagnostics: readonly string[];
}

/** The typed result for one deterministic demand record. */
export type TrafficDemandOutcome =
    | AssignedTrafficDemand
    | InvalidTrafficDemand
    | ZeroTrafficDemand
    | InvalidTrafficEndpoint
    | ClosedTrafficDemand
    | UnreachableTrafficDemand
    | InvalidTrafficGraph;

/** Aggregates requested flow without claiming simulated service or throughput. */
export interface TrafficFlowAssignment {
    readonly outcomes: readonly TrafficDemandOutcome[];
    readonly requestedVehiclesPerHour: number;
    readonly assignedVehiclesPerHour: number;
    readonly laneRequestedVehiclesPerHour: Readonly<Record<string, number>>;
    readonly connectionRequestedVehiclesPerHour: Readonly<
        Record<string, number>
    >;
    readonly junctionRequestedVehiclesPerHour: Readonly<Record<string, number>>;
}

/** Assigns deterministic requested demand to M6 lanes, connections and junctions. */
export function assignTrafficDemand(
    graph: LaneGraph,
    demands: readonly TrafficDemand[],
    unavailableSegmentIds: ReadonlySet<string> = new Set(),
): TrafficFlowAssignment {
    const sortedDemands = [...demands].sort(compareDemands);
    const duplicateIds = findDuplicateIds(sortedDemands);
    const outcomes: TrafficDemandOutcome[] = [];
    const laneRates: Record<string, number> = {};
    const connectionRates: Record<string, number> = {};
    const junctionRates: Record<string, number> = {};
    const connections = new Map(
        graph.connections.map((connection) => [connection.id, connection]),
    );
    let requestedVehiclesPerHour = 0;
    let assignedVehiclesPerHour = 0;

    for (const demand of sortedDemands) {
        const outcome = assignOneDemand(
            graph,
            demand,
            unavailableSegmentIds,
            duplicateIds.has(demand.id),
        );
        outcomes.push(outcome);
        if (outcome.kind === 'assigned') {
            requestedVehiclesPerHour += outcome.rateVehiclesPerHour;
            assignedVehiclesPerHour += outcome.rateVehiclesPerHour;
            addRouteFlow(
                outcome.route,
                outcome.rateVehiclesPerHour,
                connections,
                laneRates,
                connectionRates,
                junctionRates,
            );
        } else if (
            outcome.kind === 'closed' ||
            outcome.kind === 'unreachable' ||
            outcome.kind === 'zero-demand'
        ) {
            requestedVehiclesPerHour += demand.rateVehiclesPerHour;
        }
    }

    return {
        outcomes,
        requestedVehiclesPerHour,
        assignedVehiclesPerHour,
        laneRequestedVehiclesPerHour: laneRates,
        connectionRequestedVehiclesPerHour: connectionRates,
        junctionRequestedVehiclesPerHour: junctionRates,
    };
}

/** Chooses the first reachable deterministic sample OD pair for inspection UI. */
export function createSampleTrafficDemand(
    graph: LaneGraph,
    rateVehiclesPerHour = 600,
): TrafficDemand | undefined {
    const nodeIds = sortedNodeIds(graph);
    for (const origin of nodeIds) {
        for (const destination of [...nodeIds].reverse()) {
            if (origin === destination) {
                continue;
            }
            const route = findDirectedLaneRoute({
                graph,
                origin: { nodeId: origin },
                destination: { nodeId: destination },
            });
            if (route.kind === 'found') {
                return {
                    id: `sample:${origin}->${destination}`,
                    origin: { nodeId: origin },
                    destination: { nodeId: destination },
                    rateVehiclesPerHour,
                };
            }
        }
    }
    return undefined;
}

function assignOneDemand(
    graph: LaneGraph,
    demand: TrafficDemand,
    unavailableSegmentIds: ReadonlySet<string>,
    hasDuplicateId: boolean,
): TrafficDemandOutcome {
    const inputError = validateDemandInput(demand, hasDuplicateId);
    if (inputError !== undefined) {
        return inputError;
    }
    if (demand.rateVehiclesPerHour === 0) {
        return { kind: 'zero-demand', demandId: demand.id };
    }
    const route = findDirectedLaneRoute({
        graph,
        origin: demand.origin,
        destination: demand.destination,
        unavailableSegmentIds,
    });
    return classifyRouteOutcome(graph, demand, route, unavailableSegmentIds);
}

function validateDemandInput(
    demand: TrafficDemand,
    hasDuplicateId: boolean,
): InvalidTrafficDemand | undefined {
    if (demand.id.length === 0) {
        return {
            kind: 'invalid-demand',
            demandId: demand.id,
            reason: 'empty-id',
        };
    }
    if (hasDuplicateId) {
        return {
            kind: 'invalid-demand',
            demandId: demand.id,
            reason: 'duplicate-id',
        };
    }
    if (!Number.isFinite(demand.rateVehiclesPerHour)) {
        return {
            kind: 'invalid-demand',
            demandId: demand.id,
            reason: 'non-finite-rate',
        };
    }
    if (demand.rateVehiclesPerHour < 0) {
        return {
            kind: 'invalid-demand',
            demandId: demand.id,
            reason: 'negative-rate',
        };
    }
    return undefined;
}

function classifyRouteOutcome(
    graph: LaneGraph,
    demand: TrafficDemand,
    route: DirectedLaneRouteResult,
    unavailableSegmentIds: ReadonlySet<string>,
): TrafficDemandOutcome {
    if (route.kind === 'found') {
        return {
            kind: 'assigned',
            demandId: demand.id,
            rateVehiclesPerHour: demand.rateVehiclesPerHour,
            route,
        };
    }
    if (route.kind === 'invalid-endpoint') {
        return {
            kind: 'invalid-endpoint',
            demandId: demand.id,
            endpoint: route.endpoint,
            id: route.id,
        };
    }
    if (route.kind === 'invalid-graph') {
        return {
            kind: 'invalid-graph',
            demandId: demand.id,
            diagnostics: route.diagnostics,
        };
    }
    if (route.kind === 'invalid-closure') {
        return {
            kind: 'closed',
            demandId: demand.id,
            closedSegmentIds: route.ids,
        };
    }
    return isRouteClosed(graph, demand, unavailableSegmentIds)
        ? {
              kind: 'closed',
              demandId: demand.id,
              closedSegmentIds: [...unavailableSegmentIds].sort(compareIds),
          }
        : { kind: 'unreachable', demandId: demand.id };
}

function isRouteClosed(
    graph: LaneGraph,
    demand: TrafficDemand,
    unavailableSegmentIds: ReadonlySet<string>,
): boolean {
    if (unavailableSegmentIds.size === 0) {
        return false;
    }
    const openRoute = findDirectedLaneRoute({
        graph,
        origin: demand.origin,
        destination: demand.destination,
    });
    return openRoute.kind === 'found';
}

function addRouteFlow(
    route: FoundDirectedLaneRoute,
    rateVehiclesPerHour: number,
    connections: ReadonlyMap<string, LaneGraph['connections'][number]>,
    laneRates: Record<string, number>,
    connectionRates: Record<string, number>,
    junctionRates: Record<string, number>,
): void {
    for (const laneId of route.laneIds) {
        laneRates[laneId] = (laneRates[laneId] ?? 0) + rateVehiclesPerHour;
    }
    for (const connectionId of route.connectionIds) {
        connectionRates[connectionId] =
            (connectionRates[connectionId] ?? 0) + rateVehiclesPerHour;
        const connection = connections.get(connectionId);
        if (connection !== undefined) {
            junctionRates[connection.junctionNodeId] =
                (junctionRates[connection.junctionNodeId] ?? 0) +
                rateVehiclesPerHour;
        }
    }
}

function findDuplicateIds(
    demands: readonly TrafficDemand[],
): ReadonlySet<string> {
    const counts = new Map<string, number>();
    for (const demand of demands) {
        counts.set(demand.id, (counts.get(demand.id) ?? 0) + 1);
    }
    return new Set(
        [...counts.entries()]
            .filter(([, count]) => count > 1)
            .map(([id]) => id),
    );
}

function compareDemands(first: TrafficDemand, second: TrafficDemand): number {
    return (
        first.id.localeCompare(second.id) ||
        endpointKey(first.origin).localeCompare(endpointKey(second.origin)) ||
        endpointKey(first.destination).localeCompare(
            endpointKey(second.destination),
        ) ||
        first.rateVehiclesPerHour - second.rateVehiclesPerHour
    );
}

function endpointKey(endpoint: LaneRouteEndpoint): string {
    return 'nodeId' in endpoint
        ? `node:${endpoint.nodeId}`
        : `lane:${endpoint.laneId}`;
}

function sortedNodeIds(graph: LaneGraph): readonly string[] {
    const nodeIds = new Set<string>();
    for (const lane of Object.values(graph.lanes)) {
        nodeIds.add(lane.entryNodeId);
        nodeIds.add(lane.exitNodeId);
    }
    return [...nodeIds].sort(compareIds);
}

function compareIds(first: string, second: string): number {
    return first.localeCompare(second);
}
