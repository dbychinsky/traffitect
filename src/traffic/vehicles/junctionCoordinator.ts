import type { LaneConnectionId, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    buildIntersectionConflicts,
    buildIntersectionPriorities,
    type IntersectionPriorityDecisionEntry,
} from '#/traffic/intersections';

/** Describes one vehicle that is approaching or occupying a junction movement. */
export interface JunctionVehicleState {
    /** Distance remaining on the approach lane before the connection. */
    readonly approachDistance?: number;
    /** Identifies the physical approach lane shared by alternative movements. */
    readonly approachLaneId?: string;
    readonly connectionId: LaneConnectionId;
    readonly id: string;
    readonly isInConnection: boolean;
    /** Identifies the lane that receives this movement after the junction. */
    readonly receivingLaneId?: string;
}

/** Contains the safe admission result for one fixed simulation step. */
export interface JunctionAdmissionDecision {
    readonly blockedConnectionIds: ReadonlySet<LaneConnectionId>;
    readonly deadlockBreakResolutions: number;
    readonly priorityCycleResolutions: number;
    readonly yieldingVehicleIds: ReadonlySet<string>;
}

/** Coordinates conflicting junction movements for one immutable lane graph. */
export class JunctionCoordinator {
    private readonly decisionsByPair: ReadonlyMap<
        string,
        IntersectionPriorityDecisionEntry
    >;
    private readonly waitingTicksByConnection: Map<LaneConnectionId, number> =
        new Map();
    private readonly activeGrantedConnectionIds: Set<LaneConnectionId> =
        new Set();
    private readonly grantedReceivingLaneByConnection: Map<
        LaneConnectionId,
        string
    > = new Map();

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
        return this.getAdmissionDecision(vehicles).yieldingVehicleIds;
    }

    /** Selects safe movement grants while preserving existing priority rules. */
    getAdmissionDecision(
        vehicles: readonly JunctionVehicleState[],
        blockedConnectionIds: ReadonlySet<LaneConnectionId> = new Set(),
    ): JunctionAdmissionDecision {
        const yieldingVehicleIds: Set<string> = new Set();
        const grantedVehicles: JunctionVehicleState[] = [];
        const approachingVehicles: readonly JunctionVehicleState[] =
            getFrontmostApproachingVehicles(vehicles);
        const coordinationVehicles: readonly JunctionVehicleState[] = [
            ...approachingVehicles,
            ...vehicles.filter((vehicle) => vehicle.isInConnection),
        ];

        this.releaseInactiveGrants(vehicles, approachingVehicles);
        this.updateWaitingTicks(approachingVehicles, blockedConnectionIds);

        for (const vehicle of approachingVehicles) {
            if (
                (!this.activeGrantedConnectionIds.has(vehicle.connectionId) &&
                    blockedConnectionIds.has(vehicle.connectionId)) ||
                this.hasForeignReceivingLaneReservation(vehicle) ||
                this.mustYield(vehicle, coordinationVehicles)
            ) {
                yieldingVehicleIds.add(vehicle.id);
            }
        }

        let priorityCycleResolutions: number = 0;
        let deadlockBreakResolutions: number = 0;

        for (const vehicle of approachingVehicles) {
            if (!this.activeGrantedConnectionIds.has(vehicle.connectionId)) {
                continue;
            }

            grantedVehicles.push(vehicle);
            yieldingVehicleIds.delete(vehicle.id);
            this.addConflictingYielders(
                vehicle,
                approachingVehicles,
                yieldingVehicleIds,
            );
            this.addReceivingLaneReservationYielders(
                vehicle,
                approachingVehicles,
                yieldingVehicleIds,
            );
        }

        for (const cycle of findYieldCycles(
            approachingVehicles,
            (first, second) => this.mustYieldTo(first, second),
        )) {
            if (
                cycle.some((candidate) =>
                    this.activeGrantedConnectionIds.has(candidate.connectionId),
                )
            ) {
                continue;
            }

            const winner: JunctionVehicleState | undefined = [...cycle]
                .filter(
                    (candidate) =>
                        !blockedConnectionIds.has(candidate.connectionId) &&
                        !this.hasForeignReceivingLaneReservation(candidate) &&
                        !vehicles.some(
                            (other) =>
                                other.isInConnection &&
                                this.hasConflict(candidate, other),
                        ) &&
                        !grantedVehicles.some((other) =>
                            this.hasConflict(candidate, other),
                        ),
                )
                .sort((first, second) =>
                    this.compareAdmissionCandidates(first, second),
                )[0];

            if (winner === undefined) {
                continue;
            }

            grantedVehicles.push(winner);
            priorityCycleResolutions += 1;
            this.rememberGrant(winner);
            this.waitingTicksByConnection.set(winner.connectionId, 0);
            yieldingVehicleIds.delete(winner.id);
            this.addConflictingYielders(
                winner,
                approachingVehicles,
                yieldingVehicleIds,
            );
            this.addReceivingLaneReservationYielders(
                winner,
                approachingVehicles,
                yieldingVehicleIds,
            );
        }

        this.grantEligibleApproaches(
            approachingVehicles,
            vehicles,
            blockedConnectionIds,
            grantedVehicles,
            yieldingVehicleIds,
        );

        if (
            priorityCycleResolutions === 0 &&
            grantedVehicles.length === 0 &&
            approachingVehicles.length > 0 &&
            approachingVehicles.every((vehicle) =>
                yieldingVehicleIds.has(vehicle.id),
            )
        ) {
            const winner: JunctionVehicleState | undefined =
                this.selectSafeDeadlockBreak(
                    approachingVehicles,
                    vehicles,
                    blockedConnectionIds,
                );

            if (winner !== undefined) {
                this.rememberGrant(winner);
                this.waitingTicksByConnection.set(winner.connectionId, 0);
                yieldingVehicleIds.delete(winner.id);
                this.addConflictingYielders(
                    winner,
                    approachingVehicles,
                    yieldingVehicleIds,
                );
                this.addReceivingLaneReservationYielders(
                    winner,
                    approachingVehicles,
                    yieldingVehicleIds,
                );
                deadlockBreakResolutions = 1;
            }
        }

        return Object.freeze({
            blockedConnectionIds,
            deadlockBreakResolutions,
            priorityCycleResolutions,
            yieldingVehicleIds,
        });
    }

    /** Clears deterministic fairness state when a simulation is reset. */
    reset(): void {
        this.waitingTicksByConnection.clear();
        this.activeGrantedConnectionIds.clear();
        this.grantedReceivingLaneByConnection.clear();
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

    private updateWaitingTicks(
        vehicles: readonly JunctionVehicleState[],
        blockedConnectionIds: ReadonlySet<LaneConnectionId>,
    ): void {
        const activeConnectionIds: Set<LaneConnectionId> = new Set(
            vehicles.map((vehicle) => vehicle.connectionId),
        );

        for (const connectionId of this.waitingTicksByConnection.keys()) {
            if (!activeConnectionIds.has(connectionId)) {
                this.waitingTicksByConnection.delete(connectionId);
            }
        }

        for (const vehicle of vehicles) {
            if (blockedConnectionIds.has(vehicle.connectionId)) {
                continue;
            }

            this.waitingTicksByConnection.set(
                vehicle.connectionId,
                Math.min(
                    (this.waitingTicksByConnection.get(vehicle.connectionId) ??
                        0) + 1,
                    Number.MAX_SAFE_INTEGER,
                ),
            );
        }
    }

    private compareAdmissionCandidates(
        first: JunctionVehicleState,
        second: JunctionVehicleState,
    ): number {
        const waitingDifference: number =
            (this.waitingTicksByConnection.get(second.connectionId) ?? 0) -
            (this.waitingTicksByConnection.get(first.connectionId) ?? 0);

        if (waitingDifference !== 0) {
            return waitingDifference;
        }

        const distanceDifference: number =
            (first.approachDistance ?? Number.POSITIVE_INFINITY) -
            (second.approachDistance ?? Number.POSITIVE_INFINITY);

        return distanceDifference !== 0
            ? distanceDifference
            : compareVehicles(first, second);
    }

    private addConflictingYielders(
        grantedVehicle: JunctionVehicleState,
        approachingVehicles: readonly JunctionVehicleState[],
        yieldingVehicleIds: Set<string>,
    ): void {
        for (const other of approachingVehicles) {
            if (
                other.id !== grantedVehicle.id &&
                this.hasConflict(grantedVehicle, other)
            ) {
                yieldingVehicleIds.add(other.id);
            }
        }
    }

    private addReceivingLaneReservationYielders(
        grantedVehicle: JunctionVehicleState,
        approachingVehicles: readonly JunctionVehicleState[],
        yieldingVehicleIds: Set<string>,
    ): void {
        if (grantedVehicle.receivingLaneId === undefined) {
            return;
        }

        for (const other of approachingVehicles) {
            if (
                other.id !== grantedVehicle.id &&
                other.receivingLaneId === grantedVehicle.receivingLaneId
            ) {
                yieldingVehicleIds.add(other.id);
            }
        }
    }

    private rememberGrant(vehicle: JunctionVehicleState): void {
        this.activeGrantedConnectionIds.add(vehicle.connectionId);

        if (vehicle.receivingLaneId !== undefined) {
            this.grantedReceivingLaneByConnection.set(
                vehicle.connectionId,
                vehicle.receivingLaneId,
            );
        }
    }

    private hasForeignReceivingLaneReservation(
        vehicle: JunctionVehicleState,
    ): boolean {
        return (
            vehicle.receivingLaneId !== undefined &&
            [...this.grantedReceivingLaneByConnection.entries()].some(
                ([connectionId, receivingLaneId]) =>
                    connectionId !== vehicle.connectionId &&
                    receivingLaneId === vehicle.receivingLaneId,
            )
        );
    }

    private selectSafeDeadlockBreak(
        approachingVehicles: readonly JunctionVehicleState[],
        vehicles: readonly JunctionVehicleState[],
        blockedConnectionIds: ReadonlySet<LaneConnectionId>,
    ): JunctionVehicleState | undefined {
        return [...approachingVehicles]
            .filter(
                (candidate) =>
                    !blockedConnectionIds.has(candidate.connectionId) &&
                    !this.hasForeignReceivingLaneReservation(candidate) &&
                    !vehicles.some(
                        (other) =>
                            other.isInConnection &&
                            this.hasConflict(candidate, other),
                    ),
            )
            .sort((first, second) =>
                this.compareAdmissionCandidates(first, second),
            )[0];
    }

    private grantEligibleApproaches(
        approachingVehicles: readonly JunctionVehicleState[],
        vehicles: readonly JunctionVehicleState[],
        blockedConnectionIds: ReadonlySet<LaneConnectionId>,
        grantedVehicles: JunctionVehicleState[],
        yieldingVehicleIds: Set<string>,
    ): void {
        for (const candidate of approachingVehicles) {
            if (
                this.activeGrantedConnectionIds.has(candidate.connectionId) ||
                blockedConnectionIds.has(candidate.connectionId) ||
                yieldingVehicleIds.has(candidate.id) ||
                this.hasForeignReceivingLaneReservation(candidate) ||
                vehicles.some(
                    (other) =>
                        other.isInConnection &&
                        this.hasConflict(candidate, other),
                ) ||
                grantedVehicles.some((other) =>
                    this.hasConflict(candidate, other),
                )
            ) {
                continue;
            }

            this.rememberGrant(candidate);
            grantedVehicles.push(candidate);
            this.addConflictingYielders(
                candidate,
                approachingVehicles,
                yieldingVehicleIds,
            );
            this.addReceivingLaneReservationYielders(
                candidate,
                approachingVehicles,
                yieldingVehicleIds,
            );
        }
    }

    private releaseInactiveGrants(
        vehicles: readonly JunctionVehicleState[],
        approachingVehicles: readonly JunctionVehicleState[],
    ): void {
        const activeApproachIds: ReadonlySet<LaneConnectionId> = new Set(
            approachingVehicles.map((vehicle) => vehicle.connectionId),
        );
        const occupiedConnectionIds: ReadonlySet<LaneConnectionId> = new Set(
            vehicles
                .filter((vehicle) => vehicle.isInConnection)
                .map((vehicle) => vehicle.connectionId),
        );

        for (const connectionId of this.activeGrantedConnectionIds) {
            if (
                !activeApproachIds.has(connectionId) ||
                occupiedConnectionIds.has(connectionId)
            ) {
                this.activeGrantedConnectionIds.delete(connectionId);
                this.grantedReceivingLaneByConnection.delete(connectionId);
            }
        }
    }
}

function getFrontmostApproachingVehicles(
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

function compareApproachVehicles(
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
