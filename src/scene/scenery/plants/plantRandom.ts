import { getNoise } from '#/scenery/landNoise';

/** Returns a source of repeatable numbers from zero to one. */
export function createPlantRandom(name: string): () => number {
    let state: number = Math.floor(getNoise(name) * 2 ** 32);

    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let value: number = Math.imul(state ^ (state >>> 15), state | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);

        return ((value ^ (value >>> 14)) >>> 0) / 2 ** 32;
    };
}
