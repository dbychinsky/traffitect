import type {
    Lane,
    LaneConnectionId,
    LaneGraph,
} from '#/traffic/lanes/laneGraph';
import type { TrafficSign, TrafficSignType } from '#/roads/trafficSigns';
import type { ApproachControl } from '#/roads/markings/roadMarkingConfiguration';
import { getDistanceFromSignToLaneEnd } from '#/traffic/signs/trafficSignPlacement';
import {
    buildIntersectionConflicts,
    buildIntersectionPriorities,
    type IntersectionPriorityDecisionEntry,
} from '#/traffic/intersections';
import type { IntersectionConflictGraph } from '#/traffic/intersections/intersectionConflicts';
import type { IntersectionPriorityGraph } from '#/traffic/intersections/priorityModel';
import { DEFAULT_FIXED_STEP_SECONDS } from '#/traffic/vehicles/fixedStep';
import {
    type JunctionCourtesySnapshot,
    JunctionCourtesyController,
    type CourtesyConfiguration,
    type CourtesyDiagnostics,
    type CourtesyLifecycleEvents,
    type CourtesyOpportunity,
} from '#/traffic/vehicles/junctionCourtesy';
import {
    createConnectionPairKey,
    findYieldCycles,
    getFrontmostApproachingVehicles,
    getYieldingConnectionId,
} from '#/traffic/vehicles/junctionCoordinatorGraph';
import type { TrafficSignalAdmission } from '#/traffic/signals/trafficSignalAdmission';
import { compareById } from '#/shared/compareById';

/**
 * Waiting-time advantage that gives a merging approach fairness priority.
 */
const MERGE_FAIRNESS_WAIT_SECONDS: number = 0.5;
/**
 * Safety margin between the moment a yielding vehicle clears a junction and the
 * moment a vehicle with priority enters the coordination window.
 */
const ONCOMING_GAP_MARGIN_SECONDS: number = 0.5;
/**
 * Vehicles slower than this are queueing, not arriving, and are not oncoming.
 */
export const ONCOMING_MINIMUM_SPEED: number = 0.3;

/**
 * Priority reasons that make a vehicle wait for a gap.
 * Both are strict orders that no vehicle can use to wait for itself: road
 * weight, and a left turn that yields to oncoming straight and right movements.
 * Priority to the right between equal roads is left out, because it can form
 * cycles at four-way junctions.
 */
const GAP_PRIORITY_REASONS: ReadonlySet<string> = new Set([
    'priority-to-heavier-road',
    'left-turn-yields-to-oncoming-right',
    'left-turn-yields-to-oncoming-straight',
]);
/**
 * Ordinary priority relationships that a specific driver may voluntarily defer.
 * STOP completion and every other conflicting movement remain independent.
 */
const VOLUNTARY_COURTESY_PRIORITY_REASONS: ReadonlySet<string> = new Set([
    ...GAP_PRIORITY_REASONS,
    'priority-to-right',
    'traffic-sign-control',
]);
/**
 * Describes one vehicle that is approaching or occupying a junction movement.
 */
export interface JunctionVehicleState {
    /**
     * Sign control on the incoming approach.
     */
    readonly approachControl?: TrafficSignType | null;
    /**
     * Distance remaining on the approach lane before the connection.
     */
    readonly approachDistance?: number;
    /**
     * Identifies the physical approach lane shared by alternative movements.
     */
    readonly approachLaneId?: string;
    /**
     * Estimated time until the vehicle has fully cleared its junction movement
     * and left a following gap on the receiving lane, counted from now.
     * A vehicle that must yield uses it to decide whether it crosses before a
     * vehicle with priority arrives.
     */
    readonly clearanceSeconds?: number;
    /**
     * Estimated time until the vehicle enters the coordination window, which is
     * zero for a vehicle already inside it.
     * From then on, every other vehicle that conflicts with it yields to
     * anything inside the junction, so a vehicle with priority is only
     * undisturbed if the junction is free before this time.
     */
    readonly coordinationSeconds?: number;
    readonly connectionId: LaneConnectionId;
    readonly id: string;
    /**
     * Marks a moving vehicle that is still too far away to take part in
     * admission.
     * It never receives a grant and never yields.
     * It only tells yielding vehicles that a vehicle with priority is on its
     * way.
     */
    readonly isDistant?: boolean;
    /**
     * Marks an approaching vehicle that can no longer brake comfortably before
     * the stop line.
     * An existing grant for such a vehicle is kept, because revoking it would
     * force an instant stop at the junction entry.
     */
    readonly isCommittedToEntry?: boolean;
    readonly isInConnection: boolean;
    /**
     * Marks that a STOP vehicle has completed its mandatory full stop.
     */
    readonly hasCompletedStop?: boolean;
    /**
     * Identifies the lane that receives this movement after the junction.
     */
    readonly receivingLaneId?: string;
    /**
     * Current speed of an approaching vehicle.
     */
    readonly speed?: number;
    /** Eligibility supplied by an active validated signal controller. */
    readonly signalAdmission?: TrafficSignalAdmission;
}

/**
 * Contains the safe admission result for one fixed simulation step.
 */
export interface JunctionAdmissionDecision {
    readonly blockedConnectionIds: ReadonlySet<LaneConnectionId>;
    /**
     * Receiving drivers whose completed courtesy-assisted maneuver may trigger
     * a visual gratitude signal.
     */
    readonly courtesyCompletedReceivingVehicleIds: ReadonlySet<string>;
    /**
     * Yielding drivers that created an agreement and should flash headlights.
     */
    readonly courtesyOfferedYieldingVehicleIds: ReadonlySet<string>;
    readonly deadlockBreakResolutions: number;
    /**
     * Vehicles with priority that wait to let a long-waiting vehicle go first.
     */
    readonly givingWayVehicleIds: ReadonlySet<string>;
    readonly priorityCycleResolutions: number;
    readonly yieldingVehicleIds: ReadonlySet<string>;
}

/**
 * Coordinates conflicting junction movements for one immutable lane graph.
 */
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
    /**
     * Identifies the vehicle that holds each connection grant.
     */
    private readonly grantedVehicleIdByConnection: Map<
        LaneConnectionId,
        string
    > = new Map();
    private readonly mergeFairnessWaitTicks: number;
    private readonly courtesyController: JunctionCourtesyController;
    private readonly conflictedConnectionIds: ReadonlySet<LaneConnectionId>;
    private readonly sourceLaneByConnection: ReadonlyMap<
        LaneConnectionId,
        string
    >;
    private readonly approachControlsByConnection: ReadonlyMap<
        LaneConnectionId,
        TrafficSignType
    >;
    private readonly stopDistancesByConnection: ReadonlyMap<
        LaneConnectionId,
        number
    >;

    /**
     * @param fixedStepSeconds Simulation step that advances the waiting
     * counters, used to keep the fairness thresholds in seconds.
     */
    constructor(
        graph: LaneGraph,
        fixedStepSeconds: number = DEFAULT_FIXED_STEP_SECONDS,
        trafficSigns: readonly TrafficSign[] = [],
        courtesyConfiguration?: CourtesyConfiguration,
        approachControls?: readonly ApproachControl[],
    ) {
        this.sourceLaneByConnection = new Map(
            graph.connections.map((connection) => [
                connection.id,
                connection.sourceLaneId,
            ]),
        );
        this.mergeFairnessWaitTicks = Math.max(
            1,
            Math.round(MERGE_FAIRNESS_WAIT_SECONDS / fixedStepSeconds),
        );
        this.courtesyController = new JunctionCourtesyController(
            graph,
            fixedStepSeconds,
            courtesyConfiguration,
        );
        const conflicts: IntersectionConflictGraph =
            buildIntersectionConflicts(graph);
        const priorities: IntersectionPriorityGraph =
            buildIntersectionPriorities(
                graph,
                conflicts,
                trafficSigns,
                approachControls,
            );
        this.conflictedConnectionIds = new Set(
            priorities.decisions.flatMap((decision) => [
                decision.firstConnectionId,
                decision.secondConnectionId,
            ]),
        );
        this.decisionsByPair = new Map(
            priorities.decisions.map((decision) => [
                createConnectionPairKey(
                    decision.firstConnectionId,
                    decision.secondConnectionId,
                ),
                decision,
            ]),
        );
        this.approachControlsByConnection = createApproachControls(
            graph,
            trafficSigns,
            approachControls,
        );
        this.stopDistancesByConnection = createStopDistances(
            graph,
            trafficSigns,
        );
    }

    /**
     * Returns whether any other movement conflicts with a connection.
     *
     * A connection without conflicts, such as a bend of a road between two
     * segments, needs no admission: no other vehicle can be hurt by a vehicle
     * that stands on it.
     */
    hasConflicts(connectionId: LaneConnectionId): boolean {
        return this.conflictedConnectionIds.has(connectionId);
    }

    /**
     * Returns courtesy metrics accumulated by this coordinator.
     */
    getCourtesyDiagnostics(): CourtesyDiagnostics {
        return this.courtesyController.getDiagnostics();
    }

    /**
     * Captures courtesy lifecycle state for a compatible coordinator rebuild.
     */
    createCourtesySnapshot(): JunctionCourtesySnapshot {
        return this.courtesyController.createSnapshot();
    }

    /**
     * Restores courtesy state that remains valid for this coordinator graph.
     */
    restoreCourtesySnapshot(snapshot: JunctionCourtesySnapshot): void {
        this.courtesyController.restoreSnapshot(snapshot);
    }

    /**
     * Returns approaching vehicles that must wait before entering a connection.
     */
    getYieldingVehicleIds(
        vehicles: readonly JunctionVehicleState[],
    ): ReadonlySet<string> {
        return this.getAdmissionDecision(vehicles).yieldingVehicleIds;
    }

    /**
     * Selects safe movement grants while preserving existing priority rules.
     *
     * @param blockedConnectionIds Connections whose receiving lane has no room
     * for the approaching vehicle now.
     * @param jammedConnectionIds Blocked connections whose receiving lane will
     * not free up soon, because a standing vehicle blocks it.
     * A connection that is blocked only by passing traffic is not jammed.
     * It defaults to every blocked connection.
     */
    getAdmissionDecision(
        allVehicles: readonly JunctionVehicleState[],
        blockedConnectionIds: ReadonlySet<LaneConnectionId> = new Set(),
        jammedConnectionIds: ReadonlySet<LaneConnectionId> = blockedConnectionIds,
    ): JunctionAdmissionDecision {
        const yieldingVehicleIds: Set<string> = new Set();
        const grantedVehicles: JunctionVehicleState[] = [];
        const distantVehicles: readonly JunctionVehicleState[] =
            allVehicles.filter((vehicle) => vehicle.isDistant === true);
        const vehicles: readonly JunctionVehicleState[] = allVehicles.filter(
            (vehicle) => vehicle.isDistant !== true,
        );
        const approachingVehicles: readonly JunctionVehicleState[] =
            getFrontmostApproachingVehicles(vehicles);
        const coordinationVehicles: readonly JunctionVehicleState[] = [
            ...approachingVehicles,
            ...vehicles.filter((vehicle) => vehicle.isInConnection),
        ];
        const hasSignalAdmissions: boolean = allVehicles.some(
            (vehicle) => vehicle.signalAdmission !== undefined,
        );
        const unsignalizedVehicles = hasSignalAdmissions
            ? allVehicles.filter(
                  (vehicle) => vehicle.signalAdmission === undefined,
              )
            : allVehicles;
        const unsignalizedApproaches = hasSignalAdmissions
            ? approachingVehicles.filter(
                  (vehicle) => vehicle.signalAdmission === undefined,
              )
            : approachingVehicles;
        const oncomingVehicles: readonly JunctionVehicleState[] = [
            ...distantVehicles,
            ...approachingVehicles,
        ];
        const unsignalizedOncomingVehicles = hasSignalAdmissions
            ? oncomingVehicles.filter(
                  (vehicle) => vehicle.signalAdmission === undefined,
              )
            : oncomingVehicles;
        const courtesyEvents: MutableCourtesyEvents =
            createMutableCourtesyEvents(
                this.courtesyController.advance(
                    unsignalizedApproaches,
                    unsignalizedVehicles,
                ),
            );

        // A vehicle that would make a vehicle with priority brake waits for it.
        let yieldingToOncomingIds: ReadonlySet<string> =
            this.findVehiclesYieldingToOncoming(
                unsignalizedApproaches,
                unsignalizedOncomingVehicles,
                blockedConnectionIds,
            );
        yieldingToOncomingIds = new Set([
            ...yieldingToOncomingIds,
            ...this.findYieldingSignalMovementsAgainstPriority(
                approachingVehicles,
                oncomingVehicles,
                blockedConnectionIds,
            ),
        ]);
        this.evaluateCourtesyOpportunities(
            unsignalizedApproaches,
            blockedConnectionIds,
            jammedConnectionIds,
            yieldingToOncomingIds,
            courtesyEvents,
        );
        yieldingToOncomingIds = new Set([
            ...this.findVehiclesYieldingToOncoming(
                unsignalizedApproaches,
                unsignalizedOncomingVehicles,
                blockedConnectionIds,
            ),
            ...this.findYieldingSignalMovementsAgainstPriority(
                approachingVehicles,
                oncomingVehicles,
                blockedConnectionIds,
            ),
        ]);

        this.releaseInactiveGrants(
            vehicles,
            approachingVehicles,
            coordinationVehicles,
            blockedConnectionIds,
            yieldingToOncomingIds,
        );
        this.updateWaitingTicks(approachingVehicles, blockedConnectionIds);

        for (const vehicle of approachingVehicles) {
            if (
                vehicle.signalAdmission === 'stopped' ||
                yieldingToOncomingIds.has(vehicle.id) ||
                this.requiresMandatoryStop(vehicle) ||
                blockedConnectionIds.has(vehicle.connectionId) ||
                this.hasForeignReceivingLaneReservation(vehicle) ||
                this.hasOlderMergingCompetitor(vehicle, approachingVehicles) ||
                vehicles.some(
                    (other) =>
                        other.isInConnection &&
                        this.hasConflict(vehicle, other),
                ) ||
                this.shouldYield(
                    vehicle,
                    coordinationVehicles,
                    blockedConnectionIds,
                )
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
            (first, second) =>
                this.shouldYieldTo(
                    first,
                    second,
                    blockedConnectionIds,
                    vehicles,
                ),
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
                        candidate.signalAdmission !== 'stopped' &&
                        !yieldingToOncomingIds.has(candidate.id) &&
                        !this.isGivingWay(candidate, approachingVehicles) &&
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
            yieldingToOncomingIds,
        );

        // A vehicle that waits for an oncoming vehicle with priority, or lets a
        // long-waiting vehicle go first, is not deadlocked, so it neither
        // triggers nor wins a deadlock break.
        const deadlockCandidates: readonly JunctionVehicleState[] =
            approachingVehicles.filter(
                (vehicle) =>
                    !yieldingToOncomingIds.has(vehicle.id) &&
                    vehicle.signalAdmission !== 'stopped' &&
                    !this.isGivingWay(vehicle, approachingVehicles),
            );
        // A junction is not deadlocked while a waiting vehicle will be able to
        // go without help: once an occupant has left, once an oncoming vehicle
        // with priority has passed, or once the vehicles with priority have
        // let a long-waiting vehicle go.
        // Breaking such a wait would grant a vehicle that only happens to be
        // free of these conditions, for example the follower of a side road
        // vehicle that just entered, ahead of the main road vehicle it must
        // yield to.
        const isMakingProgress: boolean =
            deadlockCandidates.length < approachingVehicles.length ||
            approachingVehicles.some(
                (vehicle) =>
                    this.courtesyController.hasActiveAgreementFor(vehicle.id) ||
                    vehicles.some(
                        (other) =>
                            other.isInConnection &&
                            this.hasConflict(vehicle, other),
                    ),
            );

        if (
            !isMakingProgress &&
            priorityCycleResolutions === 0 &&
            grantedVehicles.length === 0 &&
            deadlockCandidates.length > 0 &&
            deadlockCandidates.every((vehicle) =>
                yieldingVehicleIds.has(vehicle.id),
            )
        ) {
            const winner: JunctionVehicleState | undefined =
                this.selectSafeDeadlockBreak(
                    deadlockCandidates,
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
            courtesyCompletedReceivingVehicleIds: new Set(
                courtesyEvents.completedReceivingVehicleIds,
            ),
            courtesyOfferedYieldingVehicleIds: new Set(
                courtesyEvents.offeredYieldingVehicleIds,
            ),
            deadlockBreakResolutions,
            givingWayVehicleIds: new Set(
                approachingVehicles
                    .filter(
                        (vehicle) =>
                            yieldingVehicleIds.has(vehicle.id) &&
                            this.isGivingWay(vehicle, approachingVehicles),
                    )
                    .map((vehicle) => vehicle.id),
            ),
            priorityCycleResolutions,
            yieldingVehicleIds,
        });
    }

    /** Returns whether two movements through a junction cross or merge. */
    haveConflict(first: LaneConnectionId, second: LaneConnectionId): boolean {
        return this.decisionsByPair.has(createConnectionPairKey(first, second));
    }

    /**
     * Clears deterministic fairness state when a simulation is reset.
     */
    reset(): void {
        this.courtesyController.reset();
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

    /**
     * Finds approaching vehicles that must wait because their crossing would
     * make an oncoming vehicle with priority brake.
     *
     * A vehicle waits when a vehicle on a heavier road would reach the junction
     * before the vehicle has cleared it, plus a margin.
     * The oncoming vehicle may still be far away or already inside the
     * coordination window.
     * Looking at the second case also revokes a grant that the waiting vehicle
     * received while the heavier road was still empty.
     *
     * Only road weight and the left-turn rule count.
     * Priority to the right between equal roads can form a cycle of waiting
     * vehicles at a four-way junction, so it is left out.
     * Only a vehicle that is moving and not blocked counts as oncoming.
     * A vehicle that queues behind a standing vehicle on its approach does not
     * count either, because it cannot reach the junction before that vehicle
     * goes.
     * A vehicle that cannot brake comfortably any more is already committed and
     * keeps going.
     *
     * An active voluntary agreement can waive only the priority relation to its
     * identified yielding driver.
     * Other oncoming vehicles continue to block the receiver normally.
     */
    private findVehiclesYieldingToOncoming(
        approachingVehicles: readonly JunctionVehicleState[],
        oncomingVehicles: readonly JunctionVehicleState[],
        blockedConnectionIds: ReadonlySet<LaneConnectionId>,
    ): ReadonlySet<string> {
        const yieldingIds: Set<string> = new Set();

        if (oncomingVehicles.length === 0) {
            return yieldingIds;
        }

        const standingHeadDistanceByLane: ReadonlyMap<string, number> =
            getStandingHeadDistances(approachingVehicles);

        for (const vehicle of approachingVehicles) {
            if (
                vehicle.signalAdmission !== undefined ||
                vehicle.isCommittedToEntry === true ||
                vehicle.clearanceSeconds === undefined
            ) {
                continue;
            }

            const clearanceSeconds: number = vehicle.clearanceSeconds;

            if (
                oncomingVehicles.some(
                    (oncoming) =>
                        oncoming.id !== vehicle.id &&
                        // A standing or blocked vehicle is not arriving, and
                        // waiting for it would close a circle of waiting.
                        (oncoming.speed ?? 0) > ONCOMING_MINIMUM_SPEED &&
                        !blockedConnectionIds.has(oncoming.connectionId) &&
                        !isQueuedBehindStandingHead(
                            oncoming,
                            standingHeadDistanceByLane,
                        ) &&
                        oncoming.coordinationSeconds !== undefined &&
                        oncoming.coordinationSeconds <=
                            clearanceSeconds + ONCOMING_GAP_MARGIN_SECONDS &&
                        !this.courtesyController.isReceivingCourtesyFrom(
                            vehicle,
                            oncoming,
                        ) &&
                        this.hasGapPriorityOver(oncoming, vehicle),
                )
            ) {
                yieldingIds.add(vehicle.id);
            }
        }

        return yieldingIds;
    }

    /**
     * Makes eligible permissive and right-on-red movements yield to priority
     * traffic with an unsafe arrival time.
     */
    private findYieldingSignalMovementsAgainstPriority(
        approachingVehicles: readonly JunctionVehicleState[],
        oncomingVehicles: readonly JunctionVehicleState[],
        blockedConnectionIds: ReadonlySet<LaneConnectionId>,
    ): ReadonlySet<string> {
        const yieldingIds: Set<string> = new Set();
        const standingHeadDistanceByLane: ReadonlyMap<string, number> =
            getStandingHeadDistances(approachingVehicles);

        for (const vehicle of approachingVehicles) {
            if (
                (vehicle.signalAdmission !== 'permissive' &&
                    vehicle.signalAdmission !== 'right-on-red') ||
                vehicle.clearanceSeconds === undefined
            ) {
                continue;
            }

            if (
                oncomingVehicles.some((oncoming) =>
                    this.isUnsafePriorityArrivalForYieldingMovement(
                        vehicle,
                        oncoming,
                        standingHeadDistanceByLane,
                        blockedConnectionIds,
                    ),
                )
            ) {
                yieldingIds.add(vehicle.id);
            }
        }

        return yieldingIds;
    }

    private isUnsafePriorityArrivalForYieldingMovement(
        yieldingVehicle: JunctionVehicleState,
        oncomingVehicle: JunctionVehicleState,
        standingHeadDistanceByLane: ReadonlyMap<string, number>,
        blockedConnectionIds: ReadonlySet<LaneConnectionId>,
    ): boolean {
        const isRightOnRed: boolean =
            yieldingVehicle.signalAdmission === 'right-on-red';
        const canReachConflictWindow: boolean =
            (oncomingVehicle.speed ?? 0) > ONCOMING_MINIMUM_SPEED ||
            oncomingVehicle.isCommittedToEntry === true;
        const hasPriority: boolean = isRightOnRed
            ? oncomingVehicle.signalAdmission !== 'right-on-red'
            : oncomingVehicle.signalAdmission !== 'right-on-red' &&
              (oncomingVehicle.signalAdmission === 'protected' ||
                  oncomingVehicle.isCommittedToEntry === true ||
                  this.hasGapPriorityOver(oncomingVehicle, yieldingVehicle));

        return (
            oncomingVehicle.id !== yieldingVehicle.id &&
            this.hasConflict(yieldingVehicle, oncomingVehicle) &&
            (oncomingVehicle.signalAdmission !== 'stopped' ||
                oncomingVehicle.isCommittedToEntry === true) &&
            canReachConflictWindow &&
            !blockedConnectionIds.has(oncomingVehicle.connectionId) &&
            !isQueuedBehindStandingHead(
                oncomingVehicle,
                standingHeadDistanceByLane,
            ) &&
            oncomingVehicle.coordinationSeconds !== undefined &&
            yieldingVehicle.clearanceSeconds !== undefined &&
            oncomingVehicle.coordinationSeconds <=
                yieldingVehicle.clearanceSeconds +
                    ONCOMING_GAP_MARGIN_SECONDS &&
            hasPriority
        );
    }

    /**
     * Returns whether the first vehicle has priority over the second by road
     * weight, or because the second makes a left turn against it.
     */
    private hasGapPriorityOver(
        prioritized: JunctionVehicleState,
        yielding: JunctionVehicleState,
    ): boolean {
        const decision: IntersectionPriorityDecisionEntry | undefined =
            this.decisionsByPair.get(
                createConnectionPairKey(
                    prioritized.connectionId,
                    yielding.connectionId,
                ),
            );

        return (
            decision !== undefined &&
            GAP_PRIORITY_REASONS.has(decision.reason) &&
            getYieldingConnectionId(decision) === yielding.connectionId
        );
    }

    /**
     * Reports whether the first vehicle must wait for the second one.
     */
    yieldsTo(
        vehicle: JunctionVehicleState,
        other: JunctionVehicleState,
    ): boolean {
        return this.shouldYieldTo(vehicle, other);
    }

    private shouldYield(
        vehicle: JunctionVehicleState,
        vehicles: readonly JunctionVehicleState[],
        blockedConnectionIds: ReadonlySet<LaneConnectionId>,
    ): boolean {
        return vehicles.some(
            (other) =>
                other.id !== vehicle.id &&
                this.shouldYieldTo(
                    vehicle,
                    other,
                    blockedConnectionIds,
                    vehicles,
                ),
        );
    }

    private shouldYieldTo(
        vehicle: JunctionVehicleState,
        other: JunctionVehicleState,
        blockedConnectionIds?: ReadonlySet<LaneConnectionId>,
        vehicles: readonly JunctionVehicleState[] = [],
    ): boolean {
        if (
            vehicle.signalAdmission !== undefined ||
            other.signalAdmission !== undefined
        ) {
            return false;
        }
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

        // A stopped approach cannot withhold admission when its receiving lane
        // is blocked, unless the driver has already committed to entry.
        if (
            blockedConnectionIds?.has(other.connectionId) === true &&
            (other.speed ?? 0) <= ONCOMING_MINIMUM_SPEED &&
            other.isCommittedToEntry !== true
        ) {
            return false;
        }

        if (
            vehicle.approachLaneId !== undefined &&
            (other.speed ?? 0) <= ONCOMING_MINIMUM_SPEED &&
            other.isCommittedToEntry !== true &&
            vehicles.some(
                (occupant) =>
                    occupant.isInConnection &&
                    this.sourceLaneByConnection.get(occupant.connectionId) !==
                        vehicle.approachLaneId &&
                    this.hasConflict(other, occupant) &&
                    !this.hasConflict(vehicle, occupant),
            )
        ) {
            return false;
        }

        if (this.courtesyController.isReceivingCourtesyFrom(vehicle, other)) {
            return false;
        }

        if (this.givesWayTo(vehicle, other)) {
            return true;
        }

        if (this.givesWayTo(other, vehicle)) {
            return false;
        }

        return getYieldingConnectionId(decision) === vehicle.connectionId;
    }

    private isGivingWay(
        vehicle: JunctionVehicleState,
        approachingVehicles: readonly JunctionVehicleState[],
    ): boolean {
        return approachingVehicles.some((other) =>
            this.givesWayTo(vehicle, other),
        );
    }

    /**
     * Returns whether the first driver currently defers to the second driver's
     * specific courtesy agreement.
     */
    private givesWayTo(
        giver: JunctionVehicleState,
        receiver: JunctionVehicleState,
    ): boolean {
        if (
            giver.id === receiver.id ||
            giver.isInConnection ||
            giver.isCommittedToEntry === true ||
            receiver.isInConnection
        ) {
            return false;
        }

        return this.courtesyController.isYieldingTo(giver, receiver);
    }

    /**
     * Evaluates at most one opportunity per eligible junction for this fixed
     * step, after ordinary oncoming safety has been established.
     */
    private evaluateCourtesyOpportunities(
        approachingVehicles: readonly JunctionVehicleState[],
        blockedConnectionIds: ReadonlySet<LaneConnectionId>,
        jammedConnectionIds: ReadonlySet<LaneConnectionId>,
        yieldingToOncomingIds: ReadonlySet<string>,
        events: MutableCourtesyEvents,
    ): void {
        const evaluatedNodeIds: Set<string> = new Set();
        const courtesyBlockedConnectionIds: ReadonlySet<LaneConnectionId> =
            new Set([...blockedConnectionIds, ...jammedConnectionIds]);
        const receivers: readonly JunctionVehicleState[] =
            this.courtesyController.getEligibleReceivers(
                approachingVehicles,
                courtesyBlockedConnectionIds,
            );

        for (const receiver of receivers) {
            const opportunity: CourtesyOpportunity | null =
                this.findCourtesyOpportunity(
                    receiver,
                    approachingVehicles,
                    yieldingToOncomingIds,
                    evaluatedNodeIds,
                );

            if (opportunity === null) {
                continue;
            }

            evaluatedNodeIds.add(opportunity.junctionNodeId);
            addCourtesyEvents(
                events,
                this.courtesyController.evaluateOpportunity(opportunity),
            );
        }
    }

    /**
     * Finds one priority driver who can voluntarily defer only their movement
     * toward the selected waiting receiver.
     */
    private findCourtesyOpportunity(
        receiver: JunctionVehicleState,
        approachingVehicles: readonly JunctionVehicleState[],
        yieldingToOncomingIds: ReadonlySet<string>,
        evaluatedNodeIds: ReadonlySet<string>,
    ): CourtesyOpportunity | null {
        const candidates: readonly {
            readonly giver: JunctionVehicleState;
            readonly priority: IntersectionPriorityDecisionEntry;
        }[] = approachingVehicles
            .filter(
                (candidate) =>
                    candidate.id !== receiver.id &&
                    !yieldingToOncomingIds.has(candidate.id) &&
                    !this.requiresMandatoryStop(candidate) &&
                    this.courtesyController.canYieldSafely(candidate),
            )
            .map((giver) => ({
                giver,
                priority: this.decisionsByPair.get(
                    createConnectionPairKey(
                        giver.connectionId,
                        receiver.connectionId,
                    ),
                ),
            }))
            .filter(
                (
                    candidate,
                ): candidate is {
                    readonly giver: JunctionVehicleState;
                    readonly priority: IntersectionPriorityDecisionEntry;
                } =>
                    candidate.priority !== undefined &&
                    !evaluatedNodeIds.has(candidate.priority.nodeId) &&
                    VOLUNTARY_COURTESY_PRIORITY_REASONS.has(
                        candidate.priority.reason,
                    ) &&
                    getYieldingConnectionId(candidate.priority) ===
                        receiver.connectionId,
            )
            .sort((first, second) =>
                this.compareAdmissionCandidates(first.giver, second.giver),
            );
        const candidate:
            | {
                  readonly giver: JunctionVehicleState;
                  readonly priority: IntersectionPriorityDecisionEntry;
              }
            | undefined = candidates[0];

        return candidate === undefined
            ? null
            : {
                  junctionNodeId: candidate.priority.nodeId,
                  receivingConnectionId: receiver.connectionId,
                  receivingVehicleId: receiver.id,
                  yieldingVehicleId: candidate.giver.id,
              };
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
            : compareById(first, second);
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

    /**
     * Allows merge fairness to override only merging yields, never other
     * priority rules.
     */
    private canOverrideYieldForMergeFairness(
        vehicle: JunctionVehicleState,
        approachingVehicles: readonly JunctionVehicleState[],
        blockedConnectionIds: ReadonlySet<LaneConnectionId>,
    ): boolean {
        return (
            this.hasMergingFairnessPriority(vehicle, approachingVehicles) &&
            !this.hasOlderMergingCompetitor(vehicle, approachingVehicles) &&
            !approachingVehicles.some(
                (other) =>
                    other.id !== vehicle.id &&
                    !this.isMergingConflict(vehicle, other) &&
                    this.shouldYieldTo(vehicle, other, blockedConnectionIds),
            )
        );
    }

    /**
     * Returns whether two movements merge into one lane without a right-of-way
     * order.
     * Merge fairness applies only to such pairs.
     * It must never override an order that a right-of-way rule, such as road
     * weight, has decided.
     */
    private isMergingConflict(
        first: JunctionVehicleState,
        second: JunctionVehicleState,
    ): boolean {
        const decision: IntersectionPriorityDecisionEntry | undefined =
            this.decisionsByPair.get(
                createConnectionPairKey(
                    first.connectionId,
                    second.connectionId,
                ),
            );

        return (
            decision?.conflict.type === 'merging' &&
            decision.decision === 'unresolved'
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
                    candidate.signalAdmission !== 'stopped' &&
                    !blockedConnectionIds.has(candidate.connectionId) &&
                    !this.requiresMandatoryStop(candidate) &&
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
        yieldingToOncomingIds: ReadonlySet<string>,
    ): void {
        for (const candidate of approachingVehicles) {
            if (
                this.activeGrantedConnectionIds.has(candidate.connectionId) ||
                candidate.signalAdmission === 'stopped' ||
                yieldingToOncomingIds.has(candidate.id) ||
                this.requiresMandatoryStop(candidate) ||
                blockedConnectionIds.has(candidate.connectionId) ||
                (yieldingVehicleIds.has(candidate.id) &&
                    !this.canOverrideYieldForMergeFairness(
                        candidate,
                        approachingVehicles,
                        blockedConnectionIds,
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
            // A merge fairness grant overrides an earlier yield in the same
            // step.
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

    /**
     * Returns the control installed on a connection's incoming approach.
     */
    getApproachControl(connectionId: LaneConnectionId): TrafficSignType | null {
        return this.approachControlsByConnection.get(connectionId) ?? null;
    }

    /**
     * Returns the distance from a signed approach stop position to its junction.
     */
    getApproachStopDistance(connectionId: LaneConnectionId): number | null {
        return this.stopDistancesByConnection.get(connectionId) ?? null;
    }

    private requiresMandatoryStop(vehicle: JunctionVehicleState): boolean {
        return (
            !vehicle.isInConnection &&
            vehicle.approachControl === 'stop' &&
            vehicle.hasCompletedStop !== true
        );
    }

    private releaseInactiveGrants(
        vehicles: readonly JunctionVehicleState[],
        approachingVehicles: readonly JunctionVehicleState[],
        coordinationVehicles: readonly JunctionVehicleState[],
        blockedConnectionIds: ReadonlySet<LaneConnectionId>,
        yieldingToOncomingIds: ReadonlySet<string>,
    ): void {
        for (const connectionId of this.activeGrantedConnectionIds) {
            const grantedVehicleId: string | undefined =
                this.grantedVehicleIdByConnection.get(connectionId);
            // Only the granted vehicle keeps the grant.
            // A same-movement leader that already occupies the connection does
            // not release the grant of its follower.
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
            // the grant is issued.
            // Restarting at grant time would make a merging competitor look
            // older on the next step and revoke the grant of the vehicle that
            // had waited longer.
            if (hasGrantedVehicleEntered) {
                this.waitingTicksByConnection.set(connectionId, 0);
            }

            if (
                activeVehicle === undefined ||
                (!isCommittedToEntry &&
                    (blockedConnectionIds.has(connectionId) ||
                        activeVehicle.signalAdmission === 'stopped' ||
                        yieldingToOncomingIds.has(activeVehicle.id) ||
                        this.shouldYield(
                            activeVehicle,
                            coordinationVehicles,
                            blockedConnectionIds,
                        ) ||
                        this.isGivingWay(activeVehicle, approachingVehicles) ||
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

/**
 * Maps each approach lane whose first vehicle stands to that vehicle's
 * distance from the junction.
 */
function getStandingHeadDistances(
    approachingVehicles: readonly JunctionVehicleState[],
): ReadonlyMap<string, number> {
    const distances: Map<string, number> = new Map();

    for (const vehicle of approachingVehicles) {
        if (
            vehicle.approachLaneId !== undefined &&
            vehicle.approachDistance !== undefined &&
            (vehicle.speed ?? 0) <= ONCOMING_MINIMUM_SPEED
        ) {
            distances.set(vehicle.approachLaneId, vehicle.approachDistance);
        }
    }

    return distances;
}

/**
 * Returns whether a vehicle follows a standing first vehicle on its approach
 * lane and therefore cannot reach the junction before it.
 */
function isQueuedBehindStandingHead(
    vehicle: JunctionVehicleState,
    standingHeadDistanceByLane: ReadonlyMap<string, number>,
): boolean {
    const headDistance: number | undefined =
        vehicle.approachLaneId === undefined
            ? undefined
            : standingHeadDistanceByLane.get(vehicle.approachLaneId);

    return (
        headDistance !== undefined &&
        vehicle.approachDistance !== undefined &&
        vehicle.approachDistance > headDistance
    );
}

/**
 * Collects mutable courtesy signal events for one admission decision.
 */
interface MutableCourtesyEvents {
    readonly completedReceivingVehicleIds: Set<string>;
    readonly offeredYieldingVehicleIds: Set<string>;
}

function createMutableCourtesyEvents(
    events: CourtesyLifecycleEvents,
): MutableCourtesyEvents {
    return {
        completedReceivingVehicleIds: new Set(
            events.completedReceivingVehicleIds,
        ),
        offeredYieldingVehicleIds: new Set(events.offeredYieldingVehicleIds),
    };
}

function addCourtesyEvents(
    target: MutableCourtesyEvents,
    source: CourtesyLifecycleEvents,
): void {
    for (const vehicleId of source.completedReceivingVehicleIds) {
        target.completedReceivingVehicleIds.add(vehicleId);
    }

    for (const vehicleId of source.offeredYieldingVehicleIds) {
        target.offeredYieldingVehicleIds.add(vehicleId);
    }
}

function createApproachControls(
    graph: LaneGraph,
    trafficSigns: readonly TrafficSign[],
    approachControls?: readonly ApproachControl[],
): ReadonlyMap<LaneConnectionId, TrafficSignType> {
    const controlsByApproach: ReadonlyMap<string, TrafficSignType> = new Map(
        approachControls === undefined
            ? trafficSigns.map((sign) => [
                  createApproachKey(sign.nodeId, sign.segmentId),
                  sign.type,
              ])
            : approachControls.map((control) => [
                  createApproachKey(control.nodeId, control.segmentId),
                  control.control,
              ]),
    );
    const lanesById: ReadonlyMap<string, LaneGraph['lanes'][number]> = new Map(
        graph.lanes.map((lane) => [lane.id, lane]),
    );
    const controlsByConnection: Map<LaneConnectionId, TrafficSignType> =
        new Map();

    for (const connection of graph.connections) {
        const sourceLane = lanesById.get(connection.sourceLaneId);
        const control: TrafficSignType | undefined =
            sourceLane === undefined
                ? undefined
                : controlsByApproach.get(
                      createApproachKey(
                          connection.nodeId,
                          sourceLane.segmentId,
                      ),
                  );

        if (control !== undefined) {
            controlsByConnection.set(connection.id, control);
        }
    }

    return controlsByConnection;
}

function createApproachKey(nodeId: string, segmentId: string): string {
    return `${nodeId}|${segmentId}`;
}

function createStopDistances(
    graph: LaneGraph,
    trafficSigns: readonly TrafficSign[],
): ReadonlyMap<LaneConnectionId, number> {
    const lanesById: ReadonlyMap<string, Lane> = new Map(
        graph.lanes.map((lane) => [lane.id, lane]),
    );
    const signsByApproach: ReadonlyMap<string, TrafficSign> = new Map(
        trafficSigns
            .filter((sign) => sign.type === 'stop')
            .map((sign) => [
                createApproachKey(sign.nodeId, sign.segmentId),
                sign,
            ]),
    );
    const stopDistances: Map<LaneConnectionId, number> = new Map();

    for (const connection of graph.connections) {
        const sourceLane: Lane | undefined = lanesById.get(
            connection.sourceLaneId,
        );
        const sign: TrafficSign | undefined =
            sourceLane === undefined
                ? undefined
                : signsByApproach.get(
                      createApproachKey(
                          connection.nodeId,
                          sourceLane.segmentId,
                      ),
                  );

        if (sourceLane === undefined || sign === undefined) {
            continue;
        }

        stopDistances.set(
            connection.id,
            getDistanceFromSignToLaneEnd(sourceLane, sign.position),
        );
    }

    return stopDistances;
}
