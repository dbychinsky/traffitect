import { describe, expect, it } from 'vitest';
import {
    createLaneChangeFixture,
    requestFixtureLaneChange,
} from '#/scene/dev/laneChangeFixture';

describe('lane-change marking fixtures', () => {
    it('accepts a dashed divider and rejects a solid divider', () => {
        const dashed = createLaneChangeFixture('straight', 'marking-dashed');
        expect(
            requestFixtureLaneChange(dashed, 'left', 'A', true).success,
        ).toBe(true);
        const solid = createLaneChangeFixture('straight', 'marking-solid');
        expect(requestFixtureLaneChange(solid, 'left', 'A', true)).toEqual({
            success: false,
            reason: 'prohibited-marking',
        });
    });

    it('revalidates the rebuilt trajectory after signaling', () => {
        const fixture = createLaneChangeFixture(
            'straight',
            'marking-revalidate',
        );
        expect(
            requestFixtureLaneChange(fixture, 'left', 'A', true).success,
        ).toBe(true);
        fixture.simulation.resume();
        for (
            let step = 0;
            step < 60 && fixture.simulation.getLaneChange('A') !== null;
            step += 1
        ) {
            fixture.simulation.advance(1 / 60);
        }
        expect(fixture.simulation.getLaneChange('A')).toBeNull();
        expect(fixture.simulation.getLaneChangeRejection('A')).toBe(
            'prohibited-marking',
        );
        expect(fixture.simulation.getLaneChangeReservations()).toEqual([]);
    });
});
