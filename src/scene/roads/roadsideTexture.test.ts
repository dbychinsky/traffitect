import { describe, expect, it } from 'vitest';
import {
    LinearMipmapLinearFilter,
    RepeatWrapping,
    SRGBColorSpace,
} from 'three';
import {
    createCurbTexture,
    createSidewalkTexture,
    generateCurbPixels,
    generateSidewalkPixels,
    getRoadsideTextures,
    getSidewalkTextureWidth,
    ROAD_CURB_STONES_PER_TILE,
    ROAD_SIDEWALK_SLABS_PER_TILE,
} from '#/scene/roads/roadsideTexture';

const TEST_SIZE: number = 256;
const TEST_SEED: number = 7;

/** Reads the grayscale values of a pixel rectangle as rows of numbers. */
function readLuminance(
    pixels: Uint8Array,
    width: number,
    height: number,
): Float64Array {
    const luminance: Float64Array = new Float64Array(width * height);

    for (let index: number = 0; index < luminance.length; index += 1) {
        luminance[index] = pixels[index * 4];
    }

    return luminance;
}

/** Averages one pixel column over a row range. */
function averageColumn(
    luminance: Float64Array,
    width: number,
    column: number,
    firstRow: number,
    lastRow: number,
): number {
    let total: number = 0;

    for (let row: number = firstRow; row <= lastRow; row += 1) {
        total += luminance[row * width + column];
    }

    return total / (lastRow - firstRow + 1);
}

/** Averages one pixel row over a column range. */
function averageRow(
    luminance: Float64Array,
    width: number,
    row: number,
    firstColumn: number,
    lastColumn: number,
): number {
    let total: number = 0;

    for (let column: number = firstColumn; column <= lastColumn; column += 1) {
        total += luminance[row * width + column];
    }

    return total / (lastColumn - firstColumn + 1);
}

describe('generateSidewalkPixels', () => {
    const width: number = getSidewalkTextureWidth(TEST_SIZE);
    const pixels: Uint8Array = generateSidewalkPixels({
        seed: TEST_SEED,
        size: TEST_SIZE,
    });
    const luminance: Float64Array = readLuminance(pixels, width, TEST_SIZE);
    const slabLength: number = width / ROAD_SIDEWALK_SLABS_PER_TILE;
    const slabFirstRow: number = 0;

    it('is wider than tall because slabs run along the road edge', () => {
        expect(width).toBe(TEST_SIZE * ROAD_SIDEWALK_SLABS_PER_TILE);
        expect(pixels.length).toBe(width * TEST_SIZE * 4);
    });

    it('is deterministic for a seed', () => {
        expect(
            generateSidewalkPixels({ seed: TEST_SEED, size: TEST_SIZE }),
        ).toEqual(pixels);
        expect(
            generateSidewalkPixels({ seed: TEST_SEED + 1, size: TEST_SIZE }),
        ).not.toEqual(pixels);
    });

    it('creates opaque grayscale pixels', () => {
        for (let index: number = 0; index < pixels.length; index += 4) {
            expect(pixels[index + 1]).toBe(pixels[index]);
            expect(pixels[index + 2]).toBe(pixels[index]);
            expect(pixels[index + 3]).toBe(255);
        }
    });

    it('keeps the surface light so material tints control the colour', () => {
        const average: number =
            luminance.reduce((sum, value) => sum + value, 0) / luminance.length;

        expect(average).toBeGreaterThan(215);
        expect(average).toBeLessThan(250);
    });

    it('darkens the joints between slabs across the sidewalk', () => {
        for (
            let slab: number = 0;
            slab < ROAD_SIDEWALK_SLABS_PER_TILE;
            slab += 1
        ) {
            const jointColumn: number = slab * slabLength;

            expect(
                averageColumn(
                    luminance,
                    width,
                    jointColumn,
                    slabFirstRow,
                    TEST_SIZE - 1,
                ),
            ).toBeLessThan(
                averageColumn(
                    luminance,
                    width,
                    jointColumn + slabLength / 2,
                    slabFirstRow,
                    TEST_SIZE - 1,
                ) - 25,
            );
        }
    });

    it('has no joints along the slabs', () => {
        const rowAverages: number[] = [];

        for (let row: number = slabFirstRow; row < TEST_SIZE; row += 1) {
            rowAverages.push(averageRow(luminance, width, row, 0, width - 1));
        }

        expect(
            Math.max(...rowAverages) - Math.min(...rowAverages),
        ).toBeLessThan(12);
    });

    it('tiles seamlessly along the road edge', () => {
        expect(
            Math.abs(
                averageColumn(
                    luminance,
                    width,
                    width - 1,
                    slabFirstRow,
                    TEST_SIZE - 1,
                ) -
                    averageColumn(
                        luminance,
                        width,
                        0,
                        slabFirstRow,
                        TEST_SIZE - 1,
                    ),
            ),
        ).toBeLessThan(40);
    });
});

describe('generateCurbPixels', () => {
    const pixels: Uint8Array = generateCurbPixels({
        seed: TEST_SEED,
        size: TEST_SIZE,
    });
    const luminance: Float64Array = readLuminance(pixels, TEST_SIZE, TEST_SIZE);
    const stoneLength: number = TEST_SIZE / ROAD_CURB_STONES_PER_TILE;

    it('is deterministic for a seed', () => {
        expect(
            generateCurbPixels({ seed: TEST_SEED, size: TEST_SIZE }),
        ).toEqual(pixels);
    });

    it('darkens vertical joints between stones only', () => {
        for (
            let stone: number = 0;
            stone < ROAD_CURB_STONES_PER_TILE;
            stone += 1
        ) {
            const jointColumn: number = stone * stoneLength;

            expect(
                averageColumn(
                    luminance,
                    TEST_SIZE,
                    jointColumn,
                    0,
                    TEST_SIZE - 1,
                ),
            ).toBeLessThan(
                averageColumn(
                    luminance,
                    TEST_SIZE,
                    jointColumn + stoneLength / 2,
                    0,
                    TEST_SIZE - 1,
                ) - 25,
            );
        }

        const rowAverages: number[] = [];

        for (let row: number = 0; row < TEST_SIZE; row += 1) {
            rowAverages.push(
                averageRow(luminance, TEST_SIZE, row, 0, TEST_SIZE - 1),
            );
        }

        expect(
            Math.max(...rowAverages) - Math.min(...rowAverages),
        ).toBeLessThan(12);
    });

    it('tiles seamlessly across both texture edges', () => {
        expect(
            Math.abs(
                averageColumn(
                    luminance,
                    TEST_SIZE,
                    TEST_SIZE - 1,
                    0,
                    TEST_SIZE - 1,
                ) - averageColumn(luminance, TEST_SIZE, 0, 0, TEST_SIZE - 1),
            ),
        ).toBeLessThan(40);
        expect(
            Math.abs(
                averageRow(
                    luminance,
                    TEST_SIZE,
                    TEST_SIZE - 1,
                    0,
                    TEST_SIZE - 1,
                ) - averageRow(luminance, TEST_SIZE, 0, 0, TEST_SIZE - 1),
            ),
        ).toBeLessThan(8);
    });
});

describe('roadside textures', () => {
    it('creates mipmapped sRGB textures that repeat in both directions', () => {
        const sidewalk = createSidewalkTexture();
        const curb = createCurbTexture();

        for (const texture of [sidewalk, curb]) {
            expect(texture.colorSpace).toBe(SRGBColorSpace);
            expect(texture.wrapS).toBe(RepeatWrapping);
            expect(texture.wrapT).toBe(RepeatWrapping);
            expect(texture.minFilter).toBe(LinearMipmapLinearFilter);
            expect(texture.generateMipmaps).toBe(true);
        }

        expect(sidewalk.image.width).toBe(1024);
        expect(sidewalk.image.height).toBe(512);
        expect(curb.image.width).toBe(512);
        expect(curb.image.height).toBe(512);
    });

    it('shares one texture set between roadside meshes', () => {
        expect(getRoadsideTextures()).toBe(getRoadsideTextures());
    });
});
