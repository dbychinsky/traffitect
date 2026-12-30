import { describe, expect, it } from 'vitest';
import {
    advanceLateralPosition,
    applyLateralPosition,
    type LateralPosition,
} from '#/traffic/emergency/lateralPosition';

const STEERING = { maximumSlope: 0.3, slopeRate: 1 };

describe('lateralPosition', () => {
    it('moves aside smoothly and returns to the lane centre', () => {
        let lateral: LateralPosition | null = null;
        const drive = (target: number): void => {
            for (let step: number = 0; step < 400; step += 1) {
                const before: number = lateral?.offset ?? 0;
                lateral = advanceLateralPosition(
                    lateral ?? undefined,
                    target,
                    0.02,
                    STEERING,
                );
                expect(Math.abs((lateral?.offset ?? 0) - before)).toBeLessThan(
                    0.0065,
                );
            }
        };

        drive(-0.4);
        expect(lateral).toEqual({ offset: -0.4, slope: 0 });
        drive(0);
        expect(lateral).toBeNull();
    });

    it('does not move a standing vehicle sideways', () => {
        expect(
            advanceLateralPosition(undefined, 0.2, 0, STEERING)?.offset,
        ).toBe(0);
    });

    it('puts a positive offset on the right side', () => {
        const { position } = applyLateralPosition(
            { headingRadians: 0, position: { x: 1, z: 2 } },
            { offset: 0.5, slope: 0 },
        );

        expect(position).toEqual({ x: 1, z: 2.5 });
    });
});
