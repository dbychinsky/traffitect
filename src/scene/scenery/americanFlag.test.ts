import { describe, expect, it } from 'vitest';
import { buildAtDetail } from '#/scene/models/modelParts';
import {
    createAmericanFlag,
    createFlagCloth,
    createFlagpole,
} from '#/scene/scenery/americanFlag';

describe('American flag', () => {
    it('shows stripes and fifty small stars on each side at full detail', () => {
        const parts = buildAtDetail(0, createAmericanFlag);
        const stars = parts.filter(
            (geometry) => geometry.getAttribute('position').count === 4,
        );
        expect(stars).toHaveLength(100);
        expect(parts).toHaveLength(115);
        parts.forEach((geometry) => geometry.dispose());
    });

    it('simplifies the flag and keeps the pole at distant detail', () => {
        const parts = buildAtDetail(2, () => createFlagpole(0, 0));
        expect(
            parts.every(
                (geometry) => geometry.getAttribute('position').count !== 4,
            ),
        ).toBe(true);
        expect(
            parts.some(
                (geometry) => geometry.getAttribute('position').count > 0,
            ),
        ).toBe(true);
        parts.forEach((geometry) => geometry.dispose());
    });

    it('anchors the cloth at the pole and leaves it free to swing', () => {
        const geometry = buildAtDetail(0, createFlagCloth);
        geometry.computeBoundingBox();
        expect(geometry.boundingBox).not.toBeNull();
        expect(geometry.boundingBox?.max.x).toBeCloseTo(-0.015);
        expect(geometry.boundingBox?.min.x).toBeCloseTo(-0.475);
        geometry.dispose();
    });
});
