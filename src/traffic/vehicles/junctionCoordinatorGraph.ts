import type { LaneConnectionId } from '#/traffic/lanes/laneGraph';
import type { IntersectionPriorityDecisionEntry } from '#/traffic/intersections/priorityModel';
import type { JunctionVehicleState } from '#/traffic/vehicles/junctionCoordinator';

/**
 * Selects the frontmost vehicle for every physical approach.
 */
export function getFrontmostApproachingVehicles(
    vehicles: readonly JunctionVehicleState[],
): readonly JunctionVehicleState[] {
    const frontmostByApproach: Map<string, JunctionVehicleState> = new Map();

    for (const vehicle of vehicles) {
        if (vehicle.isInConnection) {
            continue;
        }

        const approachKey: string =
            vehicle.approachLaneId ?? vehicle.connectionId;
        const current: JunctionVehicleState | undefined =
            frontmostByApproach.get(approachKey);

        if (
            current === undefined ||
            compareApproachVehicles(vehicle, current) < 0
        ) {
            frontmostByApproach.set(approachKey, vehicle);
        }
    }

    return [...frontmostByApproach.values()].sort(compareApproachVehicles);
}

/**
 * Finds strongly connected yield components in the current approach graph.
 */
export function findYieldCycles(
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

    const visit: (vehicleId: string) => void = (vehicleId: string): void => {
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

/**
 * Resolves deterministic ordering for two approaching vehicles.
 */
export function compareApproachVehicles(
    first: JunctionVehicleState,
    second: JunctionVehicleState,
): number {
    const distanceDifference: number =
        (first.approachDistance ?? Number.POSITIVE_INFINITY) -
        (second.approachDistance ?? Number.POSITIVE_INFINITY);

    return distanceDifference !== 0
        ? distanceDifference
        : compareVehicles(first, second);
}

/**
 * Returns the connection selected as yielding by a priority decision.
 */
export function getYieldingConnectionId(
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

/**
 * Creates an order-independent key for a pair of connections.
 */
export function createConnectionPairKey(
    firstConnectionId: LaneConnectionId,
    secondConnectionId: LaneConnectionId,
): string {
    return firstConnectionId.localeCompare(secondConnectionId) <= 0
        ? `${firstConnectionId}|${secondConnectionId}`
        : `${secondConnectionId}|${firstConnectionId}`;
}

export function compareVehicles(
    first: JunctionVehicleState,
    second: JunctionVehicleState,
): number {
    return first.id.localeCompare(second.id);
}
