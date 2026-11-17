import { describe, expect, it } from 'vitest';
import { VehiclePerformanceMetrics } from './vehiclePerformanceMetrics';

describe('VehiclePerformanceMetrics', () => {
    it('records bounded samples only while a session is active', () => {
        const metrics = new VehiclePerformanceMetrics();

        metrics.record(1, 2, 3, 4, 5, 6, 7, 8);
        expect(metrics.snapshot()).toMatchObject({
            enabled: false,
            sampleCount: 0,
        });

        metrics.start();
        metrics.record(1, 2, 3, 4, 5, 6, 7, 8);
        metrics.stop();
        metrics.record(9, 10, 11, 12, 13, 14, 15, 16);

        expect(metrics.snapshot()).toEqual({
            enabled: false,
            sampleCount: 1,
            samples: [
                {
                    activeVehicleCount: 5,
                    completedVehicleCount: 6,
                    drawCalls: 7,
                    frameMilliseconds: 1,
                    generatorMilliseconds: 3,
                    meshMilliseconds: 4,
                    simulationMilliseconds: 2,
                    triangles: 8,
                },
            ],
        });
    });

    it('clears a session without affecting the collector API', () => {
        const metrics = new VehiclePerformanceMetrics();

        metrics.start();
        metrics.record(1, 2, 3, 4, 5, 6, 7, 8);
        metrics.reset();

        expect(metrics.snapshot()).toEqual({
            enabled: false,
            sampleCount: 0,
            samples: [],
        });
    });
});
