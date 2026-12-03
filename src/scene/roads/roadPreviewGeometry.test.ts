import { describe, expect, it } from 'vitest';
import { getRoadProfileDescriptor, type RoadPoint } from '#/roads/model';
import { ASYMMETRIC_ROAD_PROFILES } from '#/roads/asymmetricNetwork.fixture';
import {
    createPreviewRoadStripGeometry,
    createProfileRoadStripGeometry,
    createRoadStripGeometry,
    ROAD_ELEVATION,
} from '#/scene/roads/roadRenderGeometry';

const STRAIGHT_PATH: readonly RoadPoint[] = [
    { x: 0, z: 0 },
    { x: 10, z: 0 },
];

function getZRange(positions: ArrayLike<number>): readonly [number, number] {
    const values: number[] = [];

    for (let index = 2; index < positions.length; index += 3) {
        values.push(positions[index]);
    }

    return [Math.min(...values), Math.max(...values)];
}

describe('road preview strip geometry', () => {
    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'places the pavement of %s between its signed boundary offsets',
        (profile) => {
            const descriptor = getRoadProfileDescriptor(profile);
            const geometry = createPreviewRoadStripGeometry(
                STRAIGHT_PATH,
                profile,
                ROAD_ELEVATION,
            );

            expect(geometry).not.toBeNull();

            const [minimum, maximum] = getZRange(
                geometry!.getAttribute('position').array,
            );

            // The right-hand side of a road that runs along +x is +z.
            expect(maximum).toBeCloseTo(descriptor.rightBoundaryOffset, 6);
            expect(minimum).toBeCloseTo(descriptor.leftBoundaryOffset, 6);
            expect(maximum + minimum).not.toBeCloseTo(0, 3);
        },
    );

    it('puts the extra lane of the reversed orientation on the opposite side', () => {
        const normal = getZRange(
            createPreviewRoadStripGeometry(
                STRAIGHT_PATH,
                'asymmetric-1-forward-2-backward',
                ROAD_ELEVATION,
            )!.getAttribute('position').array,
        );
        const reversed = getZRange(
            createPreviewRoadStripGeometry(
                STRAIGHT_PATH,
                'asymmetric-2-forward-1-backward',
                ROAD_ELEVATION,
            )!.getAttribute('position').array,
        );

        expect(normal[1] + normal[0]).toBeCloseTo(
            -(reversed[1] + reversed[0]),
            6,
        );
        expect(normal[1] + normal[0]).not.toBeCloseTo(0, 3);
    });

    it('matches the strip of the committed section', () => {
        for (const profile of ASYMMETRIC_ROAD_PROFILES) {
            const preview = createPreviewRoadStripGeometry(
                STRAIGHT_PATH,
                profile,
                ROAD_ELEVATION,
            )!;
            const committed = createProfileRoadStripGeometry(
                STRAIGHT_PATH,
                profile,
                ROAD_ELEVATION,
            );

            expect(Array.from(preview.getAttribute('position').array)).toEqual(
                Array.from(committed.getAttribute('position').array),
            );
        }
    });

    it('keeps the symmetric strip of balanced profiles unchanged', () => {
        for (const profile of [
            'two-lane',
            'four-lane',
            'one-way-two-lane',
        ] as const) {
            const preview = createPreviewRoadStripGeometry(
                STRAIGHT_PATH,
                profile,
                ROAD_ELEVATION,
            )!;
            const legacy = createRoadStripGeometry(
                STRAIGHT_PATH,
                getRoadProfileDescriptor(profile).pavedWidth,
                ROAD_ELEVATION,
            );

            expect(Array.from(preview.getAttribute('position').array)).toEqual(
                Array.from(legacy.getAttribute('position').array),
            );
        }
    });

    it('returns no strip for an asymmetric hairpin instead of throwing', () => {
        const hairpin: readonly RoadPoint[] = [
            { x: 0, z: 0 },
            { x: 10, z: 0.1 },
            { x: 0.2, z: 0.2 },
        ];

        expect(
            createPreviewRoadStripGeometry(
                hairpin,
                'asymmetric-2-forward-3-backward',
                ROAD_ELEVATION,
            ),
        ).toBeNull();
    });
});
