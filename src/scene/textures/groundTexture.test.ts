import { describe, expect, it } from 'vitest';
import { generateGroundPixels } from '#/scene/textures/groundTexture';

const SIZE: number = 64;

describe('generateGroundPixels', () => {
    it('is deterministic, opaque, and light enough to keep the ground colour', () => {
        const pixels: Uint8Array = generateGroundPixels(SIZE, 1);

        expect(generateGroundPixels(SIZE, 1)).toEqual(pixels);
        for (let index: number = 0; index < pixels.length; index += 4) {
            expect(pixels[index]).toBeGreaterThan(215);
            expect(pixels[index + 3]).toBe(255);
        }
    });
});
