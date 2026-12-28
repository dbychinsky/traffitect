import { describe, expect, it } from 'vitest';
import { SCENERY_KINDS, type SceneryKind } from '#/scenery/scenery';
import { getSceneryGeometry } from '#/scene/scenery/sceneryGeometry';

const TOLERANCE: number = 0.001;

describe('scenery models', () => {
    it.each(Object.keys(SCENERY_KINDS) as SceneryKind[])(
        'keeps every %s inside its stored footprint and above the ground',
        (kind) => {
            const { footprint, variantCount } = SCENERY_KINDS[kind];

            for (let variant: number = 0; variant < variantCount; variant++) {
                const geometry = getSceneryGeometry(kind, variant);
                geometry.computeBoundingBox();
                const box = geometry.boundingBox!;

                expect(getSceneryGeometry(kind, variant)).toBe(geometry);
                expect(geometry.hasAttribute('color')).toBe(true);
                expect(Math.max(-box.min.x, box.max.x) * 2).toBeLessThanOrEqual(
                    footprint.width + TOLERANCE,
                );
                expect(Math.max(-box.min.z, box.max.z) * 2).toBeLessThanOrEqual(
                    footprint.depth + TOLERANCE,
                );
                expect(box.max.y).toBeGreaterThan(0);
            }
        },
    );
});
