import { describe, expect, it } from 'vitest';
import { getRoadProfileDescriptor, type RoadProfile } from '#/roads/model';
import { createCurvedRoadPath } from '#/roads/roadCurveGeometry';
import { calculatePathOffsetPoint } from '#/roads/roadGeometryPrimitives';
import { createDirectionStripGeometry } from '#/scene/roads/roadRenderGeometry';

const CURVED_PATH = createCurvedRoadPath([
    { x: -10, z: 0 },
    { x: 0, z: 8 },
    { x: 10, z: 0 },
]);

describe('createDirectionStripGeometry', () => {
    it.each<RoadProfile>([
        'two-lane',
        'four-lane',
        'asymmetric-1-forward-2-backward',
        'asymmetric-3-forward-2-backward',
    ])('splits a curved %s road at its direction divider', (profile) => {
        const descriptor = getRoadProfileDescriptor(profile);

        expectStrip(
            profile,
            'forward',
            descriptor.rightBoundaryOffset,
            descriptor.centerOffset,
        );
        expectStrip(
            profile,
            'backward',
            descriptor.centerOffset,
            descriptor.leftBoundaryOffset,
        );
    });

    it.each<RoadProfile>(['one-way-one-lane', 'one-way-four-lane'])(
        'covers the full pavement of a %s road',
        (profile) => {
            const { pavedWidth } = getRoadProfileDescriptor(profile);

            expectStrip(profile, 'forward', pavedWidth / 2, -pavedWidth / 2);
        },
    );
});

function expectStrip(
    profile: RoadProfile,
    direction: 'backward' | 'forward',
    right: number,
    left: number,
): void {
    const geometry = createDirectionStripGeometry(
        CURVED_PATH,
        profile,
        direction,
        0.05,
    );
    const positions = geometry.getAttribute('position');
    expect(positions.count).toBe(CURVED_PATH.length * 2);
    CURVED_PATH.forEach((_, index) => {
        [right, left].forEach((offset, side) => {
            const expected = calculatePathOffsetPoint(
                CURVED_PATH,
                index,
                offset,
            );
            const vertex: number = index * 2 + side;
            expect(positions.getX(vertex)).toBeCloseTo(expected.x);
            expect(positions.getY(vertex)).toBeCloseTo(0.05);
            expect(positions.getZ(vertex)).toBeCloseTo(expected.z);
        });
    });
    geometry.dispose();
}
