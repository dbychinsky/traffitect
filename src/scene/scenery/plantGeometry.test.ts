import { Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { buildAtDetail } from '#/scene/models/modelParts';
import {
    createBirchTree,
    createBush,
    createHedge,
    createMapleTree,
    createPineTree,
    createRoundTree,
    createShrub,
    createTree,
} from '#/scene/scenery/plantGeometry';

const PLANTS = [
    ['birch', () => createBirchTree(0)],
    ['maple', () => createMapleTree(0)],
    ['pine', () => createPineTree(0)],
    ['round tree', () => createRoundTree(0)],
    ['shrub', () => createShrub(0)],
] as const;
/** Trees stand in large numbers, so one costs no more than the former balls. */
const MAXIMUM_TRIANGLE_COUNT: number = 1_100;

describe('plant models', () => {
    it.each(PLANTS)('builds the same leaves of a %s every time', (_, build) => {
        const [first, second] = [build(), build()].map((geometry) =>
            Array.from(geometry.getAttribute('position').array),
        );

        expect(first).toEqual(second);
        expect(first.every(Number.isFinite)).toBe(true);
    });

    it.each(PLANTS)('keeps a %s light enough for a street', (_, build) => {
        expect(getTriangleCount(build())).toBeLessThan(MAXIMUM_TRIANGLE_COUNT);
        // Hundreds of them are visible on the whole map.
        expect(getTriangleCount(buildAtDetail(2, build))).toBeLessThan(150);
    });

    it.each(PLANTS)('gives the leaves of a %s unit normals', (_, build) => {
        const normals = build().getAttribute('normal');
        for (let index: number = 0; index < normals.count; index += 1) {
            expect(
                new Vector3().fromBufferAttribute(normals, index).length(),
            ).toBeCloseTo(1, 3);
        }
    });

    it('cuts a hedge at the edges of its area', () => {
        for (const area of [
            { back: 1.1, front: 0.9, left: -2, right: 1 },
            { back: 2, front: -1, left: 3, right: 3.2 },
        ]) {
            for (const part of createHedge(area)) {
                part.computeBoundingBox();
                const { boundingBox } = part;
                if (boundingBox === null) throw new Error('Expected bounds.');
                expect(boundingBox.min.x).toBeGreaterThan(area.left - 0.001);
                expect(boundingBox.max.x).toBeLessThan(area.right + 0.001);
                expect(boundingBox.min.z).toBeGreaterThan(area.front - 0.001);
                expect(boundingBox.max.z).toBeLessThan(area.back + 0.001);
            }
        }
    });

    it('keeps low leaves above the ground', () => {
        for (const part of [...createBush(1, 2, 2), ...createTree(1, 2, 0)]) {
            part.computeBoundingBox();
            expect(part.boundingBox?.min.y).toBeGreaterThan(0);
        }
    });
});

function getTriangleCount(geometry: BufferGeometry): number {
    return (geometry.index?.count ?? 0) / 3;
}
