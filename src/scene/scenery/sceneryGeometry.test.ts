import { Vector3, type Box3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { SCENERY_KINDS, type SceneryKind } from '#/scenery/scenery';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import {
    getSceneryModel,
    getSceneryScale,
} from '#/scene/scenery/sceneryGeometry';

const TOLERANCE: number = 0.001;
/** At most three pixels at the distance where a simpler model takes over. */
const MAXIMUM_SIZE_CHANGE: number = 0.3;
/** Coarse shapes may stand out slightly, because they are only drawn. */
const SIMPLIFIED_TOLERANCE: number = 0.08;
const KINDS = Object.keys(SCENERY_KINDS) as SceneryKind[];
const LEVELS: readonly DetailLevel[] = [0, 1, 2];

describe('scenery models', () => {
    it.each(KINDS)(
        'keeps every %s inside its stored footprint and above the ground',
        (kind) => {
            const { footprint, variantCount } = SCENERY_KINDS[kind];

            for (let variant: number = 0; variant < variantCount; variant++) {
                const model = getSceneryModel(kind, variant);
                const scale: number = getSceneryScale(kind, variant);
                expect(getSceneryModel(kind, variant)).toBe(model);

                for (const level of LEVELS) {
                    const { max, min } = getBounds(model.levels[level]);
                    const tolerance: number =
                        level === 0 ? TOLERANCE : SIMPLIFIED_TOLERANCE;

                    expect(model.levels[level].hasAttribute('color')).toBe(
                        true,
                    );
                    expect(
                        Math.max(-min.x, max.x) * 2 * scale,
                    ).toBeLessThanOrEqual(footprint.width + tolerance);
                    expect(
                        Math.max(-min.z, max.z) * 2 * scale,
                    ).toBeLessThanOrEqual(footprint.depth + tolerance);
                    expect(max.y).toBeGreaterThan(0);
                }
            }
        },
    );

    it.each(KINDS)('simplifies every %s without a new silhouette', (kind) => {
        const { variantCount } = SCENERY_KINDS[kind];

        for (let variant: number = 0; variant < variantCount; variant++) {
            const { levels } = getSceneryModel(kind, variant);
            const [full, reduced, minimal] = LEVELS.map(
                (level) => (levels[level].index?.count ?? 0) / 3,
            );
            const size = getBounds(levels[0]).getSize(new Vector3());

            expect(reduced).toBeLessThan(full * 0.6);
            expect(minimal).toBeLessThanOrEqual(reduced);
            for (const level of [1, 2] as const) {
                const change = getBounds(levels[level])
                    .getSize(new Vector3())
                    .sub(size);
                expect(
                    Math.max(...change.toArray().map(Math.abs)),
                ).toBeLessThan(MAXIMUM_SIZE_CHANGE);
            }
        }
    });
});

function getBounds(geometry: BufferGeometry): Box3 {
    geometry.computeBoundingBox();
    if (geometry.boundingBox === null) throw new Error('Expected bounds.');

    return geometry.boundingBox;
}
