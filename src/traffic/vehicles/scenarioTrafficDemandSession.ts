import type { SiteBody } from '#/traffic/parking/siteTraffic';
import type { RoadNetwork } from '#/roads/network';
import type {
    ScenarioTrafficLocation,
    ScenarioTrafficDemandWeights,
    ScenarioTrafficRelationship,
    ScenarioTrafficRouteResolution,
} from '#/gameplay/scenarioTraffic';
import {
    findAccessSegmentId,
    resolveScenarioTrafficRoute,
    resolveTrafficLocationArrivalLanes,
} from '#/gameplay/scenarioTraffic';
import type { ParkingPlace } from '#/scenery/parking';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    TownTraffic,
    type DisplayedVehicle,
    type TownTripResult,
} from '#/traffic/parking/townTraffic';
import type { CalculatedRoute } from '#/traffic/routing/model';
import type { RouteSearchOptions } from '#/traffic/routing/routeFinder';
import type { AutomaticTrafficGenerationResult } from '#/traffic/vehicles/automaticTrafficGenerator';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import {
    isHighwayRoute,
    selectHeavyVehicleTypeId,
} from '#/traffic/vehicles/highwayTraffic';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';

/** Each attempt can search a new route, so one request does not try them all. */
const MAXIMUM_TOWN_ATTEMPTS: number = 3;
/** Time for which trips of one relationship use the same view of the traffic. */
const ROUTE_REFRESH_SECONDS: number = 5;
const ARRIVAL_POSITION_TOLERANCE: number = 0.00001;

/**
 * Counts the lifecycle outcomes for one configured origin-destination demand.
 */
export interface ScenarioRelationshipDemandSnapshot {
    readonly blockedSpawnAttempts: number;
    readonly completedTrips: number;
    readonly pendingLimitRejectedTrips: number;
    readonly pendingTrips: number;
    readonly relationshipId: string;
    readonly requestedTrips: number;
    readonly spawnedTrips: number;
    readonly unavailableRouteAttempts: number;
}

/**
 * Reports scenario demand accounting, including trips by relationship.
 */
export interface ScenarioTrafficDemandSnapshot {
    readonly blockedSpawnAttempts: number;
    readonly completedTrips: number;
    readonly pendingLimitRejectedTrips: number;
    readonly pendingTrips: number;
    readonly relationships: readonly ScenarioRelationshipDemandSnapshot[];
    readonly requestedTrips: number;
    readonly spawnedTrips: number;
}

/**
 * Configures deterministic demand selection and bounded pending-trip storage.
 */
export interface ScenarioTrafficDemandSessionOptions {
    readonly locations: readonly ScenarioTrafficLocation[];
    readonly maximumPendingTrips: number;
    /** Parking places for locations that consist of buildings. */
    readonly parkingPlaces?: ReadonlyMap<string, ParkingPlace>;
    readonly relationships: readonly ScenarioTrafficRelationship[];
    readonly seed: number;
    readonly weights?: ScenarioTrafficDemandWeights;
}

interface MutableRelationshipDemand {
    blockedSpawnAttempts: number;
    completedTrips: number;
    pendingLimitRejectedTrips: number;
    requestedTrips: number;
    spawnedTrips: number;
    unavailableRouteAttempts: number;
}

interface RouteAlternatives {
    readonly resolvedAt: number;
    readonly routes: readonly CalculatedRoute[];
}

interface PendingScenarioTrip {
    readonly id: string;
    readonly relationshipId: string;
}

/**
 * Schedules weighted scenario trips through the existing automatic generator.
 *
 * Pending routes are resolved only at scheduled spawn attempts. They are
 * resolved again after a network update, and regularly while drivers look at the
 * traffic.
 */
export class ScenarioTrafficDemandSession {
    private readonly demandByRelationshipId: Map<
        string,
        MutableRelationshipDemand
    >;
    private readonly pendingTrips: PendingScenarioTrip[] = [];
    private readonly relationshipById: ReadonlyMap<
        string,
        ScenarioTrafficRelationship
    >;
    private readonly routeAlternativesByRelationshipId: Map<
        string,
        RouteAlternatives
    > = new Map();
    private readonly routeCursorByRelationshipId: Map<string, number> =
        new Map();
    private readonly relationshipIdByVehicleId: Map<string, string> = new Map();
    private readonly maximumPendingTrips: number;
    private readonly locations: readonly ScenarioTrafficLocation[];
    private readonly relationships: readonly ScenarioTrafficRelationship[];
    private weights: ScenarioTrafficDemandWeights;
    private readonly seed: number;
    private readonly town: TownTraffic | null;
    private randomState: number;
    private nextTripSequence: number = 1;
    private network: RoadNetwork;
    private graph: LaneGraph;

    constructor(
        network: RoadNetwork,
        graph: LaneGraph,
        options: ScenarioTrafficDemandSessionOptions,
    ) {
        this.network = network;
        this.graph = graph;
        this.locations = options.locations;
        this.relationships = options.relationships;
        this.weights = normalizeWeights(this.relationships, options.weights);
        this.maximumPendingTrips = Math.max(
            1,
            Math.floor(options.maximumPendingTrips),
        );
        this.seed = options.seed;
        this.randomState = this.seed;
        this.town = options.locations.some(
            ({ parkingIds }) => parkingIds !== undefined,
        )
            ? new TownTraffic(network, graph, {
                  locations: options.locations,
                  places: options.parkingPlaces ?? new Map(),
                  seed: options.seed,
              })
            : null;
        this.relationshipById = new Map(
            this.relationships.map((relationship) => [
                relationship.id,
                relationship,
            ]),
        );
        this.demandByRelationshipId = new Map(
            this.relationships.map((relationship) => [
                relationship.id,
                createEmptyRelationshipDemand(),
            ]),
        );
    }

    /**
     * Advances scheduled demand using the automatic generator's fixed-step
     * cadence and collision-safe route admission.
     */
    advance(
        elapsedSeconds: number,
        simulation: VehicleSimulation,
        trafficGenerator: AutomaticTrafficGenerator,
    ): AutomaticTrafficGenerationResult {
        for (const relationshipId of this.town?.startReturnTrips(
            simulation,
            trafficGenerator,
        ) ?? []) {
            const demand: MutableRelationshipDemand =
                this.getDemand(relationshipId);
            demand.requestedTrips += 1;
            demand.spawnedTrips += 1;
        }

        return trafficGenerator.advanceWithSpawnAttempt(elapsedSeconds, () =>
            this.requestAndServeTrips(simulation, trafficGenerator),
        );
    }

    /**
     * Counts completed vehicles even while automatic spawning is stopped.
     */
    updateCompletedTrips(
        simulation: VehicleSimulation,
        elapsedSeconds: number = 0,
    ): void {
        this.collectCompletedTrips(simulation);
        for (const relationshipId of this.town?.update(
            simulation,
            elapsedSeconds,
        ) ?? []) {
            this.getDemand(relationshipId).completedTrips += 1;
        }
    }

    /** Sets the vehicles of other owners that move beside the road. */
    setOtherSiteBodies(bodies: readonly SiteBody[]): void {
        this.town?.setOtherSiteBodies(bodies);
    }

    /** Returns the cars that move beside the road or wait there for a gap. */
    getSiteBodies(): readonly SiteBody[] {
        return this.town?.getSiteBodies() ?? [];
    }

    /**
     * Returns the vehicles to draw, including the parked cars of the town.
     */
    getDisplayedVehicles(
        vehicles: readonly Vehicle[],
    ): readonly DisplayedVehicle[] {
        return this.town?.getDisplayedVehicles(vehicles) ?? vehicles;
    }

    /**
     * Replaces the network snapshot while preserving pending and active trips.
     */
    updateNetwork(network: RoadNetwork, graph: LaneGraph): void {
        if (this.network === network && this.graph === graph) {
            return;
        }

        this.network = network;
        this.graph = graph;
        this.routeAlternativesByRelationshipId.clear();
        this.town?.updateNetwork(network, graph);
    }

    /**
     * Replaces weights for future requests without changing current trips.
     */
    updateWeights(weights: ScenarioTrafficDemandWeights): void {
        this.weights = normalizeWeights(this.relationships, weights);
    }

    /**
     * Returns detached cumulative trip accounting for the current session.
     */
    getSnapshot(): ScenarioTrafficDemandSnapshot {
        const relationships: readonly ScenarioRelationshipDemandSnapshot[] =
            this.relationships.map((relationship) => {
                const demand: MutableRelationshipDemand = this.getDemand(
                    relationship.id,
                );

                return {
                    ...demand,
                    pendingTrips: this.pendingTrips.filter(
                        (trip) => trip.relationshipId === relationship.id,
                    ).length,
                    relationshipId: relationship.id,
                };
            });

        return {
            blockedSpawnAttempts: sumRelationshipValues(
                relationships,
                (relationship) => relationship.blockedSpawnAttempts,
            ),
            completedTrips: sumRelationshipValues(
                relationships,
                (relationship) => relationship.completedTrips,
            ),
            pendingLimitRejectedTrips: sumRelationshipValues(
                relationships,
                (relationship) => relationship.pendingLimitRejectedTrips,
            ),
            pendingTrips: this.pendingTrips.length,
            relationships,
            requestedTrips: sumRelationshipValues(
                relationships,
                (relationship) => relationship.requestedTrips,
            ),
            spawnedTrips: sumRelationshipValues(
                relationships,
                (relationship) => relationship.spawnedTrips,
            ),
        };
    }

    /**
     * Resets deterministic demand scheduling and all trip accounting.
     */
    reset(): void {
        this.town?.reset();
        this.pendingTrips.length = 0;
        this.routeAlternativesByRelationshipId.clear();
        this.routeCursorByRelationshipId.clear();
        this.relationshipIdByVehicleId.clear();
        this.nextTripSequence = 1;
        this.randomState = this.seed;

        for (const relationship of this.relationships) {
            this.demandByRelationshipId.set(
                relationship.id,
                createEmptyRelationshipDemand(),
            );
        }
    }

    private requestAndServeTrips(
        simulation: VehicleSimulation,
        trafficGenerator: AutomaticTrafficGenerator,
    ): AutomaticTrafficGenerationResult {
        this.requestTrip();
        let attemptedBlockedSpawn: boolean = false;
        const pendingTripCount: number = this.pendingTrips.length;
        let townAttemptCount: number = 0;

        for (
            let attemptIndex: number = 0;
            attemptIndex < pendingTripCount;
            attemptIndex += 1
        ) {
            const trip: PendingScenarioTrip | undefined =
                this.pendingTrips.shift();
            if (trip === undefined) {
                break;
            }

            const relationship: ScenarioTrafficRelationship | undefined =
                this.relationshipById.get(trip.relationshipId);
            if (
                this.town !== null &&
                relationship !== undefined &&
                this.town.serves(relationship)
            ) {
                if (townAttemptCount >= MAXIMUM_TOWN_ATTEMPTS) {
                    this.pendingTrips.push(trip);
                    continue;
                }
                townAttemptCount += 1;
                const demand: MutableRelationshipDemand = this.getDemand(
                    trip.relationshipId,
                );
                const result: TownTripResult = this.town.startTrip(
                    relationship,
                    simulation,
                    trafficGenerator,
                );
                if (result.status === 'started') {
                    demand.spawnedTrips += 1;
                    return {
                        isAttempted: true,
                        reason: 'spawned',
                        vehicle: result.vehicle,
                    };
                }
                if (result.status === 'blocked') {
                    demand.blockedSpawnAttempts += 1;
                    attemptedBlockedSpawn = true;
                } else {
                    demand.unavailableRouteAttempts += 1;
                }
                this.pendingTrips.push(trip);
                continue;
            }

            const route: CalculatedRoute | null = this.selectCurrentRoute(
                trip.relationshipId,
                simulation,
            );
            if (route === null) {
                this.getDemand(trip.relationshipId).unavailableRouteAttempts +=
                    1;
                this.pendingTrips.push(trip);
                continue;
            }

            const result: AutomaticTrafficGenerationResult =
                trafficGenerator.trySpawnRoute(
                    trip.id,
                    route,
                    simulation,
                    this.town !== null &&
                        isHighwayRoute(this.network, this.graph, route)
                        ? selectHeavyVehicleTypeId(`${this.seed}:${trip.id}`)
                        : undefined,
                );
            if (result.reason === 'spawned' && result.vehicle !== null) {
                const demand: MutableRelationshipDemand = this.getDemand(
                    trip.relationshipId,
                );
                demand.spawnedTrips += 1;
                this.relationshipIdByVehicleId.set(
                    result.vehicle.id,
                    trip.relationshipId,
                );
                return result;
            }

            this.getDemand(trip.relationshipId).blockedSpawnAttempts += 1;
            attemptedBlockedSpawn = true;
            this.pendingTrips.push(trip);
        }

        return createUnsuccessfulDemandResult(
            attemptedBlockedSpawn ? 'spawn-blocked' : 'no-valid-route',
        );
    }

    private requestTrip(): void {
        const relationship: ScenarioTrafficRelationship | null =
            this.selectWeightedRelationship();
        if (relationship === null) {
            return;
        }

        const demand: MutableRelationshipDemand = this.getDemand(
            relationship.id,
        );
        demand.requestedTrips += 1;
        if (this.pendingTrips.length >= this.maximumPendingTrips) {
            demand.pendingLimitRejectedTrips += 1;
            return;
        }

        this.pendingTrips.push({
            id: `scenario-trip-${this.nextTripSequence}`,
            relationshipId: relationship.id,
        });
        this.nextTripSequence += 1;
    }

    private selectWeightedRelationship(): ScenarioTrafficRelationship | null {
        const totalWeight: number = this.relationships.reduce(
            (total, relationship) =>
                total + (this.weights[relationship.id] ?? 0),
            0,
        );
        if (totalWeight <= 0) {
            return null;
        }

        const selection: number = this.nextRandomUnit() * totalWeight;
        let cumulativeWeight: number = 0;
        for (const relationship of this.relationships) {
            cumulativeWeight += this.weights[relationship.id] ?? 0;
            if (selection < cumulativeWeight) {
                return relationship;
            }
        }

        return this.relationships.at(-1) ?? null;
    }

    private selectCurrentRoute(
        relationshipId: string,
        simulation: VehicleSimulation,
    ): CalculatedRoute | null {
        const routeOptions: RouteSearchOptions =
            simulation.getTripRouteOptions();
        const now: number = simulation.getSimulationTimeSeconds();
        const known: RouteAlternatives | undefined =
            this.routeAlternativesByRelationshipId.get(relationshipId);
        const isOutdated: boolean =
            known === undefined ||
            (routeOptions.getLaneDelaySeconds !== undefined &&
                Math.abs(now - known.resolvedAt) >= ROUTE_REFRESH_SECONDS);
        let alternatives: readonly CalculatedRoute[] = known?.routes ?? [];
        if (isOutdated) {
            const relationship: ScenarioTrafficRelationship | undefined =
                this.relationshipById.get(relationshipId);
            if (relationship === undefined) {
                return null;
            }

            const resolution: ScenarioTrafficRouteResolution =
                resolveScenarioTrafficRoute(
                    this.network,
                    this.graph,
                    this.locations,
                    relationship.originLocationId,
                    relationship.destinationLocationId,
                    routeOptions,
                );
            const originLocation: ScenarioTrafficLocation | undefined =
                this.locations.find(
                    (location) => location.id === relationship.originLocationId,
                );
            const destinationLocation: ScenarioTrafficLocation | undefined =
                this.locations.find(
                    (location) =>
                        location.id === relationship.destinationLocationId,
                );
            alternatives =
                resolution.status === 'available' &&
                originLocation !== undefined &&
                destinationLocation !== undefined
                    ? balanceRouteAlternatives(
                          resolution.alternatives,
                          this.network,
                          this.graph,
                          originLocation,
                          destinationLocation,
                      )
                    : [];
            this.routeAlternativesByRelationshipId.set(relationshipId, {
                resolvedAt: now,
                routes: alternatives,
            });
        }

        if (alternatives.length === 0) {
            return null;
        }

        const nextRouteIndex: number =
            this.routeCursorByRelationshipId.get(relationshipId) ?? 0;
        this.routeCursorByRelationshipId.set(
            relationshipId,
            (nextRouteIndex + 1) % alternatives.length,
        );
        return alternatives[nextRouteIndex % alternatives.length] ?? null;
    }

    private collectCompletedTrips(simulation: VehicleSimulation): void {
        if (this.relationshipIdByVehicleId.size === 0) {
            return;
        }

        const activeVehicleIds: ReadonlySet<string> = new Set(
            simulation.getVehicles().map((vehicle) => vehicle.id),
        );
        for (const [vehicleId, relationshipId] of this
            .relationshipIdByVehicleId) {
            if (activeVehicleIds.has(vehicleId)) {
                continue;
            }

            const completedVehicle = simulation.getVehicle(vehicleId);
            if (
                completedVehicle?.movementState === 'completed' &&
                this.hasReachedDestination(completedVehicle, relationshipId)
            ) {
                this.getDemand(relationshipId).completedTrips += 1;
            }
            this.relationshipIdByVehicleId.delete(vehicleId);
        }
    }

    private hasReachedDestination(
        vehicle: Vehicle,
        relationshipId: string,
    ): boolean {
        const relationship = this.relationshipById.get(relationshipId);
        const location = this.locations.find(
            (candidate) => candidate.id === relationship?.destinationLocationId,
        );
        if (
            location === undefined ||
            vehicle.path?.kind !== 'lane' ||
            vehicle.position === null
        ) {
            return false;
        }
        const arrival = resolveTrafficLocationArrivalLanes(
            this.network,
            this.graph,
            location,
        );
        if (
            arrival.status !== 'available' ||
            !arrival.laneEndpoints.some(
                (endpoint) => endpoint.laneId === vehicle.path?.id,
            )
        ) {
            return false;
        }
        const endpoint = this.graph.lanes
            .find((lane) => lane.id === vehicle.path?.id)
            ?.centerline.at(-1);
        return (
            endpoint !== undefined &&
            Math.hypot(
                endpoint.x - vehicle.position.x,
                endpoint.z - vehicle.position.z,
            ) <= ARRIVAL_POSITION_TOLERANCE
        );
    }

    private getDemand(relationshipId: string): MutableRelationshipDemand {
        const demand: MutableRelationshipDemand | undefined =
            this.demandByRelationshipId.get(relationshipId);
        if (demand === undefined) {
            throw new Error(
                `No demand accounting exists for relationship ${relationshipId}.`,
            );
        }

        return demand;
    }

    private nextRandomUnit(): number {
        let value: number = (this.randomState += 0x6d2b79f5);
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);

        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    }
}

function balanceRouteAlternatives(
    routes: readonly CalculatedRoute[],
    network: RoadNetwork,
    graph: LaneGraph,
    origin: ScenarioTrafficLocation,
    destination: ScenarioTrafficLocation,
): readonly CalculatedRoute[] {
    const lanesById = new Map(
        graph.lanes.map((lane) => [lane.id, lane] as const),
    );
    const routesByAccessPair = new Map<string, CalculatedRoute>();

    for (const route of routes) {
        const startLane = lanesById.get(route.start.laneId);
        const destinationLane = lanesById.get(route.destination.laneId);
        if (startLane === undefined || destinationLane === undefined) {
            continue;
        }

        const originAccessIndex: number = origin.accessPoints.findIndex(
            (accessPoint) =>
                accessPoint.nodeId === startLane.startNodeId &&
                findAccessSegmentId(network, accessPoint) ===
                    startLane.segmentId,
        );
        const destinationAccessIndex: number =
            destination.accessPoints.findIndex(
                (accessPoint) =>
                    accessPoint.nodeId === destinationLane.endNodeId &&
                    findAccessSegmentId(network, accessPoint) ===
                        destinationLane.segmentId,
            );
        if (originAccessIndex < 0 || destinationAccessIndex < 0) {
            continue;
        }

        const accessPairKey: string = `${originAccessIndex}:${destinationAccessIndex}`;
        if (!routesByAccessPair.has(accessPairKey)) {
            routesByAccessPair.set(accessPairKey, route);
        }
    }

    const balancedRoutes: readonly CalculatedRoute[] = [
        ...routesByAccessPair.entries(),
    ]
        .sort(([firstKey], [secondKey]) =>
            compareAccessPairKeys(firstKey, secondKey),
        )
        .map(([, route]) => route);

    return balancedRoutes.length > 0 ? balancedRoutes : routes;
}

function compareAccessPairKeys(first: string, second: string): number {
    const [firstOrigin, firstDestination] = first.split(':').map(Number);
    const [secondOrigin, secondDestination] = second.split(':').map(Number);
    return (
        (firstOrigin ?? 0) - (secondOrigin ?? 0) ||
        (firstDestination ?? 0) - (secondDestination ?? 0)
    );
}

function createEmptyRelationshipDemand(): MutableRelationshipDemand {
    return {
        blockedSpawnAttempts: 0,
        completedTrips: 0,
        pendingLimitRejectedTrips: 0,
        requestedTrips: 0,
        spawnedTrips: 0,
        unavailableRouteAttempts: 0,
    };
}

function normalizeWeights(
    relationships: readonly ScenarioTrafficRelationship[],
    weights: ScenarioTrafficDemandWeights | undefined,
): ScenarioTrafficDemandWeights {
    return Object.freeze(
        Object.fromEntries(
            relationships.map((relationship) => {
                const candidate: number =
                    weights?.[relationship.id] ?? relationship.weight;
                return [
                    relationship.id,
                    Number.isFinite(candidate)
                        ? Math.min(100, Math.max(0, Math.round(candidate)))
                        : 0,
                ];
            }),
        ),
    );
}

function sumRelationshipValues(
    relationships: readonly ScenarioRelationshipDemandSnapshot[],
    valueFor: (relationship: ScenarioRelationshipDemandSnapshot) => number,
): number {
    return relationships.reduce(
        (total, relationship) => total + valueFor(relationship),
        0,
    );
}

function createUnsuccessfulDemandResult(
    reason: 'no-valid-route' | 'spawn-blocked',
): AutomaticTrafficGenerationResult {
    return { isAttempted: true, reason, vehicle: null };
}
