import { describe, expect, it, vi } from 'vitest';
import {
    createLaneChangeFixture,
    FIXTURE_VEHICLE_ID,
    requestFixtureLaneChange,
} from '#/scene/dev/laneChangeFixture';
import * as admission from '#/traffic/vehicles/laneChangeAdmission';

describe('lane change admission integration', () => {
    it('rechecks admission after signaling and cancels an unsafe maneuver', () => {
        const evaluate = admission.evaluateLaneChangeAdmission;
        let isGapUnsafe: boolean = false;
        const spy = vi
            .spyOn(admission, 'evaluateLaneChangeAdmission')
            .mockImplementation((request) =>
                isGapUnsafe
                    ? { success: false, reason: 'unsafe-target-follower' }
                    : evaluate(request),
            );
        try {
            const fixture = createLaneChangeFixture('straight');
            expect(requestFixtureLaneChange(fixture, 'left').success).toBe(
                true,
            );
            expect(
                fixture.simulation.getLaneChange(FIXTURE_VEHICLE_ID)?.phase,
            ).toBe('signaling');
            isGapUnsafe = true;
            fixture.simulation.advance(0.5);
            expect(spy).toHaveBeenCalledTimes(2);
            expect(
                fixture.simulation.getLaneChange(FIXTURE_VEHICLE_ID),
            ).toBeNull();
            expect(
                fixture.simulation.getVehicleSignals().get(FIXTURE_VEHICLE_ID)
                    ?.turnSignal,
            ).toBeNull();
            expect(
                fixture.simulation.getLaneChangeRejection(FIXTURE_VEHICLE_ID),
            ).toBe('unsafe-target-follower');
            isGapUnsafe = false;
            expect(requestFixtureLaneChange(fixture, 'left').success).toBe(
                true,
            );
            expect(
                fixture.simulation.getLaneChangeRejection(FIXTURE_VEHICLE_ID),
            ).toBeNull();
            fixture.simulation.reset(FIXTURE_VEHICLE_ID);
            expect(
                fixture.simulation.getLaneChangeRejection(FIXTURE_VEHICLE_ID),
            ).toBeNull();
        } finally {
            spy.mockRestore();
        }
    });

    it('returns an admission rejection from an explicit request', () => {
        const spy = vi
            .spyOn(admission, 'evaluateLaneChangeAdmission')
            .mockReturnValue({
                success: false,
                reason: 'unsafe-target-leader',
            });
        try {
            const fixture = createLaneChangeFixture('straight');
            expect(requestFixtureLaneChange(fixture, 'left')).toEqual({
                success: false,
                reason: 'unsafe-target-leader',
            });
            expect(
                fixture.simulation.getLaneChange(FIXTURE_VEHICLE_ID),
            ).toBeNull();
        } finally {
            spy.mockRestore();
        }
    });
});
