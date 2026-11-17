const MAXIMUM_SAMPLES: number = 8192;

/** Contains one measured VehicleSystem frame without per-frame object allocation. */
export interface VehiclePerformanceSample {
    readonly activeVehicleCount: number;
    readonly completedVehicleCount: number;
    readonly drawCalls: number;
    readonly frameMilliseconds: number;
    readonly generatorMilliseconds: number;
    readonly meshMilliseconds: number;
    readonly simulationMilliseconds: number;
    readonly triangles: number;
}

/** Contains the samples collected by the dev-only performance harness. */
export interface VehiclePerformanceSnapshot {
    readonly enabled: boolean;
    readonly sampleCount: number;
    readonly samples: readonly VehiclePerformanceSample[];
}

/** Defines the browser controls exposed for a development measurement session. */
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

/** Stores bounded VehicleSystem timings without updating React or Zustand state. */
export class VehiclePerformanceMetrics {
    private readonly activeVehicleCounts: Uint16Array = new Uint16Array(
        MAXIMUM_SAMPLES,
    );
    private readonly completedVehicleCounts: Uint32Array = new Uint32Array(
        MAXIMUM_SAMPLES,
    );
    private readonly drawCallCounts: Uint32Array = new Uint32Array(
        MAXIMUM_SAMPLES,
    );
    private enabled: boolean = false;
    private readonly frameMilliseconds: Float64Array = new Float64Array(
        MAXIMUM_SAMPLES,
    );
    private readonly generatorMilliseconds: Float64Array = new Float64Array(
        MAXIMUM_SAMPLES,
    );
    private readonly meshMilliseconds: Float64Array = new Float64Array(
        MAXIMUM_SAMPLES,
    );
    private nextIndex: number = 0;
    private sampleCount: number = 0;
    private readonly simulationMilliseconds: Float64Array = new Float64Array(
        MAXIMUM_SAMPLES,
    );
    private readonly triangleCounts: Uint32Array = new Uint32Array(
        MAXIMUM_SAMPLES,
    );

    /** Starts a new measurement session and clears earlier samples. */
    start(): void {
        this.reset();
        this.enabled = true;
    }

    /** Stops recording while retaining the current session samples. */
    stop(): void {
        this.enabled = false;
    }

    /** Clears samples and disables recording. */
    reset(): void {
        this.enabled = false;
        this.nextIndex = 0;
        this.sampleCount = 0;
    }

    /** Indicates whether the current browser session is recording. */
    isEnabled(): boolean {
        return this.enabled;
    }

    /** Records one frame using primitive arguments to avoid measurement allocations. */
    record(
        frameMilliseconds: number,
        simulationMilliseconds: number,
        generatorMilliseconds: number,
        meshMilliseconds: number,
        activeVehicleCount: number,
        completedVehicleCount: number,
        drawCalls: number,
        triangles: number,
    ): void {
        if (!this.enabled) {
            return;
        }

        const index: number = this.nextIndex;
        this.frameMilliseconds[index] = frameMilliseconds;
        this.simulationMilliseconds[index] = simulationMilliseconds;
        this.generatorMilliseconds[index] = generatorMilliseconds;
        this.meshMilliseconds[index] = meshMilliseconds;
        this.activeVehicleCounts[index] = activeVehicleCount;
        this.completedVehicleCounts[index] = completedVehicleCount;
        this.drawCallCounts[index] = drawCalls;
        this.triangleCounts[index] = triangles;
        this.nextIndex = (index + 1) % MAXIMUM_SAMPLES;
        this.sampleCount = Math.min(this.sampleCount + 1, MAXIMUM_SAMPLES);
    }

    /** Copies the current bounded session into browser-readable sample objects. */
    snapshot(): VehiclePerformanceSnapshot {
        const samples: VehiclePerformanceSample[] = [];
        const firstIndex: number =
            this.sampleCount < MAXIMUM_SAMPLES ? 0 : this.nextIndex;

        for (let offset: number = 0; offset < this.sampleCount; offset += 1) {
            const index: number = (firstIndex + offset) % MAXIMUM_SAMPLES;
            samples.push({
                activeVehicleCount: this.activeVehicleCounts[index],
                completedVehicleCount: this.completedVehicleCounts[index],
                drawCalls: this.drawCallCounts[index],
                frameMilliseconds: this.frameMilliseconds[index],
                generatorMilliseconds: this.generatorMilliseconds[index],
                meshMilliseconds: this.meshMilliseconds[index],
                simulationMilliseconds: this.simulationMilliseconds[index],
                triangles: this.triangleCounts[index],
            });
        }

        return {
            enabled: this.enabled,
            sampleCount: this.sampleCount,
            samples: Object.freeze(samples),
        };
    }
}

/** Provides the singleton collector used by the VehicleSystem dev harness. */
export const vehiclePerformanceMetrics: VehiclePerformanceMetrics =
    new VehiclePerformanceMetrics();
