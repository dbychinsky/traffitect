import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import type { CalculatedRoute } from '#/traffic/routing/model';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { DEFAULT_FIXED_STEP_SECONDS } from '#/traffic/vehicles/fixedStep';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import type { VehicleSignalState } from '#/traffic/vehicles/signals/vehicleSignals';
import {
    VehicleSimulation,
    type VehicleSimulationOptions,
} from '#/traffic/vehicles/vehicleSimulation';

/**
 * Describes whether a traffic session spawns and moves vehicles.
 */
export type RoutePlanTrafficStatus = 'idle' | 'paused' | 'running';

/**
 * Configures deterministic traffic from an ordered route plan.
 */
export interface RoutePlanTrafficSessionOptions {
    readonly fixedStepSeconds?: number;
    readonly maximumActiveVehicleCount?: number;
    readonly seed?: number;
    readonly simulationOptions?: VehicleSimulationOptions;
    readonly spawnIntervalSeconds?: number;
}

const DEFAULT_MAXIMUM_ACTIVE_VEHICLE_COUNT: number = 12;
const DEFAULT_SPAWN_INTERVAL_SECONDS: number = 1.5;

/**
 * Runs repeatable traffic on a lane graph from an ordered route plan.
 *
 * The session owns one `VehicleSimulation` and one
 * `AutomaticTrafficGenerator`, so vehicles use the same routing, fixed-step
 * movement, junction admission and diagnostics as every other traffic source.
 * It has no rendering or UI dependencies.
 */
export class RoutePlanTrafficSession {
    private generator: AutomaticTrafficGenerator;
    private simulation: VehicleSimulation;
    private status: RoutePlanTrafficStatus = 'idle';

    constructor(
        private readonly graph: LaneGraph,
        private readonly routePlan: readonly CalculatedRoute[],
        private readonly options: RoutePlanTrafficSessionOptions = {},
    ) {
        this.simulation = this.createSimulation();
        this.generator = this.createGenerator();
    }

    /**
     * Starts spawning and moving vehicles. It has no effect after a start.
     */
    start(): void {
        if (this.status === 'idle') {
            this.status = 'running';
        }
    }

    /**
     * Freezes vehicles and spawning without changing any vehicle state.
     */
    pause(): void {
        if (this.status === 'running') {
            this.simulation.pause();
            this.status = 'paused';
        }
    }

    /**
     * Continues a paused session from the exact paused state.
     */
    resume(): void {
        if (this.status === 'paused') {
            this.simulation.resume();
            this.status = 'running';
        }
    }

    /**
     * Removes every vehicle and restores the seeded route order.
     * Traffic starts again only after `start`.
     */
    reset(): void {
        this.simulation = this.createSimulation();
        this.generator = this.createGenerator();
        this.status = 'idle';
    }

    /**
     * Advances vehicles and then the spawn scheduler by elapsed seconds.
     */
    advance(elapsedSeconds: number): void {
        if (this.status !== 'running') {
            return;
        }

        this.simulation.advance(elapsedSeconds);
        this.generator.advance(elapsedSeconds, this.simulation);
    }

    getStatus(): RoutePlanTrafficStatus {
        return this.status;
    }

    getActiveVehicleCount(): number {
        return this.simulation.getVehicles().length;
    }

    getCompletedVehicleCount(): number {
        return this.simulation.getCompletedVehicleCount();
    }

    getVehicles(): readonly Vehicle[] {
        return this.simulation.getVehicles();
    }

    getInterpolatedVehicles(): readonly Vehicle[] {
        return this.simulation.getInterpolatedVehicles();
    }

    getVehicleSignals(): ReadonlyMap<string, VehicleSignalState> {
        return this.simulation.getVehicleSignals();
    }

    getSimulation(): VehicleSimulation {
        return this.simulation;
    }

    private createSimulation(): VehicleSimulation {
        return new VehicleSimulation(this.graph, null, {
            fixedStepSeconds: this.getFixedStepSeconds(),
            ...this.options.simulationOptions,
        });
    }

    private createGenerator(): AutomaticTrafficGenerator {
        return new AutomaticTrafficGenerator(this.graph, {
            fixedStepSeconds: this.getFixedStepSeconds(),
            maximumActiveVehicleCount:
                this.options.maximumActiveVehicleCount ??
                DEFAULT_MAXIMUM_ACTIVE_VEHICLE_COUNT,
            routePlan: this.routePlan,
            seed: this.options.seed,
            spawnIntervalSeconds:
                this.options.spawnIntervalSeconds ??
                DEFAULT_SPAWN_INTERVAL_SECONDS,
        });
    }

    private getFixedStepSeconds(): number {
        return this.options.fixedStepSeconds ?? DEFAULT_FIXED_STEP_SECONDS;
    }
}
