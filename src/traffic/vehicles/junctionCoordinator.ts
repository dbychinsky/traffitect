import type { LaneConnectionId, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    buildIntersectionConflicts,
    buildIntersectionPriorities,
    type IntersectionPriorityDecisionEntry,
} from '#/traffic/intersections';

/** Describes one vehicle that is approaching or occupying a junction movement. */
export interface JunctionVehicleState {
    readonly connectionId: LaneConnectionId;
    readonly id: string;
    readonly isInConnection: boolean;
}

/** Coordinates conflicting junction movements for one immutable lane graph. */
export class JunctionCoordinator {
    private readonly decisionsByPair: ReadonlyMap<
        string,
        IntersectionPriorityDecisionEntry
    >;

    constructor(graph: LaneGraph) {
        const conflicts = buildIntersectionConflicts(graph);
        const priorities = buildIntersectionPriorities(graph, conflicts);
        this.decisionsByPair = new Map(
            priorities.decisions.map((decision) => [
                createConnectionPairKey(
                    decision.firstConnectionId,
                    decision.secondConnectionId,
                ),
                decision,
            ]),
        );
    }

    /** Returns approaching vehicles that must wait before entering a connection. */
    getYieldingVehicleIds(
        vehicles: readonly JunctionVehicleState[],
    ): ReadonlySet<string> {
        const yieldingVehicleIds: Set<string> = new Set();

        for (const vehicle of vehicles) {
            if (vehicle.isInConnection) {
                continue;
            }

            if (this.mustYield(vehicle, vehicles)) {
                yieldingVehicleIds.add(vehicle.id);
            }
        }

        return yieldingVehicleIds;
    }

    private mustYield(
        vehicle: JunctionVehicleState,
        vehicles: readonly JunctionVehicleState[],
    ): boolean {
        return vehicles.some(
            (other) =>
                other.id !== vehicle.id && this.mustYieldTo(vehicle, other),
        );
    }

    private mustYieldTo(
        vehicle: JunctionVehicleState,
        other: JunctionVehicleState,
    ): boolean {
        const decision: IntersectionPriorityDecisionEntry | undefined =
            this.decisionsByPair.get(
                createConnectionPairKey(
                    vehicle.connectionId,
                    other.connectionId,
                ),
            );

        if (decision === undefined) {
            return false;
        }

        if (other.isInConnection) {
            return true;
        }

        return getYieldingConnectionId(decision) === vehicle.connectionId;
    }
}

function getYieldingConnectionId(
    decision: IntersectionPriorityDecisionEntry,
): LaneConnectionId {
    if (decision.decision === 'first-yields') {
        return decision.firstConnectionId;
    }

    if (decision.decision === 'second-yields') {
        return decision.secondConnectionId;
    }

    return decision.firstConnectionId.localeCompare(
        decision.secondConnectionId,
    ) <= 0
        ? decision.secondConnectionId
        : decision.firstConnectionId;
}

function createConnectionPairKey(
    firstConnectionId: LaneConnectionId,
    secondConnectionId: LaneConnectionId,
): string {
    return firstConnectionId.localeCompare(secondConnectionId) <= 0
        ? `${firstConnectionId}|${secondConnectionId}`
        : `${secondConnectionId}|${firstConnectionId}`;
}
