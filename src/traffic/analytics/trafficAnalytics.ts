import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import { createRoadDirectionId } from '#/traffic/analytics/directionFlow';
import {
    calculateTrafficMetrics,
    combineTrafficTotals,
    divide,
    EMPTY_TRAFFIC_TOTALS,
    type TrafficElementKind,
    type TrafficHistorySample,
    type TrafficMetrics,
    type TrafficStatistics,
    type TrafficTotals,
    type TripTotals,
} from '#/traffic/analytics/trafficMetrics';
import { JUNCTION_COORDINATION_APPROACH_DISTANCE } from '#/traffic/vehicles/vehicleSimulationConstants';
import type {
    Vehicle,
    VehicleId,
    VehicleRouteStep,
} from '#/traffic/vehicles/vehicleModel';

/** Length of one stored history interval. */
export const TRAFFIC_HISTORY_INTERVAL_SECONDS: number = 5;
/** Number of stored intervals: ten simulated minutes. */
export const TRAFFIC_HISTORY_MAXIMUM_SAMPLES: number = 120;
/** Longest recent period behind current averages and throughput. */
export const TRAFFIC_WINDOW_SECONDS: number = 60;
/**
 * Share of the desired speed at or below which a vehicle moves in congestion.
 *
 * It follows the Highway Capacity Manual, where travel at 30 percent of the
 * free-flow speed or less is the lowest level of service of an urban street.
 */
export const CONGESTION_SPEED_FRACTION: number = 0.3;
/** Excludes brief stops and ordinary acceleration from congestion. */
export const CONGESTION_MINIMUM_SECONDS: number = 5;
/**
 * Distance before an intersection where a vehicle belongs to its approach.
 *
 * It equals the distance at which drivers start to coordinate at a junction.
 */
export const INTERSECTION_APPROACH_DISTANCE: number =
    JUNCTION_COORDINATION_APPROACH_DISTANCE;

const TIME_EPSILON: number = 0.000001;
const ELEMENT_KINDS: readonly TrafficElementKind[] = [
    'segments',
    'directions',
    'lanes',
    'intersections',
];

type Mutable<T> = { -readonly [Key in keyof T]: T[Key] };
type ElementTotals = Record<
    TrafficElementKind,
    Map<string, Mutable<TrafficTotals>>
>;

/**
 * Exposes the vehicle state that analytics reads and never changes.
 */
export interface AnalyticsVehicle {
    readonly currentVehicle: Vehicle;
    readonly dynamics: { readonly normalDesiredSpeed: number };
    readonly routePaths: readonly {
        readonly metrics: { readonly length: number };
        readonly step: VehicleRouteStep;
    }[];
    readonly routeStepIndex: number;
}

type VehicleLocation = Record<TrafficElementKind, string | null> & {
    isOnConnection: boolean;
};

interface VehicleTrip {
    readonly startedAtSeconds: number;
    freeFlowSeconds: number;
    slowSeconds: number;
    location: VehicleLocation;
}

interface AnalyticsInterval {
    startSeconds: number;
    network: Mutable<TrafficTotals>;
    trips: Mutable<TripTotals>;
    elements: ElementTotals;
}

/**
 * Collects traffic statistics from the fixed simulation steps.
 *
 * It only observes vehicles. Time is simulated time, so a paused simulation
 * records nothing.
 */
export class TrafficAnalytics {
    private readonly roadByLaneId: Map<
        string,
        { readonly directionId: string; readonly segmentId: string }
    > = new Map();
    private readonly nodeIdByConnectionId: Map<string, string> = new Map();
    private readonly elementIds: Record<TrafficElementKind, Set<string>> = {
        directions: new Set(),
        intersections: new Set(),
        lanes: new Set(),
        segments: new Set(),
    };
    private readonly tripsByVehicleId: Map<VehicleId, VehicleTrip> = new Map();
    private interval: AnalyticsInterval = createInterval(0);
    private trips: Mutable<TripTotals> = createTripTotals();
    private history: TrafficHistorySample[] = [];

    constructor(graph: LaneGraph) {
        const segmentIdsByNodeId: Map<string, Set<string>> = new Map();
        for (const lane of graph.lanes) {
            const directionId: string = createRoadDirectionId(
                lane.segmentId,
                lane.direction,
            );
            this.roadByLaneId.set(lane.id, {
                directionId,
                segmentId: lane.segmentId,
            });
            this.elementIds.lanes.add(lane.id);
            this.elementIds.directions.add(directionId);
            this.elementIds.segments.add(lane.segmentId);
            for (const nodeId of [lane.startNodeId, lane.endNodeId]) {
                const segmentIds: Set<string> =
                    segmentIdsByNodeId.get(nodeId) ?? new Set();
                segmentIds.add(lane.segmentId);
                segmentIdsByNodeId.set(nodeId, segmentIds);
            }
        }
        for (const [nodeId, segmentIds] of segmentIdsByNodeId) {
            if (segmentIds.size >= 3) this.elementIds.intersections.add(nodeId);
        }
        for (const connection of graph.connections) {
            if (this.elementIds.intersections.has(connection.nodeId)) {
                this.nodeIdByConnectionId.set(connection.id, connection.nodeId);
            }
        }
    }

    /**
     * Starts the trip of a spawned vehicle. A replaced vehicle starts again.
     */
    startTrip(vehicle: AnalyticsVehicle, simulationSeconds: number): void {
        const trip: VehicleTrip = {
            freeFlowSeconds: 0,
            location: createEmptyLocation(),
            slowSeconds: 0,
            startedAtSeconds: simulationSeconds,
        };
        this.tripsByVehicleId.set(vehicle.currentVehicle.id, trip);
        this.interval.network.entries += 1;
        this.moveTo(trip, this.locate(vehicle), false);
    }

    /**
     * Records one fixed step of a vehicle after its movement.
     *
     * The step belongs to the element where it started. `previousPaths` and
     * `previousIndex` describe the route before the step, so elements shorter
     * than the step are counted as passed.
     */
    recordStep(
        vehicle: AnalyticsVehicle,
        distance: number,
        stepSeconds: number,
        previousPaths: AnalyticsVehicle['routePaths'],
        previousIndex: number,
    ): void {
        const trip: VehicleTrip | undefined = this.tripsByVehicleId.get(
            vehicle.currentVehicle.id,
        );
        if (trip === undefined) return;

        // The driver adapts to the speed limit of the road. A driver who was
        // told to stop still wants to drive at the normal speed.
        const desiredSpeed: number =
            vehicle.currentVehicle.desiredSpeed > 0
                ? vehicle.currentVehicle.desiredSpeed
                : vehicle.dynamics.normalDesiredSpeed;
        const freeFlowSeconds: number =
            desiredSpeed > 0
                ? Math.min(distance / desiredSpeed, stepSeconds)
                : stepSeconds;
        const isSlow: boolean =
            desiredSpeed > 0 &&
            vehicle.currentVehicle.speed <=
                desiredSpeed * CONGESTION_SPEED_FRACTION;
        trip.freeFlowSeconds += freeFlowSeconds;
        trip.slowSeconds = isSlow ? trip.slowSeconds + stepSeconds : 0;
        const congestedSeconds: number = isCongested(trip) ? stepSeconds : 0;

        addStep(
            this.interval.network,
            distance,
            stepSeconds,
            freeFlowSeconds,
            congestedSeconds,
        );
        for (const kind of ELEMENT_KINDS) {
            const id: string | null = trip.location[kind];
            if (id !== null) {
                addStep(
                    this.getTotals(kind, id),
                    distance,
                    stepSeconds,
                    freeFlowSeconds,
                    congestedSeconds,
                );
            }
        }

        if (vehicle.routePaths === previousPaths) {
            const end: number = Math.min(
                vehicle.routeStepIndex,
                previousPaths.length,
            );
            for (let index = previousIndex + 1; index < end; index += 1) {
                this.moveTo(
                    trip,
                    this.locateStep(previousPaths[index].step),
                    false,
                );
            }
        }
        if (vehicle.currentVehicle.movementState !== 'completed') {
            this.moveTo(trip, this.locate(vehicle), false);
        }
    }

    /**
     * Finishes the trip of a vehicle that reached its destination.
     */
    completeTrip(vehicleId: VehicleId, simulationSeconds: number): void {
        const trip: VehicleTrip | undefined =
            this.tripsByVehicleId.get(vehicleId);
        if (trip === undefined) return;

        const tripSeconds: number = simulationSeconds - trip.startedAtSeconds;
        this.moveTo(trip, createEmptyLocation(), true);
        this.interval.network.departures += 1;
        for (const totals of [this.trips, this.interval.trips]) {
            totals.completedTrips += 1;
            totals.tripSeconds += tripSeconds;
            totals.tripDelaySeconds += Math.max(
                tripSeconds - trip.freeFlowSeconds,
                0,
            );
        }
        this.tripsByVehicleId.delete(vehicleId);
    }

    /**
     * Stops tracking a removed vehicle without counting a trip.
     */
    forgetVehicle(vehicleId: VehicleId): void {
        this.tripsByVehicleId.delete(vehicleId);
    }

    /**
     * Closes the current history interval when it is long enough.
     */
    finishStep(simulationSeconds: number): void {
        const interval: AnalyticsInterval = this.interval;
        if (
            simulationSeconds - interval.startSeconds <
            TRAFFIC_HISTORY_INTERVAL_SECONDS - TIME_EPSILON
        ) {
            return;
        }

        this.history.push({
            activeVehicles: this.tripsByVehicleId.size,
            congestedVehicles: [...this.tripsByVehicleId.values()].filter(
                isCongested,
            ).length,
            endSeconds: simulationSeconds,
            ...interval.elements,
            network: interval.network,
            startSeconds: interval.startSeconds,
            trips: interval.trips,
        });
        if (this.history.length > TRAFFIC_HISTORY_MAXIMUM_SAMPLES) {
            this.history.shift();
        }

        this.interval = createInterval(simulationSeconds);
        this.interval.network.vehiclesAtStart = this.tripsByVehicleId.size;
        for (const trip of this.tripsByVehicleId.values()) {
            for (const kind of ELEMENT_KINDS) {
                const id: string | null = trip.location[kind];
                if (id !== null) this.getTotals(kind, id).vehiclesAtStart += 1;
            }
        }
    }

    /**
     * Returns metrics of the recent window and the current vehicle counts.
     */
    getStatistics(simulationSeconds: number): TrafficStatistics {
        const samples: readonly TrafficHistorySample[] = this.history.filter(
            (sample) =>
                sample.startSeconds >=
                simulationSeconds - TRAFFIC_WINDOW_SECONDS - TIME_EPSILON,
        );
        const windowSeconds: number =
            simulationSeconds -
            (samples[0]?.startSeconds ?? this.interval.startSeconds);
        const counts: ElementCounts = this.countVehicles();
        const network: TrafficTotals = [
            ...samples.map((sample) => sample.network),
            this.interval.network,
        ].reduce(combineTrafficTotals);
        const collect = (
            kind: TrafficElementKind,
        ): ReadonlyMap<string, TrafficMetrics> =>
            new Map(
                [...this.elementIds[kind]].map((id) => [
                    id,
                    calculateTrafficMetrics(
                        [
                            ...samples.map((sample) => sample[kind].get(id)),
                            this.interval.elements[kind].get(id),
                        ]
                            .map((totals) => totals ?? EMPTY_TRAFFIC_TOTALS)
                            .reduce(combineTrafficTotals),
                        windowSeconds,
                        counts[kind].get(id)?.active ?? 0,
                        counts[kind].get(id)?.congested ?? 0,
                    ),
                ]),
            );

        return {
            directions: collect('directions'),
            intersections: collect('intersections'),
            lanes: collect('lanes'),
            network: {
                ...calculateTrafficMetrics(
                    network,
                    windowSeconds,
                    this.tripsByVehicleId.size,
                    counts.congested,
                ),
                averageTripDelaySeconds: divide(
                    this.trips.tripDelaySeconds,
                    this.trips.completedTrips,
                ),
                averageTripSeconds: divide(
                    this.trips.tripSeconds,
                    this.trips.completedTrips,
                ),
                completedTrips: this.trips.completedTrips,
            },
            segments: collect('segments'),
            simulationSeconds,
            windowSeconds,
        };
    }

    /**
     * Returns finished intervals from the oldest to the latest.
     */
    getHistory(): readonly TrafficHistorySample[] {
        return [...this.history];
    }

    /**
     * Continues the statistics of a simulation that a network edit replaced.
     *
     * Data of removed elements is dropped, because a later road can reuse an
     * identifier. Network totals and trips are kept.
     */
    restoreFrom(
        previous: TrafficAnalytics,
        vehicles: ReadonlyMap<VehicleId, AnalyticsVehicle>,
    ): void {
        this.trips = { ...previous.trips };
        this.interval = {
            elements: this.keepExistingElements(previous.interval.elements),
            network: { ...previous.interval.network },
            startSeconds: previous.interval.startSeconds,
            trips: { ...previous.interval.trips },
        };
        this.history = previous.history.map((sample) => ({
            ...sample,
            ...this.keepExistingElements(sample),
        }));
        this.tripsByVehicleId.clear();
        for (const [vehicleId, previousTrip] of previous.tripsByVehicleId) {
            const vehicle: AnalyticsVehicle | undefined =
                vehicles.get(vehicleId);
            if (vehicle === undefined) continue;

            const { location } = previousTrip;
            const trip: VehicleTrip = {
                ...previousTrip,
                location: {
                    directions: this.keepElement(
                        'directions',
                        location.directions,
                    ),
                    intersections: this.keepElement(
                        'intersections',
                        location.intersections,
                    ),
                    isOnConnection: false,
                    lanes: this.keepElement('lanes', location.lanes),
                    segments: this.keepElement('segments', location.segments),
                },
            };
            this.tripsByVehicleId.set(vehicleId, trip);
            this.moveTo(trip, this.locate(vehicle), false, true);
        }
    }

    /**
     * Removes every trip, total, and history sample.
     */
    clear(): void {
        this.tripsByVehicleId.clear();
        this.interval = createInterval(0);
        this.trips = createTripTotals();
        this.history = [];
    }

    private locate(vehicle: AnalyticsVehicle): VehicleLocation {
        const { currentVehicle, routePaths, routeStepIndex } = vehicle;
        if (currentVehicle.path === null) return createEmptyLocation();

        const location: VehicleLocation = this.locateStep(currentVehicle.path);
        const path: AnalyticsVehicle['routePaths'][number] | undefined =
            routePaths[routeStepIndex];
        const nextStep: VehicleRouteStep | undefined =
            routePaths[routeStepIndex + 1]?.step;
        if (
            path !== undefined &&
            location.lanes === path.step.id &&
            nextStep?.kind === 'connection' &&
            path.metrics.length - currentVehicle.progress <=
                INTERSECTION_APPROACH_DISTANCE
        ) {
            location.intersections =
                this.nodeIdByConnectionId.get(nextStep.id) ?? null;
        }
        return location;
    }

    private locateStep(step: VehicleRouteStep): VehicleLocation {
        const isOnConnection: boolean = step.kind === 'connection';
        const road = isOnConnection
            ? undefined
            : this.roadByLaneId.get(step.id);
        return {
            directions: road?.directionId ?? null,
            intersections: isOnConnection
                ? (this.nodeIdByConnectionId.get(step.id) ?? null)
                : null,
            isOnConnection,
            lanes: road === undefined ? null : step.id,
            segments: road?.segmentId ?? null,
        };
    }

    /**
     * Moves a vehicle between elements and counts entries and departures.
     *
     * A lane or road is passed when the vehicle enters a connection or ends its
     * trip; changing lanes only enters the new lane. An intersection is passed
     * when the vehicle leaves its connection.
     */
    private moveTo(
        trip: VehicleTrip,
        next: VehicleLocation,
        isCompleted: boolean,
        isNetworkEdit: boolean = false,
    ): void {
        const previous: VehicleLocation = trip.location;
        trip.location = next;
        for (const kind of ELEMENT_KINDS) {
            const previousId: string | null = previous[kind];
            const nextId: string | null = next[kind];
            const hasPassed: boolean =
                kind === 'intersections'
                    ? previous.isOnConnection && !next.isOnConnection
                    : isCompleted || next.isOnConnection;
            if (previousId === nextId) continue;

            if (previousId !== null && hasPassed && !isNetworkEdit) {
                this.getTotals(kind, previousId).departures += 1;
            }
            if (nextId !== null) this.getTotals(kind, nextId).entries += 1;
        }
    }

    private getTotals(
        kind: TrafficElementKind,
        id: string,
    ): Mutable<TrafficTotals> {
        const totalsById: Map<string, Mutable<TrafficTotals>> = this.interval
            .elements[kind];
        const existing: Mutable<TrafficTotals> | undefined = totalsById.get(id);
        if (existing !== undefined) return existing;

        const totals: Mutable<TrafficTotals> = { ...EMPTY_TRAFFIC_TOTALS };
        totalsById.set(id, totals);
        return totals;
    }

    private countVehicles(): ElementCounts {
        const counts: ElementCounts = {
            congested: 0,
            directions: new Map(),
            intersections: new Map(),
            lanes: new Map(),
            segments: new Map(),
        };
        for (const trip of this.tripsByVehicleId.values()) {
            const congested: number = isCongested(trip) ? 1 : 0;
            counts.congested += congested;
            for (const kind of ELEMENT_KINDS) {
                const id: string | null = trip.location[kind];
                if (id === null) continue;
                const count = counts[kind].get(id);
                counts[kind].set(id, {
                    active: (count?.active ?? 0) + 1,
                    congested: (count?.congested ?? 0) + congested,
                });
            }
        }
        return counts;
    }

    private keepElement(
        kind: TrafficElementKind,
        id: string | null,
    ): string | null {
        return id !== null && this.elementIds[kind].has(id) ? id : null;
    }

    private keepExistingElements(
        elements: Record<
            TrafficElementKind,
            ReadonlyMap<string, TrafficTotals>
        >,
    ): ElementTotals {
        const keep = (
            kind: TrafficElementKind,
        ): Map<string, Mutable<TrafficTotals>> => {
            const kept: Map<string, Mutable<TrafficTotals>> = new Map();
            for (const [id, totals] of elements[kind]) {
                if (this.elementIds[kind].has(id)) kept.set(id, { ...totals });
            }
            return kept;
        };
        return {
            directions: keep('directions'),
            intersections: keep('intersections'),
            lanes: keep('lanes'),
            segments: keep('segments'),
        };
    }
}

type ElementCounts = Record<
    TrafficElementKind,
    Map<string, { readonly active: number; readonly congested: number }>
> & { congested: number };

function isCongested(trip: VehicleTrip): boolean {
    return trip.slowSeconds >= CONGESTION_MINIMUM_SECONDS - TIME_EPSILON;
}

function addStep(
    totals: Mutable<TrafficTotals>,
    distance: number,
    stepSeconds: number,
    freeFlowSeconds: number,
    congestedSeconds: number,
): void {
    totals.vehicleSeconds += stepSeconds;
    totals.distance += distance;
    totals.freeFlowSeconds += freeFlowSeconds;
    totals.congestedVehicleSeconds += congestedSeconds;
}

function createEmptyLocation(): VehicleLocation {
    return {
        directions: null,
        intersections: null,
        isOnConnection: false,
        lanes: null,
        segments: null,
    };
}

function createInterval(startSeconds: number): AnalyticsInterval {
    return {
        elements: {
            directions: new Map(),
            intersections: new Map(),
            lanes: new Map(),
            segments: new Map(),
        },
        network: { ...EMPTY_TRAFFIC_TOTALS },
        startSeconds,
        trips: createTripTotals(),
    };
}

function createTripTotals(): Mutable<TripTotals> {
    return { completedTrips: 0, tripDelaySeconds: 0, tripSeconds: 0 };
}
