import {
    DataTexture,
    LinearFilter,
    LinearMipmapLinearFilter,
    RepeatWrapping,
    RGBAFormat,
    SRGBColorSpace,
} from 'three';
import {
    createValueNoise,
    type PeriodicNoise,
} from '#/scene/textures/valueNoise';

/** World-space size in scene units covered by one ground texture tile. */
export const GROUND_TEXTURE_TILE_SIZE: number = 40;

const GROUND_TEXTURE_SIZE: number = 512;
const GROUND_TEXTURE_SEED: number = 0x7a11_0c3d;

/** Brightness of the meadow in the darkest and lightest patches. */
const MINIMUM_TONE: number = 0.87;
const MAXIMUM_TONE: number = 1;
/** Share of blue that dry patches lose, which makes them warmer. */
const DRY_PATCH_WARMTH: number = 0.05;

/**
 * Generates seamless RGBA pixels with soft light and dry meadow patches.
 *
 * The pixels multiply the ground colour, so they stay close to white.
 */
export function generateGroundPixels(size: number, seed: number): Uint8Array {
    const pixels: Uint8Array = new Uint8Array(size * size * 4);
    const broad: PeriodicNoise = createValueNoise(5, seed);
    const medium: PeriodicNoise = createValueNoise(17, seed ^ 0x1);
    const fine: PeriodicNoise = createValueNoise(71, seed ^ 0x2);
    const dry: PeriodicNoise = createValueNoise(7, seed ^ 0x3);

    for (let y: number = 0; y < size; y += 1) {
        for (let x: number = 0; x < size; x += 1) {
            const u: number = x / size;
            const v: number = y / size;
            const mix: number =
                broad(u, v) * 0.45 + medium(u, v) * 0.33 + fine(u, v) * 0.22;
            const tone: number =
                MINIMUM_TONE + (MAXIMUM_TONE - MINIMUM_TONE) * mix;
            const warmth: number = dry(u, v) ** 2 * DRY_PATCH_WARMTH;
            const offset: number = (y * size + x) * 4;

            pixels[offset] = Math.round(tone * 255);
            pixels[offset + 1] = Math.round(tone * (1 - warmth * 0.2) * 255);
            pixels[offset + 2] = Math.round(tone * (1 - warmth) * 255);
            pixels[offset + 3] = 255;
        }
    }

    return pixels;
}

/** Creates the repeating meadow texture of the ground. */
export function createGroundTexture(): DataTexture {
    const texture: DataTexture = new DataTexture(
        generateGroundPixels(GROUND_TEXTURE_SIZE, GROUND_TEXTURE_SEED),
        GROUND_TEXTURE_SIZE,
        GROUND_TEXTURE_SIZE,
        RGBAFormat,
    );

    texture.colorSpace = SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = 4;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.needsUpdate = true;

    return texture;
}
