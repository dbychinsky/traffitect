import {
    DataTexture,
    LinearFilter,
    LinearMipmapLinearFilter,
    RepeatWrapping,
    RGBAFormat,
    SRGBColorSpace,
} from 'three';

/**
 * Length of one sidewalk paving slab along the road edge in scene units.
 * Slabs are long and narrow: they span the whole sidewalk width, so joints run
 * only across the sidewalk.
 */
export const ROAD_SIDEWALK_SLAB_LENGTH: number = 0.8;

/** Number of slabs along the road edge in the sidewalk texture. */
export const ROAD_SIDEWALK_SLABS_PER_TILE: number = 2;

/** Distance along the road edge covered by one sidewalk texture tile. */
export const ROAD_SIDEWALK_TEXTURE_TILE_LENGTH: number =
    ROAD_SIDEWALK_SLAB_LENGTH * ROAD_SIDEWALK_SLABS_PER_TILE;

/** Distance from the road edge covered by one sidewalk texture tile. */
export const ROAD_SIDEWALK_TEXTURE_TILE_WIDTH: number =
    ROAD_SIDEWALK_SLAB_LENGTH;

/** Length of one curb stone along the road edge in scene units. */
export const ROAD_CURB_STONE_LENGTH: number = 0.1;

/** Number of curb stones along the curb texture. */
export const ROAD_CURB_STONES_PER_TILE: number = 8;

/** World-space size covered by one curb texture tile in both directions. */
export const ROAD_CURB_TEXTURE_TILE_SIZE: number =
    ROAD_CURB_STONE_LENGTH * ROAD_CURB_STONES_PER_TILE;

const ROADSIDE_TEXTURE_HEIGHT: number = 512;
const ROADSIDE_TEXTURE_ANISOTROPY: number = 8;
const SIDEWALK_TEXTURE_SEED: number = 0x51de_a1c5;
const CURB_TEXTURE_SEED: number = 0xc0_b5_70_ae;

const JOINT_HALF_WIDTH_PIXELS: number = 2.5;
const JOINT_DARKENING: number = 0.5;
const JOINT_BEVEL_PIXELS: number = 2;
const JOINT_BEVEL_LIGHTENING: number = 0.03;
const MOTTLE_PERIOD: number = 8;
const MOTTLE_AMPLITUDE: number = 0.03;
const SPECK_PROBABILITY: number = 0.004;
const SPECK_DROP: number = 0.14;

/** Tone and grain parameters of one jointed concrete surface. */
interface ConcreteStyle {
    /** Mean brightness in [0, 1] before variation. */
    readonly baseBrightness: number;
    /** Maximum brightness offset of a whole slab or stone. */
    readonly blockVariation: number;
    /** Maximum brightness offset of single-pixel grain. */
    readonly fineGrain: number;
    /** Maximum brightness offset of 3-pixel grain clusters. */
    readonly coarseGrain: number;
}

const SLAB_STYLE: ConcreteStyle = {
    baseBrightness: 0.95,
    blockVariation: 0.03,
    fineGrain: 0.035,
    coarseGrain: 0.025,
};

const STONE_STYLE: ConcreteStyle = {
    baseBrightness: 0.92,
    blockVariation: 0.05,
    fineGrain: 0.04,
    coarseGrain: 0.035,
};

/** Generation parameters for roadside texture pixels. */
export interface RoadsidePixelOptions {
    /** Texture height in pixels. The width follows from the texture layout. */
    readonly size: number;
    /** Deterministic generator seed. */
    readonly seed: number;
}

/**
 * Returns the pixel width of the sidewalk texture for a given height.
 * The texture covers more distance along the edge than across it.
 */
export function getSidewalkTextureWidth(height: number): number {
    return Math.round(
        (height * ROAD_SIDEWALK_TEXTURE_TILE_LENGTH) /
            ROAD_SIDEWALK_TEXTURE_TILE_WIDTH,
    );
}

/**
 * Generates seamless grayscale RGBA pixels for sidewalk paving.
 *
 * Rows run away from the road edge and columns run along it. Slabs are long
 * and span the whole texture height, so joints only cross the sidewalk.
 */
export function generateSidewalkPixels({
    size,
    seed,
}: RoadsidePixelOptions): Uint8Array {
    const width: number = getSidewalkTextureWidth(size);
    const slabLength: number = width / ROAD_SIDEWALK_SLABS_PER_TILE;

    return generatePixels(width, size, seed, (x: number) => ({
        blockColumn: Math.floor(x / slabLength),
        blockRow: 0,
        edgeDistance: distanceToBlockEdge(x % slabLength, slabLength),
        style: SLAB_STYLE,
    }));
}

/**
 * Generates seamless grayscale RGBA pixels for a row of curb stones.
 *
 * The texture covers `ROAD_CURB_STONES_PER_TILE` stones along the horizontal
 * axis. Joints run vertically, so they cross the curb face and the curb top.
 */
export function generateCurbPixels({
    size,
    seed,
}: RoadsidePixelOptions): Uint8Array {
    const stoneLength: number = size / ROAD_CURB_STONES_PER_TILE;

    return generatePixels(size, size, seed, (x: number) => ({
        blockColumn: Math.floor(x / stoneLength),
        blockRow: 0,
        edgeDistance: distanceToBlockEdge(x % stoneLength, stoneLength),
        style: STONE_STYLE,
    }));
}

/** Creates the sidewalk paving texture. */
export function createSidewalkTexture(): DataTexture {
    return createRoadsideTexture(
        generateSidewalkPixels({
            size: ROADSIDE_TEXTURE_HEIGHT,
            seed: SIDEWALK_TEXTURE_SEED,
        }),
        getSidewalkTextureWidth(ROADSIDE_TEXTURE_HEIGHT),
        ROADSIDE_TEXTURE_HEIGHT,
    );
}

/** Creates the curb stone texture. */
export function createCurbTexture(): DataTexture {
    return createRoadsideTexture(
        generateCurbPixels({
            size: ROADSIDE_TEXTURE_HEIGHT,
            seed: CURB_TEXTURE_SEED,
        }),
        ROADSIDE_TEXTURE_HEIGHT,
        ROADSIDE_TEXTURE_HEIGHT,
    );
}

function createRoadsideTexture(
    pixels: Uint8Array,
    width: number,
    height: number,
): DataTexture {
    const texture = new DataTexture(pixels, width, height, RGBAFormat);

    texture.colorSpace = SRGBColorSpace;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = ROADSIDE_TEXTURE_ANISOTROPY;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.needsUpdate = true;

    return texture;
}

/** Describes how one pixel relates to the blocks and joints around it. */
interface PixelBlock {
    /** Column index of the block that contains the pixel. */
    readonly blockColumn: number;
    /** Row index of the block that contains the pixel. */
    readonly blockRow: number;
    /** Distance in pixels to the nearest vertical joint. */
    readonly edgeDistance: number;
    /** Tone and grain parameters of the block. */
    readonly style: ConcreteStyle;
}

function generatePixels(
    width: number,
    height: number,
    seed: number,
    describePixel: (x: number, y: number) => PixelBlock,
): Uint8Array {
    const pixels: Uint8Array = new Uint8Array(width * height * 4);
    const mottle: PeriodicNoise = createValueNoise(MOTTLE_PERIOD, seed ^ 0x1);

    for (let y: number = 0; y < height; y += 1) {
        for (let x: number = 0; x < width; x += 1) {
            const block: PixelBlock = describePixel(x, y);
            const blockTone: number =
                (unitFromHash(
                    hashCoordinates(
                        block.blockColumn,
                        block.blockRow,
                        seed ^ 0x2,
                    ),
                ) -
                    0.5) *
                2 *
                block.style.blockVariation;
            const fineGrain: number =
                (unitFromHash(hashCoordinates(x, y, seed ^ 0x3)) - 0.5) *
                2 *
                block.style.fineGrain;
            const coarseGrain: number =
                (unitFromHash(
                    hashCoordinates(
                        Math.floor(x / 3),
                        Math.floor(y / 3),
                        seed ^ 0x4,
                    ),
                ) -
                    0.5) *
                2 *
                block.style.coarseGrain;
            const mottleTone: number =
                (mottle(x / width, y / height) - 0.5) * 2 * MOTTLE_AMPLITUDE;
            const speck: number =
                unitFromHash(hashCoordinates(x, y, seed ^ 0x5)) <
                SPECK_PROBABILITY
                    ? -SPECK_DROP
                    : 0;
            const tone: number =
                block.style.baseBrightness +
                blockTone +
                fineGrain +
                coarseGrain +
                mottleTone +
                speck +
                calculateBevel(block.edgeDistance);
            const multiplier: number = calculateLineMultiplier(
                block.edgeDistance,
                JOINT_HALF_WIDTH_PIXELS,
                JOINT_DARKENING,
            );
            const value: number = Math.round(clamp01(tone * multiplier) * 255);
            const offset: number = (y * width + x) * 4;

            pixels[offset] = value;
            pixels[offset + 1] = value;
            pixels[offset + 2] = value;
            pixels[offset + 3] = 255;
        }
    }

    return pixels;
}

/** Returns the distance in pixels from a pixel centre to the block border. */
function distanceToBlockEdge(
    positionInBlock: number,
    blockLength: number,
): number {
    return Math.min(positionInBlock + 0.5, blockLength - positionInBlock - 0.5);
}

function calculateLineMultiplier(
    distance: number,
    halfWidth: number,
    darkening: number,
): number {
    if (distance >= halfWidth) {
        return 1;
    }

    const depth: number = 1 - distance / halfWidth;

    return 1 - darkening * depth * depth * (3 - 2 * depth);
}

/** Adds a faint highlight on the block rim beside the joint. */
function calculateBevel(edgeDistance: number): number {
    const bevelDistance: number = edgeDistance - JOINT_HALF_WIDTH_PIXELS;

    if (bevelDistance < 0 || bevelDistance >= JOINT_BEVEL_PIXELS) {
        return 0;
    }

    return JOINT_BEVEL_LIGHTENING * (1 - bevelDistance / JOINT_BEVEL_PIXELS);
}

/** Evaluates periodic noise in [0, 1] at tile coordinates in [0, 1). */
type PeriodicNoise = (u: number, v: number) => number;

function createValueNoise(period: number, seed: number): PeriodicNoise {
    const lattice: Float32Array = new Float32Array(period * period);

    for (let index: number = 0; index < lattice.length; index += 1) {
        lattice[index] = unitFromHash(
            hashCoordinates(index % period, Math.floor(index / period), seed),
        );
    }

    return (u: number, v: number): number => {
        const scaledU: number = u * period;
        const scaledV: number = v * period;
        const cellU: number = Math.floor(scaledU);
        const cellV: number = Math.floor(scaledV);
        const blendU: number = smootherstep(scaledU - cellU);
        const blendV: number = smootherstep(scaledV - cellV);
        const u0: number = wrapIndex(cellU, period);
        const u1: number = wrapIndex(cellU + 1, period);
        const row0: number = wrapIndex(cellV, period) * period;
        const row1: number = wrapIndex(cellV + 1, period) * period;
        const top: number =
            lattice[row0 + u0] +
            (lattice[row0 + u1] - lattice[row0 + u0]) * blendU;
        const bottom: number =
            lattice[row1 + u0] +
            (lattice[row1 + u1] - lattice[row1 + u0]) * blendU;

        return top + (bottom - top) * blendV;
    };
}

function hashCoordinates(x: number, y: number, seed: number): number {
    let hash: number =
        Math.imul(x, 374_761_393) +
        Math.imul(y, 668_265_263) +
        Math.imul(seed, 2_246_822_519);
    hash = Math.imul(hash ^ (hash >>> 13), 1_274_126_177);

    return (hash ^ (hash >>> 16)) >>> 0;
}

function unitFromHash(hash: number): number {
    return (hash & 0xff_ffff) / 0x100_0000;
}

function wrapIndex(index: number, period: number): number {
    return ((index % period) + period) % period;
}

function smootherstep(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10);
}

function clamp01(value: number): number {
    return Math.min(1, Math.max(0, value));
}

/** Shared roadside textures. */
export interface RoadsideTextures {
    readonly curb: DataTexture;
    readonly sidewalk: DataTexture;
}

let sharedRoadsideTextures: RoadsideTextures | null = null;

/**
 * Returns the roadside textures shared by every roadside mesh.
 * The textures are generated on first use.
 */
export function getRoadsideTextures(): RoadsideTextures {
    sharedRoadsideTextures ??= {
        curb: createCurbTexture(),
        sidewalk: createSidewalkTexture(),
    };

    return sharedRoadsideTextures;
}
