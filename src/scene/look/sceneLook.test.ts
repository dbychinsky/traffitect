import { describe, expect, it } from 'vitest';
import { sceneLook } from '#/scene/look/sceneLook';

describe('scene look', () => {
    it('keeps the sun clearly stronger than the sky', () => {
        const { sky, sun } = sceneLook;

        expect(sun.intensity / sky.intensity).toBeGreaterThan(1.8);
    });
});
