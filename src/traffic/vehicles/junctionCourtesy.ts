import type { RoadNodeId } from '#/roads/model';
import type { LaneConnectionId, LaneGraph } from '#/traffic/lanes/laneGraph';
import { STANDSTILL_SPEED } from '#/traffic/vehicles/vehicleSimulationConstants';
import type { JunctionVehicleState } from '#/traffic/vehicles/junctionCoordinator';

/**
 * Defines the lifecycle stage of a voluntary driver courtesy interaction.
 */
export type CourtesyAgreementState =
    | 'accepted'
    | 'cancelled'
    | 'completed'
    | 'executing'
    | 'expired'
    | 'offered';

/**
 * Describes a bounded voluntary agreement between two specific drivers.
 */
export interface CourtesyAgreement {
    readonly createdAtSeconds: number;
    readonly expiresAtSeconds: number;
    readonly junctionNodeId: RoadNodeId;
    readonly receivingConnectionId: LaneConnectionId;
    readonly receivingVehicleId: string;
    readonly state: CourtesyAgreementState;
    readonly yieldingVehicleId: string;
}

/**
 * Provides the fixed gameplay parameters of voluntary driver courtesy.
 */
export interface CourtesyConfiguration {
    /**
     * Allows test scenarios to compare normal coordination with courtesy off.
     */
    readonly isEnabled: boolean;
    /**
     * Nodes that use traffic signal control and therefore cannot use courtesy.
     */
    readonly signalControlledNodeIds: ReadonlySet<RoadNodeId>;
    /**
     * Nodes whose future motorway, merge, diverge, or roundabout semantics do
     * not permit courtesy.
     */
    readonly unsupportedJunctionNodeIds: ReadonlySet<RoadNodeId>;
    /**
     * Seed used for deterministic driver propensity and opportunity decisions.
     */
    readonly seed: number;
    /**
     * Initial average chance that an eligible driver accepts one offer.
     */
    readonly averageAcceptanceProbability: number;
    /**
     * Continuous stopped waiting time required before a driver can receive an
     * offer.
     */
    readonly minimumWaitingSeconds: number;
    /**
     * Maximum speed of the driver who may voluntarily defer their movement.
     */
    readonly maximumYieldingSpeed: number;
    /**
     * Maximum simulated lifetime of an offer before the receiving vehicle
     * enters the junction.
     */
    readonly offerLifetimeSeconds: number;
    /**
     * Time after a rejected or ended interaction before the junction evaluates
     * another opportunity.
     */
    readonly cooldownSeconds: number;
}

/**
 * Reports lightweight accumulated courtesy activity for development diagnostics.
 */
export interface CourtesyDiagnostics {
    readonly acceptedOffers: number;
    readonly activeAgreements: number;
    readonly completedAgreements: number;
    readonly eligibleJunctionCount: number;
    readonly expiredOrCancelledAgreements: number;
    readonly opportunities: number;
    readonly rejectedOffers: number;
}

/**
 * Captures deterministic courtesy state while a junction coordinator is rebuilt.
 */
export interface JunctionCourtesySnapshot {
    readonly acceptedOffers: number;
    readonly agreements: readonly CourtesyAgreement[];
    readonly completedAgreements: number;
    readonly cooldownUntilSecondsByNodeId: readonly (readonly [
        RoadNodeId,
        number,
    ])[];
    readonly expiredOrCancelledAgreements: number;
    readonly opportunities: number;
    readonly opportunitySequenceByNodeId: readonly (readonly [
        RoadNodeId,
        number,
    ])[];
    readonly rejectedOffers: number;
    readonly simulationSeconds: number;
    readonly waitingByVehicleId: readonly (readonly [
        string,
        LaneConnectionId,
        number,
    ])[];
}

/**
 * Identifies one receiver and one driver that could make an offer.
 */
export interface CourtesyOpportunity {
    readonly junctionNodeId: RoadNodeId;
    readonly receivingConnectionId: LaneConnectionId;
    readonly receivingVehicleId: string;
    readonly yieldingVehicleId: string;
}

/**
 * Lists signal events caused by lifecycle transitions during one fixed step.
 */
export interface CourtesyLifecycleEvents {
    readonly completedReceivingVehicleIds: ReadonlySet<string>;
    readonly offeredYieldingVehicleIds: ReadonlySet<string>;
}

/**
 * Holds one continuous waiting counter for the head vehicle of an approach.
 */
interface CourtesyWaitingState {
    readonly connectionId: LaneConnectionId;
    ticks: number;
}

/**
 * Stores a mutable agreement while keeping its public view immutable.
 */
interface MutableCourtesyAgreement {
    readonly createdAtSeconds: number;
    readonly expiresAtSeconds: number;
    readonly junctionNodeId: RoadNodeId;
    readonly receivingConnectionId: LaneConnectionId;
    readonly receivingVehicleId: string;
    state: CourtesyAgreementState;
    readonly yieldingVehicleId: string;
}

/**
 * Provides central default values for the initial courtesy gameplay tuning.
 */
export const DEFAULT_COURTESY_CONFIGURATION: CourtesyConfiguration =
    Object.freeze({
        averageAcceptanceProbability: 0.2,
        cooldownSeconds: 15,
        isEnabled: true,
        maximumYieldingSpeed: 10 / 3.6,
        minimumWaitingSeconds: 15,
        offerLifetimeSeconds: 5,
        seed: 0x43525459,
        signalControlledNodeIds: new Set<RoadNodeId>(),
        unsupportedJunctionNodeIds: new Set<RoadNodeId>(),
    });

/**
 * Merges simulation-specific courtesy overrides with the initial gameplay
 * defaults without mutating shared configuration.
 */
export function createCourtesyConfiguration(
    overrides: Partial<CourtesyConfiguration> = {},
): CourtesyConfiguration {
    return Object.freeze({
        ...DEFAULT_COURTESY_CONFIGURATION,
        ...overrides,
        signalControlledNodeIds:
            overrides.signalControlledNodeIds ??
            DEFAULT_COURTESY_CONFIGURATION.signalControlledNodeIds,
        unsupportedJunctionNodeIds:
            overrides.unsupportedJunctionNodeIds ??
            DEFAULT_COURTESY_CONFIGURATION.unsupportedJunctionNodeIds,
    });
}

/**
 * Manages deterministic, junction-local voluntary courtesy agreements.
 *
 * It does not decide legal right of way.
 * The junction coordinator supplies the candidate pair and continues to apply
 * all ordinary admission, reservation, capacity, and collision rules.
 */
export class JunctionCourtesyController {
    private readonly agreementByNodeId: Map<
        RoadNodeId,
        MutableCourtesyAgreement
    > = new Map();
    private readonly cooldownUntilSecondsByNodeId: Map<RoadNodeId, number> =
        new Map();
    private readonly eligibleNodeIds: ReadonlySet<RoadNodeId>;
    private readonly connectionNodeIds: ReadonlyMap<
        LaneConnectionId,
        RoadNodeId
    >;
    private readonly waitingByVehicleId: Map<string, CourtesyWaitingState> =
        new Map();
    private readonly opportunitySequenceByNodeId: Map<RoadNodeId, number> =
        new Map();
    private readonly waitingTicks: number;
    private simulationSeconds: number = 0;
    private opportunities: number = 0;
    private acceptedOffers: number = 0;
    private rejectedOffers: number = 0;
    private completedAgreements: number = 0;
    private expiredOrCancelledAgreements: number = 0;

    /**
     * Creates courtesy state for one immutable lane graph and fixed simulation
     * rate.
     */
    constructor(
        graph: LaneGraph,
        private readonly fixedStepSeconds: number,
        private readonly configuration: CourtesyConfiguration = DEFAULT_COURTESY_CONFIGURATION,
    ) {
        this.connectionNodeIds = new Map(
            graph.connections.map((connection) => [
                connection.id,
                connection.nodeId,
            ]),
        );
        this.eligibleNodeIds = findEligibleCourtesyJunctionNodeIds(
            graph,
            configuration,
        );
        this.waitingTicks = Math.max(
            1,
            Math.ceil(
                configuration.minimumWaitingSeconds /
                    Math.max(fixedStepSeconds, Number.EPSILON),
            ),
        );
    }

    /**
     * Advances agreement lifecycle and continuous head-of-approach waiting.
     */
    advance(
        approachingVehicles: readonly JunctionVehicleState[],
        allVehicles: readonly JunctionVehicleState[],
    ): CourtesyLifecycleEvents {
        if (!this.configuration.isEnabled) {
            return createEmptyLifecycleEvents();
        }

        this.simulationSeconds += this.fixedStepSeconds;
        const events: MutableCourtesyLifecycleEvents = {
            completedReceivingVehicleIds: new Set(),
            offeredYieldingVehicleIds: new Set(),
        };
        const vehiclesById: ReadonlyMap<string, JunctionVehicleState> = new Map(
            allVehicles.map((vehicle) => [vehicle.id, vehicle]),
        );

        this.advanceAgreements(vehiclesById, events);
        this.updateWaitingVehicles(approachingVehicles);
        return freezeLifecycleEvents(events);
    }

    /**
     * Returns stopped approach-head vehicles that can receive a new offer now.
     */
    getEligibleReceivers(
        approachingVehicles: readonly JunctionVehicleState[],
        blockedConnectionIds: ReadonlySet<LaneConnectionId>,
    ): readonly JunctionVehicleState[] {
        if (!this.configuration.isEnabled) {
            return [];
        }

        return approachingVehicles
            .filter(
                (vehicle) =>
                    this.isVehicleAtEligibleJunction(vehicle) &&
                    !blockedConnectionIds.has(vehicle.connectionId) &&
                    this.getWaitingTicks(vehicle) >= this.waitingTicks &&
                    !this.isVehicleInAgreement(vehicle.id),
            )
            .sort(
                (first, second) =>
                    this.getWaitingTicks(second) -
                        this.getWaitingTicks(first) ||
                    first.id.localeCompare(second.id),
            );
    }

    /**
     * Evaluates one discrete opportunity and creates an offered agreement only
     * when the yielding driver accepts it.
     */
    evaluateOpportunity(
        opportunity: CourtesyOpportunity,
    ): CourtesyLifecycleEvents {
        if (!this.canEvaluateOpportunity(opportunity)) {
            return createEmptyLifecycleEvents();
        }

        this.opportunities += 1;
        const opportunitySequence: number =
            (this.opportunitySequenceByNodeId.get(opportunity.junctionNodeId) ??
                0) + 1;
        this.opportunitySequenceByNodeId.set(
            opportunity.junctionNodeId,
            opportunitySequence,
        );
        const acceptanceProbability: number = this.getDriverCourtesyPropensity(
            opportunity.yieldingVehicleId,
        );
        const accepted: boolean =
            createDeterministicFraction(
                this.configuration.seed,
                opportunity.junctionNodeId,
                opportunity.receivingVehicleId,
                opportunity.yieldingVehicleId,
                String(opportunitySequence),
            ) < acceptanceProbability;

        if (!accepted) {
            this.rejectedOffers += 1;
            this.startCooldown(opportunity.junctionNodeId);
            return createEmptyLifecycleEvents();
        }

        const agreement: MutableCourtesyAgreement = {
            createdAtSeconds: this.simulationSeconds,
            expiresAtSeconds:
                this.simulationSeconds +
                this.configuration.offerLifetimeSeconds,
            junctionNodeId: opportunity.junctionNodeId,
            receivingConnectionId: opportunity.receivingConnectionId,
            receivingVehicleId: opportunity.receivingVehicleId,
            state: 'offered',
            yieldingVehicleId: opportunity.yieldingVehicleId,
        };
        this.agreementByNodeId.set(opportunity.junctionNodeId, agreement);

        return freezeLifecycleEvents({
            completedReceivingVehicleIds: new Set(),
            offeredYieldingVehicleIds: new Set([opportunity.yieldingVehicleId]),
        });
    }

    /**
     * Returns whether an active agreement makes the first vehicle yield to the
     * second vehicle.
     */
    isYieldingTo(
        yieldingVehicle: JunctionVehicleState,
        receivingVehicle: JunctionVehicleState,
    ): boolean {
        const nodeId: RoadNodeId | undefined = this.connectionNodeIds.get(
            receivingVehicle.connectionId,
        );
        const agreement: MutableCourtesyAgreement | undefined =
            nodeId === undefined
                ? undefined
                : this.agreementByNodeId.get(nodeId);

        return (
            agreement !== undefined &&
            isActiveAgreementState(agreement.state) &&
            agreement.yieldingVehicleId === yieldingVehicle.id &&
            agreement.receivingVehicleId === receivingVehicle.id &&
            agreement.receivingConnectionId === receivingVehicle.connectionId
        );
    }

    /**
     * Returns whether the first vehicle may ignore only the second vehicle's
     * ordinary priority because that driver has an active agreement to yield.
     */
    isReceivingCourtesyFrom(
        receivingVehicle: JunctionVehicleState,
        yieldingVehicle: JunctionVehicleState,
    ): boolean {
        return this.isYieldingTo(yieldingVehicle, receivingVehicle);
    }

    /**
     * Returns whether a node has a simple enough physical topology for courtesy.
     */
    isEligibleJunction(nodeId: RoadNodeId): boolean {
        return this.eligibleNodeIds.has(nodeId);
    }

    /**
     * Returns whether a driver can safely choose to defer a movement at its
     * present low speed.
     */
    canYieldSafely(vehicle: JunctionVehicleState): boolean {
        return (
            this.isVehicleAtEligibleJunction(vehicle) &&
            !vehicle.isInConnection &&
            vehicle.isCommittedToEntry !== true &&
            (vehicle.speed ?? 0) <= this.configuration.maximumYieldingSpeed
        );
    }

    /**
     * Returns whether a driver currently participates in an active agreement.
     */
    hasActiveAgreementFor(vehicleId: string): boolean {
        return this.isVehicleInAgreement(vehicleId);
    }

    /**
     * Returns an immutable agreement snapshot for diagnostics and tests.
     */
    getAgreement(nodeId: RoadNodeId): CourtesyAgreement | null {
        const agreement: MutableCourtesyAgreement | undefined =
            this.agreementByNodeId.get(nodeId);

        return agreement === undefined ? null : freezeAgreement(agreement);
    }

    /**
     * Returns accumulated courtesy metrics without scanning the road network.
     */
    getDiagnostics(): CourtesyDiagnostics {
        return Object.freeze({
            acceptedOffers: this.acceptedOffers,
            activeAgreements: this.agreementByNodeId.size,
            completedAgreements: this.completedAgreements,
            eligibleJunctionCount: this.eligibleNodeIds.size,
            expiredOrCancelledAgreements: this.expiredOrCancelledAgreements,
            opportunities: this.opportunities,
            rejectedOffers: this.rejectedOffers,
        });
    }

    /**
     * Returns the deterministic courtesy state needed to continue simulation.
     */
    createSnapshot(): JunctionCourtesySnapshot {
        return Object.freeze({
            acceptedOffers: this.acceptedOffers,
            agreements: Object.freeze(
                [...this.agreementByNodeId.values()].map(freezeAgreement),
            ),
            completedAgreements: this.completedAgreements,
            cooldownUntilSecondsByNodeId: Object.freeze(
                [...this.cooldownUntilSecondsByNodeId.entries()].map((entry) =>
                    Object.freeze(entry),
                ),
            ),
            expiredOrCancelledAgreements: this.expiredOrCancelledAgreements,
            opportunities: this.opportunities,
            opportunitySequenceByNodeId: Object.freeze(
                [...this.opportunitySequenceByNodeId.entries()].map((entry) =>
                    Object.freeze(entry),
                ),
            ),
            rejectedOffers: this.rejectedOffers,
            simulationSeconds: this.simulationSeconds,
            waitingByVehicleId: Object.freeze(
                [...this.waitingByVehicleId.entries()].map(
                    ([vehicleId, state]) =>
                        Object.freeze([
                            vehicleId,
                            state.connectionId,
                            state.ticks,
                        ] as const),
                ),
            ),
        });
    }

    /**
     * Restores courtesy state that still belongs to an eligible junction.
     */
    restoreSnapshot(snapshot: JunctionCourtesySnapshot): void {
        this.simulationSeconds = snapshot.simulationSeconds;
        this.opportunities = snapshot.opportunities;
        this.acceptedOffers = snapshot.acceptedOffers;
        this.rejectedOffers = snapshot.rejectedOffers;
        this.completedAgreements = snapshot.completedAgreements;
        this.expiredOrCancelledAgreements =
            snapshot.expiredOrCancelledAgreements;

        for (const agreement of snapshot.agreements) {
            if (
                this.eligibleNodeIds.has(agreement.junctionNodeId) &&
                this.connectionNodeIds.get(agreement.receivingConnectionId) ===
                    agreement.junctionNodeId
            ) {
                this.agreementByNodeId.set(agreement.junctionNodeId, {
                    ...agreement,
                });
            }
        }

        for (const [
            nodeId,
            untilSeconds,
        ] of snapshot.cooldownUntilSecondsByNodeId) {
            if (this.eligibleNodeIds.has(nodeId)) {
                this.cooldownUntilSecondsByNodeId.set(nodeId, untilSeconds);
            }
        }
        for (const [nodeId, sequence] of snapshot.opportunitySequenceByNodeId) {
            if (this.eligibleNodeIds.has(nodeId)) {
                this.opportunitySequenceByNodeId.set(nodeId, sequence);
            }
        }
        for (const [
            vehicleId,
            connectionId,
            ticks,
        ] of snapshot.waitingByVehicleId) {
            if (this.connectionNodeIds.has(connectionId)) {
                this.waitingByVehicleId.set(vehicleId, { connectionId, ticks });
            }
        }
    }

    /**
     * Clears active agreements, waiting counters, cooldowns, and diagnostics.
     */
    reset(): void {
        this.agreementByNodeId.clear();
        this.cooldownUntilSecondsByNodeId.clear();
        this.waitingByVehicleId.clear();
        this.opportunitySequenceByNodeId.clear();
        this.simulationSeconds = 0;
        this.opportunities = 0;
        this.acceptedOffers = 0;
        this.rejectedOffers = 0;
        this.completedAgreements = 0;
        this.expiredOrCancelledAgreements = 0;
    }

    private advanceAgreements(
        vehiclesById: ReadonlyMap<string, JunctionVehicleState>,
        events: MutableCourtesyLifecycleEvents,
    ): void {
        for (const [nodeId, agreement] of this.agreementByNodeId) {
            const receivingVehicle: JunctionVehicleState | undefined =
                vehiclesById.get(agreement.receivingVehicleId);
            const yieldingVehicle: JunctionVehicleState | undefined =
                vehiclesById.get(agreement.yieldingVehicleId);

            if (isAgreementReceiverInMovement(agreement, receivingVehicle)) {
                agreement.state = 'executing';
                continue;
            }

            if (agreement.state === 'executing') {
                this.completeAgreement(nodeId, agreement, events);
                continue;
            }

            if (this.simulationSeconds >= agreement.expiresAtSeconds) {
                this.endAgreement(nodeId, agreement, 'expired');
                continue;
            }

            if (
                !isAgreementVehicleStillApproaching(
                    agreement,
                    receivingVehicle,
                    yieldingVehicle,
                )
            ) {
                this.endAgreement(nodeId, agreement, 'cancelled');
                continue;
            }

            if (agreement.state === 'offered') {
                agreement.state = 'accepted';
                this.acceptedOffers += 1;
            }
        }
    }

    private updateWaitingVehicles(
        approachingVehicles: readonly JunctionVehicleState[],
    ): void {
        const waitingApproaches: readonly JunctionVehicleState[] =
            approachingVehicles.filter(
                (vehicle) =>
                    this.isVehicleAtEligibleJunction(vehicle) &&
                    (vehicle.speed ?? 0) <= STANDSTILL_SPEED,
            );
        const waitingVehicleIds: ReadonlySet<string> = new Set(
            waitingApproaches.map((vehicle) => vehicle.id),
        );

        for (const vehicleId of this.waitingByVehicleId.keys()) {
            if (!waitingVehicleIds.has(vehicleId)) {
                this.waitingByVehicleId.delete(vehicleId);
            }
        }

        for (const vehicle of waitingApproaches) {
            const previous: CourtesyWaitingState | undefined =
                this.waitingByVehicleId.get(vehicle.id);

            if (previous?.connectionId !== vehicle.connectionId) {
                this.waitingByVehicleId.set(vehicle.id, {
                    connectionId: vehicle.connectionId,
                    ticks: 1,
                });
                continue;
            }

            previous.ticks = Math.min(
                previous.ticks + 1,
                Number.MAX_SAFE_INTEGER,
            );
        }
    }

    private canEvaluateOpportunity(opportunity: CourtesyOpportunity): boolean {
        const activeAgreement: MutableCourtesyAgreement | undefined =
            this.agreementByNodeId.get(opportunity.junctionNodeId);
        const cooldownUntil: number =
            this.cooldownUntilSecondsByNodeId.get(opportunity.junctionNodeId) ??
            0;

        return (
            this.configuration.isEnabled &&
            this.eligibleNodeIds.has(opportunity.junctionNodeId) &&
            activeAgreement === undefined &&
            cooldownUntil <= this.simulationSeconds &&
            !this.isVehicleInAgreement(opportunity.receivingVehicleId) &&
            !this.isVehicleInAgreement(opportunity.yieldingVehicleId)
        );
    }

    private isVehicleAtEligibleJunction(
        vehicle: JunctionVehicleState,
    ): boolean {
        const nodeId: RoadNodeId | undefined = this.connectionNodeIds.get(
            vehicle.connectionId,
        );

        return nodeId !== undefined && this.eligibleNodeIds.has(nodeId);
    }

    private isVehicleInAgreement(vehicleId: string): boolean {
        return [...this.agreementByNodeId.values()].some(
            (agreement) =>
                agreement.receivingVehicleId === vehicleId ||
                agreement.yieldingVehicleId === vehicleId,
        );
    }

    private getWaitingTicks(vehicle: JunctionVehicleState): number {
        const state: CourtesyWaitingState | undefined =
            this.waitingByVehicleId.get(vehicle.id);

        return state?.connectionId === vehicle.connectionId ? state.ticks : 0;
    }

    private getDriverCourtesyPropensity(vehicleId: string): number {
        const variation: number =
            0.5 +
            createDeterministicFraction(
                this.configuration.seed,
                vehicleId,
                'courtesy-propensity',
            );

        return Math.min(
            1,
            this.configuration.averageAcceptanceProbability * variation,
        );
    }

    private completeAgreement(
        nodeId: RoadNodeId,
        agreement: MutableCourtesyAgreement,
        events: MutableCourtesyLifecycleEvents,
    ): void {
        agreement.state = 'completed';
        this.agreementByNodeId.delete(nodeId);
        this.completedAgreements += 1;
        events.completedReceivingVehicleIds.add(agreement.receivingVehicleId);
        this.startCooldown(nodeId);
    }

    private endAgreement(
        nodeId: RoadNodeId,
        agreement: MutableCourtesyAgreement,
        state: 'cancelled' | 'expired',
    ): void {
        agreement.state = state;
        this.agreementByNodeId.delete(nodeId);
        this.expiredOrCancelledAgreements += 1;
        this.startCooldown(nodeId);
    }

    private startCooldown(nodeId: RoadNodeId): void {
        this.cooldownUntilSecondsByNodeId.set(
            nodeId,
            this.simulationSeconds + this.configuration.cooldownSeconds,
        );
    }
}

/**
 * Finds junction nodes whose physical lane topology permits courtesy.
 */
export function findEligibleCourtesyJunctionNodeIds(
    graph: LaneGraph,
    configuration: CourtesyConfiguration = DEFAULT_COURTESY_CONFIGURATION,
): ReadonlySet<RoadNodeId> {
    if (!configuration.isEnabled) {
        return new Set();
    }

    const approachesByNodeId: Map<
        RoadNodeId,
        Map<string, JunctionApproachLaneCounts>
    > = createJunctionApproachLaneCounts(graph);
    const eligibleNodeIds: Set<RoadNodeId> = new Set();

    for (const [nodeId, approachesBySegmentId] of approachesByNodeId) {
        if (
            configuration.signalControlledNodeIds.has(nodeId) ||
            configuration.unsupportedJunctionNodeIds.has(nodeId) ||
            approachesBySegmentId.size < 3 ||
            approachesBySegmentId.size > 4 ||
            [...approachesBySegmentId.values()].some(
                (approach) =>
                    approach.incomingLaneCount > 1 ||
                    approach.outgoingLaneCount > 1 ||
                    approach.incomingLaneCount + approach.outgoingLaneCount ===
                        0,
            )
        ) {
            continue;
        }

        eligibleNodeIds.add(nodeId);
    }

    return eligibleNodeIds;
}

/**
 * Counts directed lanes of one physical road approach at a node.
 */
interface JunctionApproachLaneCounts {
    incomingLaneCount: number;
    outgoingLaneCount: number;
}

/**
 * Holds mutable lifecycle signal collections before they become immutable.
 */
interface MutableCourtesyLifecycleEvents {
    readonly completedReceivingVehicleIds: Set<string>;
    readonly offeredYieldingVehicleIds: Set<string>;
}

function createJunctionApproachLaneCounts(
    graph: LaneGraph,
): Map<RoadNodeId, Map<string, JunctionApproachLaneCounts>> {
    const approachesByNodeId: Map<
        RoadNodeId,
        Map<string, JunctionApproachLaneCounts>
    > = new Map();

    for (const lane of graph.lanes) {
        incrementApproachLaneCount(
            approachesByNodeId,
            lane.endNodeId,
            lane.segmentId,
            'incomingLaneCount',
        );
        incrementApproachLaneCount(
            approachesByNodeId,
            lane.startNodeId,
            lane.segmentId,
            'outgoingLaneCount',
        );
    }

    return approachesByNodeId;
}

function incrementApproachLaneCount(
    approachesByNodeId: Map<
        RoadNodeId,
        Map<string, JunctionApproachLaneCounts>
    >,
    nodeId: RoadNodeId,
    segmentId: string,
    direction: keyof JunctionApproachLaneCounts,
): void {
    const approachesBySegmentId: Map<string, JunctionApproachLaneCounts> =
        approachesByNodeId.get(nodeId) ?? new Map();
    const counts: JunctionApproachLaneCounts = approachesBySegmentId.get(
        segmentId,
    ) ?? {
        incomingLaneCount: 0,
        outgoingLaneCount: 0,
    };

    counts[direction] += 1;
    approachesBySegmentId.set(segmentId, counts);
    approachesByNodeId.set(nodeId, approachesBySegmentId);
}

function isActiveAgreementState(state: CourtesyAgreementState): boolean {
    return state === 'offered' || state === 'accepted' || state === 'executing';
}

function isAgreementReceiverInMovement(
    agreement: MutableCourtesyAgreement,
    receivingVehicle: JunctionVehicleState | undefined,
): boolean {
    return (
        receivingVehicle?.id === agreement.receivingVehicleId &&
        receivingVehicle.connectionId === agreement.receivingConnectionId &&
        receivingVehicle.isInConnection
    );
}

function isAgreementVehicleStillApproaching(
    agreement: MutableCourtesyAgreement,
    receivingVehicle: JunctionVehicleState | undefined,
    yieldingVehicle: JunctionVehicleState | undefined,
): boolean {
    return (
        receivingVehicle?.id === agreement.receivingVehicleId &&
        receivingVehicle.connectionId === agreement.receivingConnectionId &&
        !receivingVehicle.isInConnection &&
        yieldingVehicle?.id === agreement.yieldingVehicleId &&
        !yieldingVehicle.isInConnection &&
        yieldingVehicle.isCommittedToEntry !== true
    );
}

function createDeterministicFraction(
    seed: number,
    ...parts: readonly string[]
): number {
    let hash: number = seed >>> 0;

    for (const part of parts) {
        for (let index: number = 0; index < part.length; index += 1) {
            hash = Math.imul(hash ^ part.charCodeAt(index), 0x45d9f3b);
            hash ^= hash >>> 16;
        }
    }

    return (hash >>> 0) / 0x1_0000_0000;
}

function freezeAgreement(
    agreement: MutableCourtesyAgreement,
): CourtesyAgreement {
    return Object.freeze({ ...agreement });
}

function createEmptyLifecycleEvents(): CourtesyLifecycleEvents {
    return Object.freeze({
        completedReceivingVehicleIds: new Set<string>(),
        offeredYieldingVehicleIds: new Set<string>(),
    });
}

function freezeLifecycleEvents(
    events: MutableCourtesyLifecycleEvents,
): CourtesyLifecycleEvents {
    return Object.freeze({
        completedReceivingVehicleIds: new Set(
            events.completedReceivingVehicleIds,
        ),
        offeredYieldingVehicleIds: new Set(events.offeredYieldingVehicleIds),
    });
}
