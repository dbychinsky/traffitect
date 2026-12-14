import { describe, expect, it } from 'vitest';
import {
    TRAFFIC_SIGN_DIMENSIONS,
    getLaneUseSignClearanceRadius,
    getPedestrianSignClearanceRadius,
    getStopYieldSignClearanceRadius,
} from '#/roads/trafficSignDimensions';

describe('traffic sign visual dimensions', () => {
    it('uses the shared 0.3 scale for all rendered sign assemblies', () => {
        expect(TRAFFIC_SIGN_DIMENSIONS.scale).toBe(0.3);
    });

    it('includes sign face bounds and clearance in assembly spacing', () => {
        expect(getStopYieldSignClearanceRadius()).toBeCloseTo(0.141);
        expect(getPedestrianSignClearanceRadius()).toBeCloseTo(0.15);
        expect(TRAFFIC_SIGN_DIMENSIONS.laneUseR37FaceHeight).toBe(1.15);
        expect(getLaneUseSignClearanceRadius('r3-8', 3)).toBeCloseTo(
            Math.hypot(0.195, 0.111) + 0.06,
        );
    });
});
