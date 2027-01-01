import { Vector3, type Box3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import { getSceneryModel } from '#/scene/scenery/sceneryGeometry';
import {
    createBush,
    createHedge,
    createPottedPlant,
    createTree,
} from '#/scene/scenery/plants/plantGeometry';
import { PLANT_KINDS, type PlantKind } from '#/scene/scenery/plants/plantLook';
import { SCENERY_KINDS } from '#/scenery/scenery';

const LEVELS: readonly DetailLevel[] = [0, 1, 2];
/** Trees stand in large numbers, so the budget of one is small. */
const MAXIMUM_TRIANGLES: Readonly<Record<DetailLevel, number>> = {
    0: 1_150,
    1: 470,
    2: 70,
};
const MODELS: readonly (readonly [PlantKind, number])[] = PLANT_KINDS.flatMap(
    (kind) =>
        Array.from(
            { length: SCENERY_KINDS[kind].variantCount },
            (_, variant) => [kind, variant] as const,
        ),
);

describe('plant models', () => {
    it.each(MODELS)('keeps %s %i light at every level', (kind, variant) => {
        const { levels, shadow } = getSceneryModel(kind, variant);
        for (const level of LEVELS) {
            expect(getTriangleCount(levels[level])).toBeLessThan(
                MAXIMUM_TRIANGLES[level],
            );
        }
        if (shadow === null) throw new Error('Expected a shadow.');
        // Shadows are closed shapes without the cards of leaves.
        expect(getTriangleCount(shadow.near)).toBeLessThan(330);
        expect(getTriangleCount(shadow.far)).toBeLessThanOrEqual(22);
    });

    it.each(MODELS)('gives %s %i finite unit normals', (kind, variant) => {
        for (const level of LEVELS) {
            const geometry = getSceneryModel(kind, variant).levels[level];
            const normals = geometry.getAttribute('normal');
            for (let index: number = 0; index < normals.count; index += 1) {
                expect(
                    new Vector3().fromBufferAttribute(normals, index).length(),
                ).toBeCloseTo(1, 3);
            }
        }
    });

    it('gives every variant of a tree its own outline', () => {
        for (const kind of PLANT_KINDS.filter((item) =>
            item.endsWith('-tree'),
        )) {
            const sizes = [0, 1, 2].map((variant) =>
                getBounds(getSceneryModel(kind, variant).levels[0])
                    .getSize(new Vector3())
                    .toArray()
                    .map((value) => value.toFixed(2))
                    .join(),
            );
            expect(new Set(sizes).size).toBe(3);
        }
    });

    it('cuts a hedge at the edges of its area', () => {
        for (const area of [
            { back: 1.1, front: 0.9, left: -2, right: 1 },
            { back: 2, front: -1, left: 3, right: 3.2 },
        ]) {
            for (const part of createHedge(area)) {
                const { max, min } = getBounds(part);
                expect(min.x).toBeGreaterThan(area.left - 0.001);
                expect(max.x).toBeLessThan(area.right + 0.001);
                expect(min.z).toBeGreaterThan(area.front - 0.001);
                expect(max.z).toBeLessThan(area.back + 0.001);
            }
        }
    });

    it('keeps leaves above the ground and near their place', () => {
        for (const part of [
            ...createBush(1, 2, 2),
            ...createPottedPlant([1, 0.2, 2], [0.2, 0.2, 0.2]),
            ...createTree(1, 2, 0),
        ]) {
            const { max, min } = getBounds(part);
            expect(min.y).toBeGreaterThanOrEqual(0);
            expect(Math.max(max.x - 1, 1 - min.x)).toBeLessThan(0.21);
            expect(Math.max(max.z - 2, 2 - min.z)).toBeLessThan(0.21);
        }
    });
});

function getTriangleCount(geometry: BufferGeometry): number {
    return (geometry.index?.count ?? 0) / 3;
}

function getBounds(geometry: BufferGeometry): Box3 {
    geometry.computeBoundingBox();
    if (geometry.boundingBox === null) throw new Error('Expected bounds.');

    return geometry.boundingBox;
}
