import { describe, expect, it } from 'vitest';
import {
    getPlantLook,
    getPlantSeasons,
    getPlantTone,
    PLANT_KINDS,
} from '#/scene/scenery/plants/plantLook';

const IDS: readonly string[] = Array.from(
    { length: 200 },
    (_, index) => `plant:${index}`,
);

describe('plant look', () => {
    it('depends only on the id of a plant', () => {
        expect(getPlantLook('a', 'round-tree')).toEqual(
            getPlantLook('a', 'round-tree'),
        );
        expect(getPlantLook('a', 'round-tree')).not.toEqual(
            getPlantLook('b', 'round-tree'),
        );
    });

    it('never makes a plant wider than its footprint', () => {
        for (const kind of PLANT_KINDS) {
            for (const { scale } of IDS.map((id) => getPlantLook(id, kind))) {
                expect(scale.x).toBeLessThanOrEqual(1);
                expect(scale.x).toBe(scale.z);
                expect(scale.y).toBeGreaterThan(0.85);
                expect(scale.y).toBeLessThan(1.15);
            }
        }
    });

    it('keeps all pieces of a hedge equal', () => {
        const looks = IDS.map((id) => getPlantLook(id, 'hedge'));

        expect(
            looks.every(({ scale }) => scale.toArray().join() === '1,1,1'),
        ).toBe(true);
        expect(new Set(looks.map(({ tone }) => tone.getHex())).size).toBe(1);
    });

    it('turns deciduous plants to muted autumn colours', () => {
        for (const kind of PLANT_KINDS) {
            const isEvergreen: boolean = ['hedge', 'pine-tree'].includes(kind);
            expect(getPlantSeasons(kind)).toEqual(
                isEvergreen ? ['summer'] : ['summer', 'autumn'],
            );
            if (isEvergreen) continue;

            for (const index of [0, 1, 2]) {
                const { g, r } = getPlantTone(kind, 'autumn', index);
                const { s } = getPlantTone(kind, 'autumn', index).getHSL({
                    h: 0,
                    l: 0,
                    s: 0,
                });
                const summer = getPlantTone(kind, 'summer', index);
                expect(r / g).toBeGreaterThan(summer.r / summer.g);
                expect(s).toBeLessThan(0.65);
            }
        }
    });
});
