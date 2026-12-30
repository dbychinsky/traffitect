import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    findEntryLaneEndpoints,
    findExitLaneEndpoints,
    type LaneEndpoint,
} from '#/traffic/routing/laneEndpoints';
import {
    findShortestRoute,
    type RouteSearchOptions,
} from '#/traffic/routing/routeFinder';
import type {
    CalculatedRoute,
    RoutingLanePosition,
    RoutingResult,
} from '#/traffic/routing/model';
import { createVehicleRouteSnapshot } from '#/traffic/vehicles/vehicleSpawning';
import type { Vehicle, VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import { createVehicleDriver } from '#/traffic/vehicles/vehicleDrivers';
import {
    selectVehicleTypeId,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { VehicleTripOptions } from '#/traffic/vehicles/vehicleSimulationTypes';
import {
    DEFAULT_FIXED_STEP_SECONDS,
    getNonNegativeFiniteSeconds,
} from '#/traffic/vehicles/fixedStep';
import { createRouteKey } from '#/traffic/vehicles/routePaths';

/**
 * Limits automatic traffic to the shared prototype fleet size.
 */
export const MAXIMUM_AUTOMATIC_VEHICLE_COUNT: number = 50;

/**
 * Defines deterministic automatic traffic scheduling and route selection.
 */
export interface AutomaticTrafficGeneratorOptions {
    readonly fixedStepSeconds?: number;
    readonly maximumActiveVehicleCount?: number;
    readonly maximumRouteAttempts?: number;
    readonly minimumRouteDistance?: number;
    /**
     * Replaces random route selection with this ordered list.
     * The generator spawns the routes in order and starts over after the last
     * one. A route whose entry is blocked is skipped for this spawn and tried
     * again on the next lap, so the order never stalls.
     */
    readonly routePlan?: readonly CalculatedRoute[];
    readonly seed?: number;
    readonly spawnIntervalSeconds?: number;
    readonly vehicleTypeId?: VehicleTypeId;
}

/**
 * Reports one scheduled automatic traffic spawn attempt.
 */
export interface AutomaticTrafficGenerationResult {
    readonly isAttempted: boolean;
    readonly reason:
        | 'maximum-active-vehicles'
        | 'no-valid-entry'
        | 'no-valid-route'
        | 'spawn-blocked'
        | 'spawned'
        | 'waiting';
    readonly vehicle: Vehicle | null;
}

const DEFAULT_MAXIMUM_ROUTE_ATTEMPTS: number = 24;
const DEFAULT_MINIMUM_ROUTE_DISTANCE: number = 4;
const DEFAULT_SEED: number = 0x4d595df4;
const DEFAULT_SPAWN_INTERVAL_SECONDS: number = 2;
const MAXIMUM_SPAWN_ROUTE_ATTEMPTS: number = 8;
const MAXIMUM_RECENT_ROUTE_KEYS: number = 8;
const TIME_EPSILON: number = 0.000001;

/**
 * Schedules reproducible route selection and safe vehicle spawning.
 *
 * The generator has no rendering or UI dependencies and delegates movement,
 * collision-safe spawning, and lifecycle cleanup to VehicleSimulation.
 */
export class AutomaticTrafficGenerator {
    private accumulatedFixedStepSeconds: number = 0;
    private elapsedSinceSpawnSeconds: number = 0;
    private nextVehicleSequence: number = 1;
    private randomState: number;
    private readonly maximumActiveVehicleCount: number;
    private readonly maximumRouteAttempts: number;
    private readonly minimumRouteDistance: number;
    private readonly fixedStepSeconds: number;
    private readonly recentRouteKeys: string[] = [];
    private readonly routePlan: readonly CalculatedRoute[] | null;
    private routePlanCursor: number = 0;
    private readonly seed: number;
    private spawnIntervalSeconds: number;
    private readonly entryLanes: readonly LaneEndpoint[];
    private readonly exitLanes: readonly LaneEndpoint[];
    private readonly vehicleTypeId: VehicleTypeId | undefined;

    constructor(
        private readonly graph: LaneGraph,
        options: AutomaticTrafficGeneratorOptions = {},
    ) {
        this.maximumActiveVehicleCount = resolvePositiveInteger(
            options.maximumActiveVehicleCount,
            MAXIMUM_AUTOMATIC_VEHICLE_COUNT,
        );
        this.maximumRouteAttempts = resolvePositiveInteger(
            options.maximumRouteAttempts,
            DEFAULT_MAXIMUM_ROUTE_ATTEMPTS,
        );
        this.minimumRouteDistance = resolveNonNegativeFiniteNumber(
            options.minimumRouteDistance,
            DEFAULT_MINIMUM_ROUTE_DISTANCE,
        );
        this.fixedStepSeconds = resolvePositiveFiniteNumber(
            options.fixedStepSeconds,
            DEFAULT_FIXED_STEP_SECONDS,
        );
        this.seed = options.seed ?? DEFAULT_SEED;
        this.randomState = this.seed;
        this.spawnIntervalSeconds = resolvePositiveFiniteNumber(
            options.spawnIntervalSeconds,
            DEFAULT_SPAWN_INTERVAL_SECONDS,
        );
        this.vehicleTypeId = options.vehicleTypeId;
        this.routePlan = options.routePlan ?? null;
        this.entryLanes = findEntryLaneEndpoints(graph);
        this.exitLanes = findExitLaneEndpoints(graph);
    }

    /**
     * Advances the spawn scheduler using simulation elapsed time.
     */
    advance(
        elapsedSeconds: number,
        simulation: VehicleSimulation,
    ): AutomaticTrafficGenerationResult {
        return this.advanceWithSpawnAttempt(elapsedSeconds, () =>
            this.spawnVehicle(simulation),
        );
    }

    /**
     * Advances the shared fixed-step spawn cadence and runs its custom attempt.
     */
    advanceWithSpawnAttempt(
        elapsedSeconds: number,
        spawnAttempt: () => AutomaticTrafficGenerationResult,
    ): AutomaticTrafficGenerationResult {
        this.accumulatedFixedStepSeconds +=
            getNonNegativeFiniteSeconds(elapsedSeconds);

        while (
            this.accumulatedFixedStepSeconds + TIME_EPSILON >=
            this.fixedStepSeconds
        ) {
            this.accumulatedFixedStepSeconds = Math.max(
                0,
                this.accumulatedFixedStepSeconds - this.fixedStepSeconds,
            );
            this.elapsedSinceSpawnSeconds += this.fixedStepSeconds;

            if (
                this.elapsedSinceSpawnSeconds + TIME_EPSILON <
                this.spawnIntervalSeconds
            ) {
                continue;
            }

            this.elapsedSinceSpawnSeconds -= this.spawnIntervalSeconds;
            return spawnAttempt();
        }

        return createGenerationResult('waiting');
    }

    /**
     * Returns whether the fleet has room for another vehicle.
     */
    canSpawn(simulation: VehicleSimulation): boolean {
        return simulation.getVehicles().length < this.maximumActiveVehicleCount;
    }

    /**
     * Safely admits a caller-selected route using this generator's vehicle type
     * selection while preserving the caller's stable vehicle ID.
     *
     * A requested type is never replaced by another one.
     */
    trySpawnRoute(
        vehicleId: string,
        route: CalculatedRoute,
        simulation: VehicleSimulation,
        requestedTypeId?: VehicleTypeId,
        trip?: VehicleTripOptions,
    ): AutomaticTrafficGenerationResult {
        if (simulation.getVehicles().length >= this.maximumActiveVehicleCount) {
            return createGenerationResult('maximum-active-vehicles');
        }

        const vehicleTypeId: VehicleTypeId =
            requestedTypeId ??
            this.vehicleTypeId ??
            this.selectAutomaticVehicleType();
        const routeSnapshot: VehicleRoute = createVehicleRouteSnapshot(route);
        const vehicle: Vehicle | null = simulation.spawn(
            vehicleId,
            routeSnapshot,
            0,
            trip?.departureHoldSeconds === undefined ? undefined : 0,
            undefined,
            vehicleTypeId,
            {
                ...trip,
                driver:
                    trip?.driver ??
                    createVehicleDriver(vehicleTypeId, vehicleId),
            },
        );
        if (vehicle !== null) {
            return { isAttempted: true, reason: 'spawned', vehicle };
        }

        if (requestedTypeId === undefined && this.vehicleTypeId === undefined) {
            const alternateVehicle: Vehicle | null = spawnAutomaticVehicle(
                simulation,
                vehicleId,
                routeSnapshot,
                getAlternateVehicleTypeId(vehicleTypeId),
            );
            if (alternateVehicle !== null) {
                return {
                    isAttempted: true,
                    reason: 'spawned',
                    vehicle: alternateVehicle,
                };
            }
        }

        return createGenerationResult('spawn-blocked');
    }

    /**
     * Selects one legal route from the immutable lane graph snapshot.
     */
    selectRoute(routeOptions: RouteSearchOptions = {}): CalculatedRoute | null {
        let fallbackRoute: CalculatedRoute | null = null;

        for (
            let attempt: number = 0;
            attempt < this.maximumRouteAttempts;
            attempt += 1
        ) {
            const route: CalculatedRoute | null =
                this.selectRouteAttempt(routeOptions);

            if (route === null) {
                continue;
            }

            const routeKey: string = createRouteKey(route);
            fallbackRoute ??= route;

            if (!this.recentRouteKeys.includes(routeKey)) {
                this.rememberRoute(routeKey);
                return route;
            }
        }

        if (fallbackRoute !== null) {
            this.rememberRoute(createRouteKey(fallbackRoute));
        }

        return fallbackRoute;
    }

    /**
     * Returns the current simulation-time interval between spawn attempts.
     */
    getSpawnIntervalSeconds(): number {
        return this.spawnIntervalSeconds;
    }

    /**
     * Changes the spawn interval while preserving proportional scheduler
     * progress.
     *
     * The seeded route sequence, vehicle IDs, recent routes, and active
     * vehicles remain untouched.
     * A partially elapsed interval is mapped to the same fraction of the new
     * interval, preventing an interval change from creating an additional spawn
     * attempt by itself.
     */
    setSpawnIntervalSeconds(spawnIntervalSeconds: number): void {
        const nextIntervalSeconds: number = resolvePositiveFiniteNumber(
            spawnIntervalSeconds,
            DEFAULT_SPAWN_INTERVAL_SECONDS,
        );
        const progress: number = Math.min(
            1,
            Math.max(
                0,
                this.elapsedSinceSpawnSeconds / this.spawnIntervalSeconds,
            ),
        );

        this.spawnIntervalSeconds = nextIntervalSeconds;
        this.elapsedSinceSpawnSeconds = progress * nextIntervalSeconds;
    }

    /**
     * Restores the configured seed and clears scheduling and route history.
     */
    reset(): void {
        this.accumulatedFixedStepSeconds = 0;
        this.elapsedSinceSpawnSeconds = 0;
        this.nextVehicleSequence = 1;
        this.randomState = this.seed;
        this.recentRouteKeys.length = 0;
        this.routePlanCursor = 0;
    }

    private spawnVehicle(
        simulation: VehicleSimulation,
    ): AutomaticTrafficGenerationResult {
        if (simulation.getVehicles().length >= this.maximumActiveVehicleCount) {
            return createGenerationResult('maximum-active-vehicles');
        }

        if (this.routePlan !== null) {
            return this.spawnPlannedVehicle(simulation, this.routePlan);
        }

        if (this.entryLanes.length === 0 || this.exitLanes.length === 0) {
            return createGenerationResult('no-valid-entry');
        }

        let hasSelectedRoute: boolean = false;
        // Blocked attempts stay in the history only while this spawn retries,
        // so they do not evict routes of vehicles that actually spawned.
        const spawnedRouteKeys: readonly string[] = [...this.recentRouteKeys];

        for (
            let attempt: number = 0;
            attempt < MAXIMUM_SPAWN_ROUTE_ATTEMPTS;
            attempt += 1
        ) {
            const route: CalculatedRoute | null = this.selectRoute(
                simulation.getTripRouteOptions(),
            );

            // selectRoute already exhausted its own attempts; retrying only
            // repeats the same failing route searches.
            if (route === null) {
                break;
            }

            hasSelectedRoute = true;
            const vehicleTypeId: VehicleTypeId =
                this.vehicleTypeId ?? this.selectAutomaticVehicleType();
            const routeSnapshot: VehicleRoute =
                createVehicleRouteSnapshot(route);
            const vehicle: Vehicle | null = spawnAutomaticVehicle(
                simulation,
                `automatic-${this.nextVehicleSequence}`,
                routeSnapshot,
                vehicleTypeId,
            );

            if (vehicle !== null) {
                this.restoreRouteHistory(spawnedRouteKeys, route);
                this.nextVehicleSequence += 1;
                return { isAttempted: true, reason: 'spawned', vehicle };
            }

            if (this.vehicleTypeId !== undefined) {
                continue;
            }

            const fallbackVehicle: Vehicle | null = spawnAutomaticVehicle(
                simulation,
                `automatic-${this.nextVehicleSequence}`,
                routeSnapshot,
                getAlternateVehicleTypeId(vehicleTypeId),
            );

            if (fallbackVehicle !== null) {
                this.restoreRouteHistory(spawnedRouteKeys, route);
                this.nextVehicleSequence += 1;
                return {
                    isAttempted: true,
                    reason: 'spawned',
                    vehicle: fallbackVehicle,
                };
            }
        }

        this.restoreRouteHistory(spawnedRouteKeys, null);

        return createGenerationResult(
            hasSelectedRoute ? 'spawn-blocked' : 'no-valid-route',
        );
    }

    private spawnPlannedVehicle(
        simulation: VehicleSimulation,
        routePlan: readonly CalculatedRoute[],
    ): AutomaticTrafficGenerationResult {
        if (routePlan.length === 0) {
            return createGenerationResult('no-valid-route');
        }

        const attemptCount: number = Math.min(
            routePlan.length,
            MAXIMUM_SPAWN_ROUTE_ATTEMPTS,
        );

        for (let attempt: number = 0; attempt < attemptCount; attempt += 1) {
            const routeIndex: number =
                (this.routePlanCursor + attempt) % routePlan.length;
            const vehicle: Vehicle | null = this.spawnRoute(
                simulation,
                createVehicleRouteSnapshot(routePlan[routeIndex]),
            );

            if (vehicle !== null) {
                this.routePlanCursor = (routeIndex + 1) % routePlan.length;
                return { isAttempted: true, reason: 'spawned', vehicle };
            }
        }

        return createGenerationResult('spawn-blocked');
    }

    /**
     * Spawns one route with the configured or a random automatic vehicle type,
     * then with the alternate type when the first one does not fit.
     */
    private spawnRoute(
        simulation: VehicleSimulation,
        route: VehicleRoute,
    ): Vehicle | null {
        const vehicleTypeId: VehicleTypeId =
            this.vehicleTypeId ?? this.selectAutomaticVehicleType();
        const vehicle: Vehicle | null = spawnAutomaticVehicle(
            simulation,
            `automatic-${this.nextVehicleSequence}`,
            route,
            vehicleTypeId,
        );

        if (vehicle === null && this.vehicleTypeId === undefined) {
            const fallbackVehicle: Vehicle | null = spawnAutomaticVehicle(
                simulation,
                `automatic-${this.nextVehicleSequence}`,
                route,
                getAlternateVehicleTypeId(vehicleTypeId),
            );

            if (fallbackVehicle !== null) {
                this.nextVehicleSequence += 1;
            }

            return fallbackVehicle;
        }

        if (vehicle !== null) {
            this.nextVehicleSequence += 1;
        }

        return vehicle;
    }

    private restoreRouteHistory(
        routeKeys: readonly string[],
        spawnedRoute: CalculatedRoute | null,
    ): void {
        this.recentRouteKeys.splice(
            0,
            this.recentRouteKeys.length,
            ...routeKeys,
        );

        if (spawnedRoute !== null) {
            this.rememberRoute(createRouteKey(spawnedRoute));
        }
    }

    private selectAutomaticVehicleType(): VehicleTypeId {
        return selectVehicleTypeId('passenger-car', this.nextRandomUnit());
    }

    private selectRouteAttempt(
        routeOptions: RouteSearchOptions,
    ): CalculatedRoute | null {
        if (this.entryLanes.length === 0 || this.exitLanes.length === 0) {
            return null;
        }

        const start: RoutingLanePosition = this.selectStartPosition();
        const destination: RoutingLanePosition =
            this.selectDestinationPosition();
        const result: RoutingResult = findShortestRoute(
            this.graph,
            start,
            destination,
            routeOptions,
        );

        return result.success &&
            result.route.distance >= this.minimumRouteDistance
            ? result.route
            : null;
    }

    private selectStartPosition(): RoutingLanePosition {
        const endpoint: LaneEndpoint = this.selectLaneEndpoint(this.entryLanes);

        return Object.freeze({ distance: 0, laneId: endpoint.laneId });
    }

    private selectDestinationPosition(): RoutingLanePosition {
        const endpoint: LaneEndpoint = this.selectLaneEndpoint(this.exitLanes);

        return Object.freeze({
            distance: endpoint.length,
            laneId: endpoint.laneId,
        });
    }

    private selectLaneEndpoint(
        endpoints: readonly LaneEndpoint[],
    ): LaneEndpoint {
        const index: number = Math.floor(
            this.nextRandomUnit() * endpoints.length,
        );

        return endpoints[index];
    }

    private nextRandomUnit(): number {
        let value: number = (this.randomState += 0x6d2b79f5);
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);

        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    }

    private rememberRoute(routeKey: string): void {
        this.recentRouteKeys.push(routeKey);

        if (this.recentRouteKeys.length > MAXIMUM_RECENT_ROUTE_KEYS) {
            this.recentRouteKeys.shift();
        }
    }
}

/** Spawns a vehicle at the start of a route with the driver of its type. */
function spawnAutomaticVehicle(
    simulation: VehicleSimulation,
    vehicleId: string,
    route: VehicleRoute,
    vehicleTypeId: VehicleTypeId,
): Vehicle | null {
    return simulation.spawn(
        vehicleId,
        route,
        0,
        undefined,
        undefined,
        vehicleTypeId,
        { driver: createVehicleDriver(vehicleTypeId, vehicleId) },
    );
}

function getAlternateVehicleTypeId(
    vehicleTypeId: VehicleTypeId,
): VehicleTypeId {
    return vehicleTypeId === 'hatchback' ? 'sedan' : 'hatchback';
}

function createGenerationResult(
    reason: Exclude<AutomaticTrafficGenerationResult['reason'], 'spawned'>,
): AutomaticTrafficGenerationResult {
    return { isAttempted: reason !== 'waiting', reason, vehicle: null };
}

function resolvePositiveInteger(
    value: number | undefined,
    defaultValue: number,
): number {
    return value !== undefined && Number.isFinite(value) && value >= 1
        ? Math.floor(value)
        : defaultValue;
}

function resolveNonNegativeFiniteNumber(
    value: number | undefined,
    defaultValue: number,
): number {
    return value !== undefined && Number.isFinite(value) && value >= 0
        ? value
        : defaultValue;
}

function resolvePositiveFiniteNumber(
    value: number | undefined,
    defaultValue: number,
): number {
    return value !== undefined && Number.isFinite(value) && value > 0
        ? value
        : defaultValue;
}
