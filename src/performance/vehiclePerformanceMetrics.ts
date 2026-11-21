/**
 * Limits one development measurement session to a bounded memory footprint.
 */
export const MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES: number = 8192;

/**
 * Contains one complete rendered frame without per-frame object allocation.
 */
export interface VehiclePerformanceSample {
    readonly activeVehicleCount: number;
    readonly completedVehicleCount: number;
    readonly drawCalls: number;
    readonly renderLoopMilliseconds: number;
    readonly generatorMilliseconds: number;
    readonly meshMilliseconds: number;
    readonly postVehicleSystemMilliseconds: number;
    readonly simulationMilliseconds: number;
    readonly triangles: number;
    readonly vehicleSystemMilliseconds: number;
}

/**
 * Contains the samples collected by the dev-only performance harness.
 */
export interface VehiclePerformanceSnapshot {
    readonly enabled: boolean;
    readonly sampleCount: number;
    readonly samples: readonly VehiclePerformanceSample[];
}

/**
 * Defines the browser controls exposed for a development measurement session.
 */
export interface VehiclePerformanceControls {
    readonly reset: () => void;
    readonly snapshot: () => VehiclePerformanceSnapshot;
    readonly start: () => void;
    readonly stop: () => void;
}

declare global {
    interface Window {
        __traffitectPerformance?: VehiclePerformanceControls;
    }
}

/**
 * Stores bounded VehicleSystem timings without updating React or Zustand state.
 */
export class VehiclePerformanceMetrics {
    private readonly activeVehicleCounts: Uint16Array = new Uint16Array(
        MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES,
    );
    private activeVehicleCountForCurrentFrame: number = 0;
    private readonly completedVehicleCounts: Uint32Array = new Uint32Array(
        MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES,
    );
    private completedVehicleCountForCurrentFrame: number = 0;
    private readonly drawCallCounts: Uint32Array = new Uint32Array(
        MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES,
    );
    private enabled: boolean = false;
    private readonly renderLoopMilliseconds: Float64Array = new Float64Array(
        MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES,
    );
    private readonly generatorMilliseconds: Float64Array = new Float64Array(
        MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES,
    );
    private generatorMillisecondsForCurrentFrame: number = 0;
    private readonly meshMilliseconds: Float64Array = new Float64Array(
        MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES,
    );
    private meshMillisecondsForCurrentFrame: number = 0;
    private readonly postVehicleSystemMilliseconds: Float64Array =
        new Float64Array(MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES);
    private nextIndex: number = 0;
    private hasVehicleSystemSample: boolean = false;
    private renderLoopStartMilliseconds: number = 0;
    private sampleCount: number = 0;
    private readonly simulationMilliseconds: Float64Array = new Float64Array(
        MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES,
    );
    private simulationMillisecondsForCurrentFrame: number = 0;
    private readonly triangleCounts: Uint32Array = new Uint32Array(
        MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES,
    );
    private vehicleSystemMilliseconds: number = 0;
    private readonly vehicleSystemMillisecondsBySample: Float64Array =
        new Float64Array(MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES);
    private vehicleSystemEndMilliseconds: number = 0;

    /**
     * Starts a new measurement session and clears earlier samples.
     */
    start(): void {
        this.reset();
        this.enabled = true;
    }

    /**
     * Stops recording while retaining the current session samples.
     */
    stop(): void {
        this.enabled = false;
    }

    /**
     * Clears samples and disables recording.
     */
    reset(): void {
        this.enabled = false;
        this.hasVehicleSystemSample = false;
        this.nextIndex = 0;
        this.renderLoopStartMilliseconds = 0;
        this.sampleCount = 0;
    }

    /**
     * Indicates whether the current browser session is recording.
     */
    isEnabled(): boolean {
        return this.enabled;
    }

    /**
     * Marks the start of a complete React Three Fiber render loop.
     */
    beginRenderLoop(renderLoopStartMilliseconds: number): void {
        if (!this.enabled) {
            return;
        }

        this.hasVehicleSystemSample = false;
        this.renderLoopStartMilliseconds = renderLoopStartMilliseconds;
    }

    /**
     * Records the VehicleSystem part of the current render loop.
     */
    recordVehicleSystem(
        vehicleSystemEndMilliseconds: number,
        vehicleSystemMilliseconds: number,
        simulationMilliseconds: number,
        generatorMilliseconds: number,
        meshMilliseconds: number,
        activeVehicleCount: number,
        completedVehicleCount: number,
    ): void {
        if (!this.enabled) {
            return;
        }

        this.vehicleSystemMilliseconds = vehicleSystemMilliseconds;
        this.vehicleSystemEndMilliseconds = vehicleSystemEndMilliseconds;
        this.simulationMillisecondsForCurrentFrame = simulationMilliseconds;
        this.generatorMillisecondsForCurrentFrame = generatorMilliseconds;
        this.meshMillisecondsForCurrentFrame = meshMilliseconds;
        this.activeVehicleCountForCurrentFrame = activeVehicleCount;
        this.completedVehicleCountForCurrentFrame = completedVehicleCount;
        this.hasVehicleSystemSample = true;
    }

    /**
     * Completes the current render loop with post-render renderer statistics.
     */
    completeRenderLoop(
        renderLoopEndMilliseconds: number,
        drawCalls: number,
        triangles: number,
    ): void {
        if (!this.enabled || !this.hasVehicleSystemSample) {
            return;
        }

        const index: number = this.nextIndex;
        this.renderLoopMilliseconds[index] =
            renderLoopEndMilliseconds - this.renderLoopStartMilliseconds;
        this.vehicleSystemMillisecondsBySample[index] =
            this.vehicleSystemMilliseconds;
        this.simulationMilliseconds[index] =
            this.simulationMillisecondsForCurrentFrame;
        this.generatorMilliseconds[index] =
            this.generatorMillisecondsForCurrentFrame;
        this.meshMilliseconds[index] = this.meshMillisecondsForCurrentFrame;
        this.postVehicleSystemMilliseconds[index] = Math.max(
            0,
            renderLoopEndMilliseconds - this.vehicleSystemEndMilliseconds,
        );
        this.activeVehicleCounts[index] =
            this.activeVehicleCountForCurrentFrame;
        this.completedVehicleCounts[index] =
            this.completedVehicleCountForCurrentFrame;
        this.drawCallCounts[index] = drawCalls;
        this.triangleCounts[index] = triangles;
        this.nextIndex = (index + 1) % MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES;
        this.sampleCount = Math.min(
            this.sampleCount + 1,
            MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES,
        );
        this.hasVehicleSystemSample = false;
    }

    /**
     * Copies the current bounded session into browser-readable sample objects.
     */
    snapshot(): VehiclePerformanceSnapshot {
        const samples: VehiclePerformanceSample[] = [];
        const firstIndex: number =
            this.sampleCount < MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES
                ? 0
                : this.nextIndex;

        for (let offset: number = 0; offset < this.sampleCount; offset += 1) {
            const index: number =
                (firstIndex + offset) % MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES;
            samples.push({
                activeVehicleCount: this.activeVehicleCounts[index],
                completedVehicleCount: this.completedVehicleCounts[index],
                drawCalls: this.drawCallCounts[index],
                renderLoopMilliseconds: this.renderLoopMilliseconds[index],
                generatorMilliseconds: this.generatorMilliseconds[index],
                meshMilliseconds: this.meshMilliseconds[index],
                postVehicleSystemMilliseconds:
                    this.postVehicleSystemMilliseconds[index],
                simulationMilliseconds: this.simulationMilliseconds[index],
                triangles: this.triangleCounts[index],
                vehicleSystemMilliseconds:
                    this.vehicleSystemMillisecondsBySample[index],
            });
        }

        return {
            enabled: this.enabled,
            sampleCount: this.sampleCount,
            samples: Object.freeze(samples),
        };
    }
}

/**
 * Provides the singleton collector used by the VehicleSystem dev harness.
 */
export const vehiclePerformanceMetrics: VehiclePerformanceMetrics =
    new VehiclePerformanceMetrics();
