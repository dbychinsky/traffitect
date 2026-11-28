import { describe, expect, it } from 'vitest';
import type { RoadPoint } from '#/roads/model';
import { triangulateRoadPolygon } from '#/roads/roadGeometry';
import {
    createLaneUseArrowPolygons,
    getLaneUseArrowDesign,
    type LaneUseArrowId,
} from '#/roads/markings/pavementSymbolGeometry';
import {
    layoutPavementWords,
    PAVEMENT_ALPHABET,
    placePavementWords,
} from '#/roads/markings/pavementWordGeometry';
import {
    clipSegmentToPolygon,
    createIslandCrosshatchPolygons,
    createIslandOutlinePolygons,
} from '#/roads/markings/islandMarkingGeometry';
import {
    measureMarkingDesign,
    type MarkingDesignPolygon,
} from '#/roads/markings/markingShapeGeometry';
import {
    MARKING_SCENE_UNITS_PER_METRE,
    METRES_PER_FOOT,
} from '#/roads/markings/usMarkingReference';
import { PAVEMENT_WORD_TEMPLATES } from '#/roads/markings/pavementMarkingCatalog';

const ARROW_IDS: readonly LaneUseArrowId[] = [
    'through',
    'left',
    'right',
    'through-left',
    'through-right',
    'through-left-right',
    'left-right',
];
const THROUGH_ARROW_LENGTH: number = 9.5 * METRES_PER_FOOT;
const CHARACTER_HEIGHT: number = 8 * METRES_PER_FOOT;

describe('lane-use arrow designs', () => {
    it.each(ARROW_IDS)('builds %s from simple polygons', (id) => {
        for (const polygon of getLaneUseArrowDesign(id).polygons) {
            expect(triangulateRoadPolygon(polygon)).toHaveLength(
                (polygon.length - 2) * 3,
            );
        }
    });

    it('marks only the traced through arrow as exact', () => {
        expect(
            ARROW_IDS.filter(
                (id) => getLaneUseArrowDesign(id).source === 'shs-traced',
            ),
        ).toEqual(['through']);
    });

    it('points a turn head to its side and keeps the through-arrow length', () => {
        const left = getLaneUseArrowDesign('left').polygons;
        const right = getLaneUseArrowDesign('right').polygons;
        const leftTip: RoadPoint = findExtreme(left, (point) => -point.x);
        const rightTip: RoadPoint = findExtreme(right, (point) => point.x);

        expect(measureMarkingDesign(left).length).toBeCloseTo(
            THROUGH_ARROW_LENGTH,
        );
        expect(measureMarkingDesign(right)).toEqual(measureMarkingDesign(left));
        // The tip of a turn arrow is in the upper part, beside the shaft.
        expect(leftTip.z).toBeGreaterThan(0);
        expect(rightTip.x).toBeCloseTo(-leftTip.x);
        expect(rightTip.z).toBeCloseTo(leftTip.z);
    });

    it('branches the turn arm of a combined arrow below the through head', () => {
        const [through, arm] = getLaneUseArrowDesign('through-left').polygons;
        const throughBarb: number = findExtreme(
            [through],
            (point) => -point.x,
        ).z;

        expect(Math.max(...arm.map(({ z }) => z))).toBeLessThan(throughBarb);
        expect(Math.min(...arm.map(({ x }) => x))).toBeLessThan(
            Math.min(...through.map(({ x }) => x)),
        );
    });

    it('places a left arrow so that its tip is on the left of travel', () => {
        const [polygon] = createLaneUseArrowPolygons('left', {
            center: { x: 5, z: 2 },
            direction: { x: 1, z: 0 },
        });
        // Travelling towards +x, the driver's right is +z.
        const tip: RoadPoint = findExtreme([polygon], (point) => -point.z);

        expect(tip.z).toBeLessThan(2);
        expect(
            Math.max(...polygon.map(({ x }) => x)) -
                Math.min(...polygon.map(({ x }) => x)),
        ).toBeCloseTo(THROUGH_ARROW_LENGTH * MARKING_SCENE_UNITS_PER_METRE);
    });
});

describe('pavement word messages', () => {
    it('draws every letter of the alphabet', () => {
        expect(PAVEMENT_ALPHABET).toHaveLength(26);

        for (const letter of PAVEMENT_ALPHABET) {
            const layout = layoutPavementWords([letter]);

            expect(layout).not.toBeNull();
            expect(layout?.length).toBeCloseTo(CHARACTER_HEIGHT);
        }
    });

    it('lays out every catalog template', () => {
        for (const template of Object.values(PAVEMENT_WORD_TEMPLATES)) {
            expect(
                layoutPavementWords(template.wordsInTravelOrder, {
                    characterHeight: template.selectedHeightMetres,
                }),
            ).not.toBeNull();
        }
    });

    it('elongates characters along the travel direction', () => {
        const layout = layoutPavementWords(['O']);

        expect(layout).not.toBeNull();
        expect((layout?.length ?? 0) / (layout?.width ?? 1)).toBeGreaterThan(3);
    });

    it('puts the first word nearest to the driver with a four-height gap', () => {
        const first = layoutPavementWords(['STOP']);
        const message = layoutPavementWords(['STOP', 'AHEAD']);

        if (first === null || message === null) {
            throw new Error('Expected a layout.');
        }

        const firstLine = message.polygons.slice(0, first.polygons.length);
        const secondLine = message.polygons.slice(first.polygons.length);

        expect(message.length).toBeCloseTo(6 * CHARACTER_HEIGHT);
        expect(Math.max(...firstLine.flat().map(({ z }) => z))).toBeLessThan(
            Math.min(...secondLine.flat().map(({ z }) => z)),
        );
    });

    it('draws letters upright for the approaching driver, not mirrored', () => {
        const layout = layoutPavementWords(['L']);

        if (layout === null) {
            throw new Error('Expected a layout.');
        }

        const points: readonly RoadPoint[] = layout.polygons.flat();
        const upper = points.filter(({ z }) => z > 0);

        // The stem of an L is on the driver's left and its foot is nearest.
        expect(Math.max(...upper.map(({ x }) => x))).toBeLessThan(0);
        expect(Math.max(...points.map(({ x }) => x))).toBeCloseTo(
            layout.width / 2,
        );
    });

    it('compresses a wide word to the maximum width without changing its height', () => {
        const layout = layoutPavementWords(['SCHOOL'], { maximumWidth: 3 });

        expect(layout?.width).toBeLessThanOrEqual(3);
        expect(layout?.length).toBeCloseTo(CHARACTER_HEIGHT);
    });

    it('rejects unsupported characters and empty words', () => {
        expect(layoutPavementWords(['STOP!'])).toBeNull();
        expect(layoutPavementWords(['stop'])).toBeNull();
        expect(layoutPavementWords([''])).toBeNull();
        expect(layoutPavementWords([])).toBeNull();
    });

    it('places a message in scene units along the travel direction', () => {
        const layout = layoutPavementWords(['SLOW']);

        if (layout === null) {
            throw new Error('Expected a layout.');
        }

        const polygons = placePavementWords(layout, {
            center: { x: 0, z: 0 },
            direction: { x: 0, z: 1 },
        });
        const zs: readonly number[] = polygons.flat().map(({ z }) => z);

        expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(
            layout.length * MARKING_SCENE_UNITS_PER_METRE,
        );
    });
});

describe('island crosshatch markings', () => {
    // A 1 x 4 island along +z.
    const island: readonly RoadPoint[] = [
        { x: -0.5, z: -2 },
        { x: 0.5, z: -2 },
        { x: 0.5, z: 2 },
        { x: -0.5, z: 2 },
    ];

    it('points chevrons towards approaching traffic and keeps them inside', () => {
        const forward: RoadPoint = { x: 0, z: 1 };
        const quads = createIslandCrosshatchPolygons(island, {
            pattern: 'chevron',
            spacing: 0.5,
            trafficDirection: forward,
        });
        const arms = quads.map(getQuadAxis);

        expect(quads.length).toBeGreaterThan(8);
        expect(arms.filter(({ direction }) => direction.x > 0).length).toBe(
            arms.filter(({ direction }) => direction.x < 0).length,
        );

        for (const { center, direction } of arms) {
            expect(Math.abs(center.x)).toBeLessThanOrEqual(0.5);
            expect(Math.abs(center.z)).toBeLessThanOrEqual(2);
            // 45 degrees to the longitudinal lines.
            expect(Math.abs(direction.z)).toBeCloseTo(Math.SQRT1_2);
        }
    });

    it('draws parallel diagonals that slant to the selected side', () => {
        const quads = createIslandCrosshatchPolygons(island, {
            angleDegrees: 30,
            pattern: 'diagonal',
            slant: 'left',
            spacing: 0.5,
            trafficDirection: { x: 0, z: 1 },
        });

        expect(quads.length).toBeGreaterThan(4);

        for (const { direction } of quads.map(getQuadAxis)) {
            const along: RoadPoint =
                direction.z < 0
                    ? { x: -direction.x, z: -direction.z }
                    : direction;

            expect(along.z).toBeCloseTo(Math.cos(Math.PI / 6));
            // Travelling towards +z, the driver's left is +x.
            expect(along.x).toBeCloseTo(Math.sin(Math.PI / 6));
        }
    });

    it('splits a line that crosses a concave island twice', () => {
        const uShape: readonly RoadPoint[] = [
            { x: 0, z: 0 },
            { x: 3, z: 0 },
            { x: 3, z: 3 },
            { x: 2, z: 3 },
            { x: 2, z: 1 },
            { x: 1, z: 1 },
            { x: 1, z: 3 },
            { x: 0, z: 3 },
        ];

        expect(
            clipSegmentToPolygon({ x: -1, z: 2 }, { x: 4, z: 2 }, uShape),
        ).toEqual([
            [
                { x: 0, z: 2 },
                { x: 1, z: 2 },
            ],
            [
                { x: 2, z: 2 },
                { x: 3, z: 2 },
            ],
        ]);
    });

    it('outlines the island with one channelizing stroke per edge', () => {
        expect(createIslandOutlinePolygons(island)).toHaveLength(4);
    });
});

function findExtreme(
    polygons: readonly MarkingDesignPolygon[],
    score: (point: RoadPoint) => number,
): RoadPoint {
    return polygons
        .flat()
        .reduce((best, point) => (score(point) > score(best) ? point : best));
}

/**
 * Returns the centre and the unit long axis of a painted line rectangle.
 */
function getQuadAxis(quad: readonly RoadPoint[]): {
    readonly center: RoadPoint;
    readonly direction: RoadPoint;
} {
    const [first, second] = quad;
    const length: number = Math.hypot(second.x - first.x, second.z - first.z);

    return {
        center: {
            x: quad.reduce((sum, { x }) => sum + x, 0) / quad.length,
            z: quad.reduce((sum, { z }) => sum + z, 0) / quad.length,
        },
        direction: {
            x: (second.x - first.x) / length,
            z: (second.z - first.z) / length,
        },
    };
}
