import { describe, expect, it } from 'vitest';
import {
    getSceneryFlagMount,
    getSceneryFlagpole,
} from '#/scene/scenery/sceneryFlag';
import { createFlagCloth } from '#/scene/scenery/americanFlag';
import {
    createFlagClothMotion,
    updateFlagCloth,
} from '#/scene/scenery/flagClothMotion';

describe('flag movement', () => {
    it('keeps the attached edge fixed while the free edge droops and moves', () => {
        const source = createFlagCloth();
        const cloth = createFlagClothMotion(source);
        const positions = cloth.geometry.getAttribute('position');
        let attached = -1;
        let free = -1;
        for (let index = 0; index < positions.count; index += 1) {
            const x: number = cloth.restPositions[index * 3];
            if (Math.abs(x + 0.015) < 0.0001) attached = index;
            if (Math.abs(x + 0.475) < 0.0001) free = index;
        }
        expect(attached).toBeGreaterThanOrEqual(0);
        expect(free).toBeGreaterThanOrEqual(0);
        expect(positions.getY(attached)).toBeCloseTo(
            cloth.restPositions[attached * 3 + 1],
        );
        expect(positions.getY(free)).toBeLessThan(
            cloth.restPositions[free * 3 + 1] - 0.08,
        );
        updateFlagCloth(cloth, 1);
        const firstY: number = positions.getY(free);
        const firstZ: number = positions.getZ(free);
        expect(positions.getZ(attached)).toBeCloseTo(
            cloth.restPositions[attached * 3 + 2],
        );
        updateFlagCloth(cloth, 2);
        expect(positions.getY(free)).not.toBeCloseTo(firstY, 3);
        expect(positions.getZ(free)).not.toBeCloseTo(firstZ, 3);
        updateFlagCloth(cloth, null);
        expect(positions.getZ(free)).toBeCloseTo(
            cloth.restPositions[free * 3 + 2],
        );
        cloth.geometry.dispose();
        source.dispose();
    });

    it('places flags at the stations and the medical center bracket', () => {
        expect(getSceneryFlagpole('police-station')).toEqual([0.55, 0, -3.5]);
        expect(getSceneryFlagpole('fire-station-complex')).not.toBeNull();
        expect(getSceneryFlagpole('medical-center')).toEqual([
            0.45, 1.05, 1.12,
        ]);
        expect(getSceneryFlagpole('pharmacy')).toBeNull();
        expect(getSceneryFlagMount('medical-center')).toBe('hanging');
        expect(getSceneryFlagMount('police-station')).toBe('pole');
        expect(getSceneryFlagMount('fire-station-complex')).toBe('pole');
    });
});
