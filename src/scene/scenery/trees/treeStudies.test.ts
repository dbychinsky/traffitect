import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import {
    createLeafSurfaceTexture,
    createSprayTexture,
    LEAF_ALPHA_TEST,
} from '#/scene/scenery/trees/leafTexture';
import {
    getTreeStudyModel,
    TREE_STUDIES,
    TREE_STUDY_TONES,
} from '#/scene/scenery/trees/treeStudies';

describe('tree studies', () => {
    it.each(TREE_STUDIES)('simplifies the %s tree at a distance', (study) => {
        const { foliage, wood } = getTreeStudyModel(study, 0);
        const [full, reduced, minimal] = ([0, 1, 2] as const).map(
            (level) =>
                getTriangleCount(foliage.levels[level]) +
                getTriangleCount(wood.levels[level]),
        );

        expect(full).toBeLessThan(1_800);
        expect(reduced).toBeLessThan(full * 0.4);
        expect(minimal).toBeLessThan(300);
    });

    it.each(TREE_STUDIES)('builds valid geometry for the %s tree', (study) => {
        for (let tone: number = 0; tone < TREE_STUDY_TONES; tone += 1) {
            const model = getTreeStudyModel(study, tone);
            expect(getTreeStudyModel(study, tone)).toBe(model);
            for (const geometry of [
                ...Object.values(model.foliage.levels),
                ...Object.values(model.wood.levels),
            ] as BufferGeometry[]) {
                for (const { array } of Object.values(geometry.attributes)) {
                    expect(Array.from(array).every(Number.isFinite)).toBe(true);
                }
            }
        }
    });
});

describe('leaf textures', () => {
    it('keeps the density of a crown in the distance', () => {
        const levels = createSprayTexture().mipmaps.map(getCoverage);
        const full: number = levels[0];

        expect(full).toBeGreaterThan(0.2);
        expect(full).toBeLessThan(0.8);
        // The last levels have too few pixels for an exact share.
        for (const share of levels.slice(1, 6)) {
            expect(Math.abs(share - full)).toBeLessThan(0.06);
        }
    });

    it('covers a closed surface completely', () => {
        expect(getCoverage(createLeafSurfaceTexture().mipmaps[0])).toBe(1);
    });
});

function getTriangleCount(geometry: BufferGeometry): number {
    return (geometry.index?.count ?? 0) / 3;
}

function getCoverage(mipmap: unknown): number {
    if (
        typeof mipmap !== 'object' ||
        mipmap === null ||
        !('data' in mipmap) ||
        !(mipmap.data instanceof Uint8Array)
    ) {
        throw new Error('Expected pixels.');
    }
    const alphas = mipmap.data.filter((_, index) => index % 4 === 3);

    return (
        alphas.filter((alpha) => alpha >= LEAF_ALPHA_TEST * 255).length /
        alphas.length
    );
}
