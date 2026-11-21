import { describe, expect, it } from 'vitest';
import {
    MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES,
    VehiclePerformanceMetrics,
    type VehiclePerformanceSnapshot,
} from '#/performance/vehiclePerformanceMetrics';

describe('VehiclePerformanceMetrics', () => {
    it('records bounded samples only while a session is active', () => {
        const metrics = new VehiclePerformanceMetrics();

        recordFrame(metrics, 1, 2, 3, 4, 5, 6, 7, 8);
        expect(metrics.snapshot()).toMatchObject({
            enabled: false,
            sampleCount: 0,
        });

        metrics.start();
        recordFrame(metrics, 1, 2, 3, 4, 5, 6, 7, 8);
        metrics.stop();
        recordFrame(metrics, 9, 10, 11, 12, 13, 14, 15, 16);

        expect(metrics.snapshot()).toEqual({
            enabled: false,
            sampleCount: 1,
            samples: [
                {
                    activeVehicleCount: 5,
                    completedVehicleCount: 6,
                    drawCalls: 7,
                    generatorMilliseconds: 3,
                    meshMilliseconds: 4,
                    postVehicleSystemMilliseconds: 7,
                    renderLoopMilliseconds: 8,
                    simulationMilliseconds: 2,
                    triangles: 8,
                    vehicleSystemMilliseconds: 1,
                },
            ],
        });
    });

    it('clears a session without affecting the collector API', () => {
        const metrics = new VehiclePerformanceMetrics();

        metrics.start();
        recordFrame(metrics, 1, 2, 3, 4, 5, 6, 7, 8);
        metrics.reset();

        expect(metrics.snapshot()).toEqual({
            enabled: false,
            sampleCount: 0,
            samples: [],
        });
    });

    it('retains the newest samples after reaching the bounded capacity', () => {
        const metrics = new VehiclePerformanceMetrics();

        metrics.start();

        for (
            let sample: number = 0;
            sample <= MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES;
            sample += 1
        ) {
            recordFrame(metrics, sample, 0, 0, 0, sample, 0, 0, 0);
        }

        const snapshot: VehiclePerformanceSnapshot = metrics.snapshot();

        expect(snapshot.sampleCount).toBe(MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES);
        expect(snapshot.samples[0]?.vehicleSystemMilliseconds).toBe(1);
        expect(snapshot.samples.at(-1)?.vehicleSystemMilliseconds).toBe(
            MAXIMUM_VEHICLE_PERFORMANCE_SAMPLES,
        );
    });
});

function recordFrame(
    metrics: VehiclePerformanceMetrics,
    vehicleSystemMilliseconds: number,
    simulationMilliseconds: number,
    generatorMilliseconds: number,
    meshMilliseconds: number,
    activeVehicleCount: number,
    completedVehicleCount: number,
    drawCalls: number,
    triangles: number,
): void {
    metrics.beginRenderLoop(0);
    metrics.recordVehicleSystem(
        vehicleSystemMilliseconds,
        vehicleSystemMilliseconds,
        simulationMilliseconds,
        generatorMilliseconds,
        meshMilliseconds,
        activeVehicleCount,
        completedVehicleCount,
    );
    metrics.completeRenderLoop(8, drawCalls, triangles);
}
