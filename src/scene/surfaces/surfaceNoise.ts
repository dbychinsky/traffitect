import {
    DataTexture,
    LinearFilter,
    LinearMipmapLinearFilter,
    RepeatWrapping,
    RGBAFormat,
} from 'three';
import {
    createValueNoise,
    hashCoordinates,
    unitFromHash,
    type PeriodicNoise,
} from '#/scene/textures/valueNoise';

const SIZE: number = 256;
const SEED: number = 0x2b_91_d4_07;

/**
 * Generates seamless noise for the surfaces of the scene: soft stains in red,
 * fine grain in green, and a second set of stains in blue. The mean of each is
 * one half, so they never change the colour of a distant surface.
 */
export function generateSurfaceNoise(size: number, seed: number): Uint8Array {
    const clusters = createValueNoise(Math.round(size / 4), seed + 20);
    const channels: readonly PeriodicNoise[] = [
        createStains(seed),
        (u, v) =>
            0.5 * unitFromHash(hashCoordinates(u * size, v * size, seed)) +
            0.5 * clusters(u, v),
        createStains(seed + 7),
    ];
    const pixels = new Uint8Array(size * size * 4).fill(255);
    channels.forEach((getValue, channel) => {
        const values = Float32Array.from({ length: size * size }, (_, index) =>
            getValue((index % size) / size, Math.floor(index / size) / size),
        );
        const mean: number =
            values.reduce((total, value) => total + value, 0) / values.length;
        values.forEach((value, index) => {
            const centered: number = value - mean + 0.5;
            pixels[index * 4 + channel] = Math.round(
                Math.min(Math.max(centered, 0), 1) * 255,
            );
        });
    });

    return pixels;
}

/** Joins stains of three sizes. */
function createStains(seed: number): PeriodicNoise {
    const layers = [
        { noise: createValueNoise(4, seed), weight: 0.5 },
        { noise: createValueNoise(9, seed + 1), weight: 0.3 },
        { noise: createValueNoise(21, seed + 2), weight: 0.2 },
    ];

    return (u, v) =>
        layers.reduce(
            (total, { noise, weight }) => total + noise(u, v) * weight,
            0,
        );
}

/** Creates the noise texture that all surfaces share. */
export function createSurfaceNoiseTexture(): DataTexture {
    const texture = new DataTexture(
        generateSurfaceNoise(SIZE, SEED),
        SIZE,
        SIZE,
        RGBAFormat,
    );
    texture.generateMipmaps = true;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = 2;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.needsUpdate = true;

    return texture;
}
