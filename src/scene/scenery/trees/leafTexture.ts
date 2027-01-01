import {
    DataTexture,
    LinearFilter,
    LinearMipmapLinearFilter,
    RepeatWrapping,
    RGBAFormat,
    SRGBColorSpace,
    type CompressedTextureMipmap,
} from 'three';
import { createLeafRandom } from '#/scene/scenery/leafGeometry';

/** Number of different sprays along one side of the texture. */
export const SPRAY_COLUMNS: number = 2;
/** Opacity from which a pixel belongs to a leaf. */
export const LEAF_ALPHA_TEST: number = 0.45;

const SPRAY_TEXTURE_SIZE: number = 512;
const SURFACE_TEXTURE_SIZE: number = 256;
const SPRAY_LEAF_COUNT: number = 74;
const SURFACE_LEAF_COUNT: number = 620;

interface PaintedLeaf {
    readonly angle: number;
    readonly brightness: number;
    readonly length: number;
    readonly x: number;
    readonly y: number;
}

interface LeafImage {
    readonly data: Uint8Array;
    readonly size: number;
}

/** Creates twigs with many small leaves on a transparent ground. */
export function createSprayTexture(): DataTexture {
    const random = createLeafRandom('spray');
    const image = createImage(SPRAY_TEXTURE_SIZE, 168, 0);
    const cell: number = SPRAY_TEXTURE_SIZE / SPRAY_COLUMNS;
    for (let spray: number = 0; spray < SPRAY_COLUMNS ** 2; spray += 1) {
        const centerX: number = ((spray % SPRAY_COLUMNS) + 0.5) * cell;
        const centerY: number =
            (Math.floor(spray / SPRAY_COLUMNS) + 0.5) * cell;
        for (let index: number = 0; index < SPRAY_LEAF_COUNT; index += 1) {
            // The outer leaves come first, so the inner ones cover their stems.
            const share: number = 1 - index / SPRAY_LEAF_COUNT;
            const direction: number = random() * 2 * Math.PI;
            const distance: number =
                Math.sqrt(share) * cell * (0.33 + random() * 0.06);
            paintLeaf(image, {
                angle: direction + (random() - 0.5) * 1.5,
                brightness: 0.66 + 0.34 * random() - share * 0.06,
                length: cell * (0.105 + random() * 0.045),
                x: centerX + Math.cos(direction) * distance,
                y: centerY + Math.sin(direction) * distance,
            });
        }
    }

    return createTexture(image);
}

/** Creates a seamless closed layer of small leaves. */
export function createLeafSurfaceTexture(): DataTexture {
    const random = createLeafRandom('leaf-surface');
    const size: number = SURFACE_TEXTURE_SIZE;
    const image = createImage(size, 118, 255);
    for (let index: number = 0; index < SURFACE_LEAF_COUNT; index += 1) {
        const share: number = index / SURFACE_LEAF_COUNT;
        paintLeaf(image, {
            angle: random() * 2 * Math.PI,
            // The leaves on top are in the light.
            brightness: 0.5 + 0.38 * share + 0.12 * random(),
            length: size * (0.085 + random() * 0.035),
            x: random() * size,
            y: random() * size,
        });
    }
    const texture = createTexture(image);
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;

    return texture;
}

function createImage(size: number, gray: number, alpha: number): LeafImage {
    const data = new Uint8Array(size * size * 4).fill(gray);
    for (let index: number = 3; index < data.length; index += 4) {
        data[index] = alpha;
    }

    return { data, size };
}

/** Paints a pointed oval with a light middle rib. It wraps at the edges. */
function paintLeaf(
    { data, size }: LeafImage,
    { angle, brightness, length, x, y }: PaintedLeaf,
): void {
    const half: number = length / 2;
    const cos: number = Math.cos(angle);
    const sin: number = Math.sin(angle);
    for (let row: number = Math.floor(y - half); row <= y + half; row += 1) {
        for (
            let column: number = Math.floor(x - half);
            column <= x + half;
            column += 1
        ) {
            const along: number = ((column - x) * cos + (row - y) * sin) / half;
            const across: number =
                (-(column - x) * sin + (row - y) * cos) / half;
            // The widest place lies closer to the stem than to the tip.
            const width: number = 0.5 * (1 - along ** 2) * (1 - 0.3 * along);
            if (Math.abs(along) > 1 || Math.abs(across) > width) continue;

            const rib: number = Math.abs(across) < 0.05 ? 1.08 : 1;
            const side: number = across > 0 ? 1 : 0.9;
            const index: number =
                (((row + size) % size) * size + ((column + size) % size)) * 4;
            const value: number = Math.min(
                255 * brightness * rib * side * (0.9 + 0.1 * along),
                255,
            );
            data[index] = value;
            data[index + 1] = value;
            data[index + 2] = value;
            data[index + 3] = 255;
        }
    }
}

function createTexture(image: LeafImage): DataTexture {
    const texture = new DataTexture(
        image.data,
        image.size,
        image.size,
        RGBAFormat,
    );
    texture.colorSpace = SRGBColorSpace;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = 4;
    texture.mipmaps = createMipmaps(image);
    texture.generateMipmaps = false;
    texture.needsUpdate = true;

    return texture;
}

/**
 * Creates smaller versions that keep the covered share of the full image.
 * Plain averages would make a distant crown thin and transparent.
 */
function createMipmaps(image: LeafImage): CompressedTextureMipmap[] {
    const wanted: number = getCoverage(image, 1);
    const levels: LeafImage[] = [image];
    while (levels[levels.length - 1].size > 1) {
        levels.push(halve(levels[levels.length - 1]));
    }

    return levels.map((level, index) => {
        let low: number = 1;
        let high: number = 6;
        for (let step: number = 0; index > 0 && step < 8; step += 1) {
            const middle: number = (low + high) / 2;
            if (getCoverage(level, middle) < wanted) low = middle;
            else high = middle;
        }
        const data = Uint8Array.from(level.data, (value, offset) =>
            offset % 4 === 3 ? Math.min(value * low, 255) : value,
        );

        return { data, height: level.size, width: level.size };
    });
}

function getCoverage({ data, size }: LeafImage, scale: number): number {
    let count: number = 0;
    for (let index: number = 3; index < data.length; index += 4) {
        if (data[index] * scale >= LEAF_ALPHA_TEST * 255) count += 1;
    }

    return count / size ** 2;
}

function halve({ data, size }: LeafImage): LeafImage {
    const half: number = size / 2;
    const result = new Uint8Array(half * half * 4);
    for (let row: number = 0; row < half; row += 1) {
        for (let column: number = 0; column < half; column += 1) {
            for (let channel: number = 0; channel < 4; channel += 1) {
                const first: number =
                    (row * 2 * size + column * 2) * 4 + channel;
                result[(row * half + column) * 4 + channel] =
                    (data[first] +
                        data[first + 4] +
                        data[first + size * 4] +
                        data[first + size * 4 + 4]) /
                    4;
            }
        }
    }

    return { data: result, size: half };
}
