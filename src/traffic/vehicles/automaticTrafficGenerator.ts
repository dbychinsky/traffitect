import type { Lane, LaneGraph, LaneId } from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';
import { createVehicleRouteSnapshot } from './vehicleSpawning';
import type { Vehicle } from './vehicleModel';
import type { VehicleTypeId } from './vehicleTypes';
import { VehicleSimulation } from './vehicleSimulation';

/** Limits automatic traffic to the current prototype fleet size. */
export const MAXIMUM_AUTOMATIC_VEHICLE_COUNT: number = 20;

/** Defines deterministic automatic traffic scheduling and route selection. */
export interface AutomaticTrafficGeneratorOptions {
    readonly fixedStepSeconds?: number;
    readonly maximumActiveVehicleCount?: number;
    readonly maximumRouteAttempts?: number;
    readonly minimumRouteDistance?: number;
    readonly seed?: number;
    readonly spawnIntervalSeconds?: number;
    readonly vehicleTypeId?: VehicleTypeId;
}

/** Reports one scheduled automatic traffic spawn attempt. */
export interface AutomaticTrafficGenerationResult {
    readonly attempted: boolean;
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
const DEFAULT_FIXED_STEP_SECONDS: number = 1 / 60;
const DEFAULT_MINIMUM_ROUTE_DISTANCE: number = 4;
const DEFAULT_SEED: number = 0x4d595df4;
const DEFAULT_SPAWN_INTERVAL_SECONDS: number = 2;
const MAXIMUM_SPAWN_ROUTE_ATTEMPTS: number = 8;
const MAXIMUM_RECENT_ROUTE_KEYS: number = 8;
const MINIMUM_LANE_LENGTH: number = 0.000001;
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
    private readonly seed: number;
    private spawnIntervalSeconds: number;
    private readonly entryLanes: readonly LaneEndpoint[];
    private readonly exitLanes: readonly LaneEndpoint[];
    private readonly vehicleTypeId: VehicleTypeId | undefined;

    constructor(
        private readonly graph: LaneGraph,
        options: AutomaticTrafficGeneratorOptions = {},
    ) {
        this.maximumActiveVehicleCount = Math.max(
            1,
            options.maximumActiveVehicleCount ??
                MAXIMUM_AUTOMATIC_VEHICLE_COUNT,
        );
        this.maximumRouteAttempts = Math.max(
            1,
            options.maximumRouteAttempts ?? DEFAULT_MAXIMUM_ROUTE_ATTEMPTS,
        );
        this.minimumRouteDistance = Math.max(
            0,
            options.minimumRouteDistance ?? DEFAULT_MINIMUM_ROUTE_DISTANCE,
        );
        this.fixedStepSeconds = Math.max(
            Number.EPSILON,
            options.fixedStepSeconds ?? DEFAULT_FIXED_STEP_SECONDS,
        );
        this.seed = options.seed ?? DEFAULT_SEED;
        this.randomState = this.seed;
        this.spawnIntervalSeconds = Math.max(
            Number.EPSILON,
            options.spawnIntervalSeconds ?? DEFAULT_SPAWN_INTERVAL_SECONDS,
        );
        this.vehicleTypeId = options.vehicleTypeId;
        const externalNodeIds: ReadonlySet<string> = createExternalNodeIds(
            graph.lanes,
        );
        this.entryLanes = createLaneEndpoints(
            graph.lanes.filter((lane) => externalNodeIds.has(lane.startNodeId)),
        );
        this.exitLanes = createLaneEndpoints(
            graph.lanes.filter((lane) => externalNodeIds.has(lane.endNodeId)),
        );
    }

    /** Advances the spawn scheduler using simulation elapsed time. */
    advance(
        elapsedSeconds: number,
        simulation: VehicleSimulation,
    ): AutomaticTrafficGenerationResult {
        this.accumulatedFixedStepSeconds += Math.max(elapsedSeconds, 0);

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
            return this.spawnVehicle(simulation);
        }

        return createGenerationResult('waiting');
    }

    /** Selects one legal route from the immutable lane graph snapshot. */
    selectRoute(): CalculatedRoute | null {
        let fallbackRoute: CalculatedRoute | null = null;

        for (
            let attempt: number = 0;
            attempt < this.maximumRouteAttempts;
            attempt += 1
        ) {
            const route: CalculatedRoute | null = this.selectRouteAttempt();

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

    /** Returns the current simulation-time interval between spawn attempts. */
    getSpawnIntervalSeconds(): number {
        return this.spawnIntervalSeconds;
    }

    /**
     * Changes the spawn interval while preserving proportional scheduler progress.
     *
     * The seeded route sequence, vehicle IDs, recent routes, and active vehicles
     * remain untouched. A partially elapsed interval is mapped to the same
     * fraction of the new interval, preventing an interval change from creating
     * an additional spawn attempt by itself.
     */
    setSpawnIntervalSeconds(spawnIntervalSeconds: number): void {
        const nextIntervalSeconds: number = Math.max(
            Number.EPSILON,
            spawnIntervalSeconds,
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

    /** Restores the configured seed and clears scheduling and route history. */
    reset(): void {
        this.accumulatedFixedStepSeconds = 0;
        this.elapsedSinceSpawnSeconds = 0;
        this.nextVehicleSequence = 1;
        this.randomState = this.seed;
        this.recentRouteKeys.length = 0;
    }

    private spawnVehicle(
        simulation: VehicleSimulation,
    ): AutomaticTrafficGenerationResult {
        if (simulation.getVehicles().length >= this.maximumActiveVehicleCount) {
            return createGenerationResult('maximum-active-vehicles');
        }

        if (this.entryLanes.length === 0 || this.exitLanes.length === 0) {
            return createGenerationResult('no-valid-entry');
        }

        let selectedRoute: boolean = false;
        // Blocked attempts stay in the history only while this spawn retries,
        // so they do not evict routes of vehicles that actually spawned.
        const spawnedRouteKeys: readonly string[] = [...this.recentRouteKeys];

        for (
            let attempt: number = 0;
            attempt < MAXIMUM_SPAWN_ROUTE_ATTEMPTS;
            attempt += 1
        ) {
            const route: CalculatedRoute | null = this.selectRoute();

            // selectRoute already exhausted its own attempts; retrying only
            // repeats the same failing route searches.
            if (route === null) {
                break;
            }

            selectedRoute = true;
            const vehicleTypeId: VehicleTypeId =
                this.vehicleTypeId ?? this.selectAutomaticVehicleType();
            const routeSnapshot = createVehicleRouteSnapshot(route);
            const vehicle: Vehicle | null = simulation.spawn(
                `automatic-${this.nextVehicleSequence}`,
                routeSnapshot,
                0,
                undefined,
                undefined,
                vehicleTypeId,
            );

            if (vehicle !== null) {
                this.restoreRouteHistory(spawnedRouteKeys, route);
                this.nextVehicleSequence += 1;
                return { attempted: true, reason: 'spawned', vehicle };
            }

            if (this.vehicleTypeId !== undefined) {
                continue;
            }

            const fallbackVehicle: Vehicle | null = simulation.spawn(
                `automatic-${this.nextVehicleSequence}`,
                routeSnapshot,
                0,
                undefined,
                undefined,
                getAlternateVehicleTypeId(vehicleTypeId),
            );

            if (fallbackVehicle !== null) {
                this.restoreRouteHistory(spawnedRouteKeys, route);
                this.nextVehicleSequence += 1;
                return {
                    attempted: true,
                    reason: 'spawned',
                    vehicle: fallbackVehicle,
                };
            }
        }

        this.restoreRouteHistory(spawnedRouteKeys, null);

        return createGenerationResult(
            selectedRoute ? 'spawn-blocked' : 'no-valid-route',
        );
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
        return this.nextRandomUnit() < 0.5 ? 'hatchback' : 'sedan';
    }

    private selectRouteAttempt(): CalculatedRoute | null {
        if (this.entryLanes.length === 0 || this.exitLanes.length === 0) {
            return null;
        }

        const start: RoutingLanePosition = this.selectStartPosition();
        const destination: RoutingLanePosition =
            this.selectDestinationPosition();
        const result = findShortestRoute(this.graph, start, destination);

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

function getAlternateVehicleTypeId(
    vehicleTypeId: VehicleTypeId,
): VehicleTypeId {
    return vehicleTypeId === 'hatchback' ? 'sedan' : 'hatchback';
}

interface LaneEndpoint {
    readonly laneId: LaneId;
    readonly length: number;
}

function createExternalNodeIds(lanes: readonly Lane[]): ReadonlySet<string> {
    const segmentIdsByNodeId: Map<string, Set<string>> = new Map();

    for (const lane of lanes) {
        for (const nodeId of [lane.startNodeId, lane.endNodeId]) {
            const segmentIds: Set<string> =
                segmentIdsByNodeId.get(nodeId) ?? new Set<string>();

            segmentIds.add(lane.segmentId);
            segmentIdsByNodeId.set(nodeId, segmentIds);
        }
    }

    return new Set(
        [...segmentIdsByNodeId.entries()]
            .filter(([, segmentIds]) => segmentIds.size === 1)
            .map(([nodeId]) => nodeId),
    );
}

function createLaneEndpoints(lanes: readonly Lane[]): readonly LaneEndpoint[] {
    return Object.freeze(
        lanes
            .map((lane) => createLaneEndpoint(lane))
            .filter((endpoint): endpoint is LaneEndpoint => endpoint !== null)
            .sort(compareLaneEndpoints),
    );
}

function createLaneEndpoint(lane: Lane): LaneEndpoint | null {
    const distance: number = calculateLaneLength(lane);

    return distance > MINIMUM_LANE_LENGTH
        ? Object.freeze({ laneId: lane.id, length: distance })
        : null;
}

function calculateLaneLength(lane: Lane): number {
    let length: number = 0;

    for (let index: number = 1; index < lane.centerline.length; index += 1) {
        length += Math.hypot(
            lane.centerline[index].x - lane.centerline[index - 1].x,
            lane.centerline[index].z - lane.centerline[index - 1].z,
        );
    }

    return length;
}

function compareLaneEndpoints(
    first: LaneEndpoint,
    second: LaneEndpoint,
): number {
    return first.laneId.localeCompare(second.laneId);
}

function createRouteKey(route: CalculatedRoute): string {
    return route.steps.map((step) => `${step.kind}:${step.id}`).join('|');
}

function createGenerationResult(
    reason: Exclude<AutomaticTrafficGenerationResult['reason'], 'spawned'>,
): AutomaticTrafficGenerationResult {
    return { attempted: reason !== 'waiting', reason, vehicle: null };
}
