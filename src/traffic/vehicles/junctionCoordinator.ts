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
        const grantedVehicles: JunctionVehicleState[] = [];
        const approachingVehicles: readonly JunctionVehicleState[] = vehicles
            .filter((vehicle) => !vehicle.isInConnection)
            .sort(compareVehicles);

        for (const vehicle of approachingVehicles) {
            if (this.mustYield(vehicle, vehicles)) {
                yieldingVehicleIds.add(vehicle.id);
            }
        }

        for (const cycle of findYieldCycles(
            approachingVehicles,
            (first, second) => this.mustYieldTo(first, second),
        )) {
            const winner: JunctionVehicleState | undefined = cycle.find(
                (candidate) =>
                    !vehicles.some(
                        (other) =>
                            other.isInConnection &&
                            this.hasConflict(candidate, other),
                    ) &&
                    !grantedVehicles.some((other) =>
                        this.hasConflict(candidate, other),
                    ),
            );

            if (winner === undefined) {
                continue;
            }

            grantedVehicles.push(winner);
            yieldingVehicleIds.delete(winner.id);
            for (const other of approachingVehicles) {
                if (other.id !== winner.id && this.hasConflict(winner, other)) {
                    yieldingVehicleIds.add(other.id);
                }
            }
        }

        return yieldingVehicleIds;
    }

    private hasConflict(
        first: JunctionVehicleState,
        second: JunctionVehicleState,
    ): boolean {
        return this.decisionsByPair.has(
            createConnectionPairKey(first.connectionId, second.connectionId),
        );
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

function findYieldCycles(
    vehicles: readonly JunctionVehicleState[],
    isYieldEdge: (
        first: JunctionVehicleState,
        second: JunctionVehicleState,
    ) => boolean,
): readonly (readonly JunctionVehicleState[])[] {
    const vehiclesById: ReadonlyMap<string, JunctionVehicleState> = new Map(
        vehicles.map((vehicle) => [vehicle.id, vehicle]),
    );
    const successorsById: ReadonlyMap<string, readonly string[]> = new Map(
        vehicles.map((vehicle) => [
            vehicle.id,
            vehicles
                .filter(
                    (other) =>
                        other.id !== vehicle.id && isYieldEdge(vehicle, other),
                )
                .map((other) => other.id)
                .sort((first, second) => first.localeCompare(second)),
        ]),
    );
    const indexById: Map<string, number> = new Map();
    const lowLinkById: Map<string, number> = new Map();
    const stack: string[] = [];
    const stackIds: Set<string> = new Set();
    const components: JunctionVehicleState[][] = [];
    let nextIndex: number = 0;

    const visit = (vehicleId: string): void => {
        indexById.set(vehicleId, nextIndex);
        lowLinkById.set(vehicleId, nextIndex);
        nextIndex += 1;
        stack.push(vehicleId);
        stackIds.add(vehicleId);

        for (const successorId of successorsById.get(vehicleId) ?? []) {
            if (!indexById.has(successorId)) {
                visit(successorId);
                lowLinkById.set(
                    vehicleId,
                    Math.min(
                        lowLinkById.get(vehicleId) ?? Number.MAX_SAFE_INTEGER,
                        lowLinkById.get(successorId) ?? Number.MAX_SAFE_INTEGER,
                    ),
                );
            } else if (stackIds.has(successorId)) {
                lowLinkById.set(
                    vehicleId,
                    Math.min(
                        lowLinkById.get(vehicleId) ?? Number.MAX_SAFE_INTEGER,
                        indexById.get(successorId) ?? Number.MAX_SAFE_INTEGER,
                    ),
                );
            }
        }

        if (lowLinkById.get(vehicleId) !== indexById.get(vehicleId)) {
            return;
        }

        const component: JunctionVehicleState[] = [];
        let memberId: string | undefined;

        do {
            memberId = stack.pop();
            if (memberId !== undefined) {
                stackIds.delete(memberId);
                const member: JunctionVehicleState | undefined =
                    vehiclesById.get(memberId);
                if (member !== undefined) {
                    component.push(member);
                }
            }
        } while (memberId !== undefined && memberId !== vehicleId);

        if (component.length > 1) {
            components.push(component.sort(compareVehicles));
        }
    };

    for (const vehicle of vehicles) {
        if (!indexById.has(vehicle.id)) {
            visit(vehicle.id);
        }
    }

    return components.sort((first, second) =>
        first[0].id.localeCompare(second[0].id),
    );
}

function compareVehicles(
    first: JunctionVehicleState,
    second: JunctionVehicleState,
): number {
    return first.id.localeCompare(second.id);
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
