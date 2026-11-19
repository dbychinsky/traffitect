import type { LaneConnectionId, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    buildIntersectionConflicts,
    buildIntersectionPriorities,
    type IntersectionPriorityDecisionEntry,
} from '#/traffic/intersections';

/** Waiting-time advantage that gives a merging approach fairness priority. */
const MERGE_FAIRNESS_WAIT_SECONDS: number = 0.5;
const DEFAULT_FIXED_STEP_SECONDS: number = 1 / 60;

/** Describes one vehicle that is approaching or occupying a junction movement. */
export interface JunctionVehicleState {
    /** Distance remaining on the approach lane before the connection. */
    readonly approachDistance?: number;
    /** Identifies the physical approach lane shared by alternative movements. */
    readonly approachLaneId?: string;
    readonly connectionId: LaneConnectionId;
    readonly id: string;
    /**
     * Marks an approaching vehicle that can no longer brake comfortably before
     * the stop line. An existing grant for such a vehicle is kept, because
     * revoking it would force an instant stop at the junction entry.
     */
    readonly isCommittedToEntry?: boolean;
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
    /** Identifies the vehicle that holds each connection grant. */
    private readonly grantedVehicleIdByConnection: Map<
        LaneConnectionId,
        string
    > = new Map();
    private readonly mergeFairnessWaitTicks: number;

    /**
     * @param fixedStepSeconds Simulation step that advances the waiting
     * counters, used to keep the merge fairness threshold in seconds.
     */
    constructor(
        graph: LaneGraph,
        fixedStepSeconds: number = DEFAULT_FIXED_STEP_SECONDS,
    ) {
        this.mergeFairnessWaitTicks = Math.max(
            1,
            Math.round(MERGE_FAIRNESS_WAIT_SECONDS / fixedStepSeconds),
        );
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

        this.releaseInactiveGrants(
            vehicles,
            approachingVehicles,
            blockedConnectionIds,
        );
        this.updateWaitingTicks(approachingVehicles, blockedConnectionIds);

        for (const vehicle of approachingVehicles) {
            if (
                blockedConnectionIds.has(vehicle.connectionId) ||
                this.hasForeignReceivingLaneReservation(vehicle) ||
                this.hasOlderMergingCompetitor(vehicle, approachingVehicles) ||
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
        this.grantedVehicleIdByConnection.clear();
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
        this.grantedVehicleIdByConnection.set(vehicle.connectionId, vehicle.id);

        if (vehicle.receivingLaneId !== undefined) {
            this.grantedReceivingLaneByConnection.set(
                vehicle.connectionId,
                vehicle.receivingLaneId,
            );
        }
    }

    private hasOlderMergingCompetitor(
        vehicle: JunctionVehicleState,
        approachingVehicles: readonly JunctionVehicleState[],
    ): boolean {
        const vehicleWaitTicks: number =
            this.waitingTicksByConnection.get(vehicle.connectionId) ?? 0;

        return approachingVehicles.some(
            (other) =>
                other.id !== vehicle.id &&
                this.isMergingConflict(vehicle, other) &&
                (this.waitingTicksByConnection.get(other.connectionId) ?? 0) >=
                    vehicleWaitTicks + this.mergeFairnessWaitTicks,
        );
    }

    private hasMergingFairnessPriority(
        vehicle: JunctionVehicleState,
        approachingVehicles: readonly JunctionVehicleState[],
    ): boolean {
        const vehicleWaitTicks: number =
            this.waitingTicksByConnection.get(vehicle.connectionId) ?? 0;

        return approachingVehicles.some(
            (other) =>
                other.id !== vehicle.id &&
                this.isMergingConflict(vehicle, other) &&
                vehicleWaitTicks >=
                    (this.waitingTicksByConnection.get(other.connectionId) ??
                        0) +
                        this.mergeFairnessWaitTicks,
        );
    }

    /** Allows merge fairness to override only merging yields, never other priority rules. */
    private canOverrideYieldForMergeFairness(
        vehicle: JunctionVehicleState,
        approachingVehicles: readonly JunctionVehicleState[],
    ): boolean {
        return (
            this.hasMergingFairnessPriority(vehicle, approachingVehicles) &&
            !this.hasOlderMergingCompetitor(vehicle, approachingVehicles) &&
            !approachingVehicles.some(
                (other) =>
                    other.id !== vehicle.id &&
                    !this.isMergingConflict(vehicle, other) &&
                    this.mustYieldTo(vehicle, other),
            )
        );
    }

    private isMergingConflict(
        first: JunctionVehicleState,
        second: JunctionVehicleState,
    ): boolean {
        return (
            this.decisionsByPair.get(
                createConnectionPairKey(
                    first.connectionId,
                    second.connectionId,
                ),
            )?.conflict.type === 'merging'
        );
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
                    !vehicles.some(
                        (other) =>
                            other.isInConnection &&
                            other.connectionId === candidate.connectionId,
                    ) &&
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
                (yieldingVehicleIds.has(candidate.id) &&
                    !this.canOverrideYieldForMergeFairness(
                        candidate,
                        approachingVehicles,
                    )) ||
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
            // A merge fairness grant overrides an earlier yield in the same step.
            yieldingVehicleIds.delete(candidate.id);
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
        blockedConnectionIds: ReadonlySet<LaneConnectionId>,
    ): void {
        for (const connectionId of this.activeGrantedConnectionIds) {
            const grantedVehicleId: string | undefined =
                this.grantedVehicleIdByConnection.get(connectionId);
            // Only the granted vehicle keeps the grant. A same-movement
            // leader that already occupies the connection does not release
            // the grant of its follower.
            const activeVehicle: JunctionVehicleState | undefined =
                approachingVehicles.find(
                    (vehicle) =>
                        vehicle.connectionId === connectionId &&
                        vehicle.id === grantedVehicleId,
                );
            const hasGrantedVehicleEntered: boolean = vehicles.some(
                (vehicle) =>
                    vehicle.isInConnection &&
                    vehicle.connectionId === connectionId &&
                    vehicle.id === grantedVehicleId,
            );

            const isCommittedToEntry: boolean =
                activeVehicle?.isCommittedToEntry === true;

            // Waiting time restarts when the granted vehicle enters, not when
            // the grant is issued. Restarting at grant time would make a
            // merging competitor look older on the next step and revoke the
            // grant of the vehicle that had waited longer.
            if (hasGrantedVehicleEntered) {
                this.waitingTicksByConnection.set(connectionId, 0);
            }

            if (
                activeVehicle === undefined ||
                (!isCommittedToEntry &&
                    (blockedConnectionIds.has(connectionId) ||
                        this.hasOlderMergingCompetitor(
                            activeVehicle,
                            approachingVehicles,
                        )))
            ) {
                this.activeGrantedConnectionIds.delete(connectionId);
                this.grantedReceivingLaneByConnection.delete(connectionId);
                this.grantedVehicleIdByConnection.delete(connectionId);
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
