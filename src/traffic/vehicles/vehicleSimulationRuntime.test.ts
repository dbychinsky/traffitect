import { describe, expect, it } from 'vitest';
import { createVehiclePathMetrics } from '#/traffic/vehicles/vehiclePath';
import { resolveLaneChangeAdvance } from '#/traffic/vehicles/vehicleSimulationRuntime';

describe('resolveLaneChangeAdvance', () => {
    const metrics = createVehiclePathMetrics([
        { x: 0, z: 0 },
        { x: 4, z: 0 },
    ])!;

    it('stays on the trajectory before its end', () => {
        expect(resolveLaneChangeAdvance({ metrics, progress: 1 }, 2)).toEqual({
            completes: false,
            trajectoryDistance: 2,
            continuationDistance: 0,
        });
    });

    it('hands off to the target path at the exact trajectory end', () => {
        expect(resolveLaneChangeAdvance({ metrics, progress: 1 }, 3)).toEqual({
            completes: true,
            trajectoryDistance: 3,
            continuationDistance: 0,
        });
    });

    it('treats a rounding-sized shortfall as reaching the end', () => {
        const advance = resolveLaneChangeAdvance(
            { metrics, progress: 1 },
            3 - 1e-9,
        );
        expect(advance.completes).toBe(true);
        expect(advance.continuationDistance).toBe(0);
    });

    it('keeps a shortfall larger than the tolerance on the trajectory', () => {
        expect(
            resolveLaneChangeAdvance({ metrics, progress: 1 }, 3 - 1e-3)
                .completes,
        ).toBe(false);
    });

    it('carries unused distance onto the target path', () => {
        expect(resolveLaneChangeAdvance({ metrics, progress: 3 }, 2)).toEqual({
            completes: true,
            trajectoryDistance: 1,
            continuationDistance: 1,
        });
    });
});
