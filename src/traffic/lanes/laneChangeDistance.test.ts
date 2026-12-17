import { describe, expect, it } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import { calculateLaneChangeDistance } from '#/traffic/lanes/laneChangeDistance';

describe('speed-dependent lane-change distance', () => {
    it.each([1.2, 2, 3.5])(
        'keeps the physical trajectory near 1.8 seconds at speed %s',
        (speed) => {
            const fixture = createLaneChangeFixture('one-way-four-lane');
            const lanes = fixture.graph.lanes
                .filter(
                    (lane) =>
                        lane.segmentId === fixture.graph.lanes[0].segmentId &&
                        lane.direction === 'forward',
                )
                .sort((first, second) => first.index - second.index);
            const result = calculateLaneChangeDistance({
                availableDistance: 50,
                source: lanes[0]!,
                startDistance: 10,
                speed,
                target: lanes[1]!,
                vehicleLength: 0.82,
                vehicleWidth: 0.33,
            });

            expect(result.success).toBe(true);
            if (!result.success) return;
            expect(result.durationSeconds).toBeGreaterThanOrEqual(1.7);
            expect(result.durationSeconds).toBeLessThanOrEqual(2.3);
            expect(result.durationSeconds).toBeCloseTo(1.8, 1);
        },
    );

    it('increases the geometric minimum for a curved road', () => {
        const straight = createLaneChangeFixture('straight');
        const curved = createLaneChangeFixture('curved');
        const straightResult = calculateLaneChangeDistance({
            ...createRequest(straight),
            speed: 0.8,
        });
        const curvedResult = calculateLaneChangeDistance({
            ...createRequest(curved),
            speed: 0.8,
        });

        expect(straightResult.success).toBe(true);
        expect(curvedResult.success).toBe(true);
        if (!straightResult.success || !curvedResult.success) return;
        expect(curvedResult.longitudinalDistance).toBeGreaterThan(
            straightResult.longitudinalDistance,
        );
    });

    it('accounts for vehicle length and width in the geometric minimum', () => {
        const fixture = createLaneChangeFixture('straight');
        const request = createRequest(fixture);
        const compact = calculateLaneChangeDistance({
            ...request,
            speed: 0.5,
            vehicleLength: 0.4,
            vehicleWidth: 0.2,
        });
        const large = calculateLaneChangeDistance({
            ...request,
            speed: 0.5,
        });

        expect(compact.success).toBe(true);
        expect(large.success).toBe(true);
        if (!compact.success || !large.success) return;
        expect(large.longitudinalDistance).toBeGreaterThan(
            compact.longitudinalDistance,
        );
    });

    it('rejects invalid speeds and insufficient remaining road distance', () => {
        const fixture = createLaneChangeFixture('straight');
        const request = createRequest(fixture);

        expect(calculateLaneChangeDistance({ ...request, speed: 0 })).toEqual({
            success: false,
            reason: 'invalid-request',
        });
        expect(
            calculateLaneChangeDistance({
                ...request,
                availableDistance: 1,
            }),
        ).toEqual({
            success: false,
            reason: 'insufficient-distance',
        });
        const geometryLimited = calculateLaneChangeDistance({
            ...request,
            speed: 0.5,
        });
        expect(geometryLimited.success).toBe(true);
        if (geometryLimited.success) {
            expect(geometryLimited.durationSeconds).toBeGreaterThan(2);
        }
    });
});

function createRequest(fixture: ReturnType<typeof createLaneChangeFixture>) {
    const lanes = fixture.graph.lanes
        .filter(
            (lane) =>
                lane.segmentId === fixture.graph.lanes[0].segmentId &&
                lane.direction === 'forward',
        )
        .sort((first, second) => first.index - second.index);
    return {
        availableDistance: 50,
        source: lanes[0],
        startDistance: 10,
        speed: 1.2,
        target: lanes[1],
        vehicleLength: 0.82,
        vehicleWidth: 0.33,
    };
}
