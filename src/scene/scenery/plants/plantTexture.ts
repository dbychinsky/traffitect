import {
    DataTexture,
    LinearFilter,
    LinearMipmapLinearFilter,
    RGBAFormat,
    SRGBColorSpace,
    type CompressedTextureMipmap,
} from 'three';
import { createPlantRandom } from '#/scene/scenery/plants/plantRandom';

/**
 * Names the pictures of the plant texture. The first row is cut out along the
 * leaves, and the second row covers closed surfaces.
 */
export type PlantPicture =
    'bark' | 'birch-bark' | 'blossom' | 'bough' | 'leaves' | 'needles' | 'tuft';

interface Cell {
    readonly column: number;
    readonly row: number;
}

/** Opacity from which a pixel belongs to a leaf. */
export const LEAF_ALPHA_TEST: number = 0.45;
export const PLANT_TEXTURE_COLUMNS: number = 4;
export const PLANT_TEXTURE_ROWS: number = 2;
/** The bark pictures, whose colour does not follow the leaves, lie here. */
export const BARK_COLUMNS: readonly [first: number, end: number] = [1, 3];

/** A tuft of leaves has two pictures. */
const CELLS: Readonly<Record<PlantPicture, readonly Cell[]>> = {
    bark: [{ column: 1, row: 1 }],
    'birch-bark': [{ column: 2, row: 1 }],
    blossom: [{ column: 2, row: 0 }],
    bough: [{ column: 3, row: 0 }],
    leaves: [{ column: 0, row: 1 }],
    needles: [{ column: 3, row: 1 }],
    tuft: [
        { column: 0, row: 0 },
        { column: 1, row: 0 },
    ],
};

const CELL_SIZE: number = 256;
const WIDTH: number = CELL_SIZE * PLANT_TEXTURE_COLUMNS;
const HEIGHT: number = CELL_SIZE * PLANT_TEXTURE_ROWS;
/** Keeps a picture clear of its neighbours on the smaller levels. */
const CELL_MARGIN: number = 0.02;

interface Image {
    readonly data: Uint8Array;
    readonly height: number;
    readonly width: number;
}

interface PaintedLeaf {
    readonly angle: number;
    readonly brightness: number;
    readonly length: number;
    readonly width?: number;
    readonly x: number;
    readonly y: number;
}

/** Returns texture coordinates for a place in a picture, from zero to one. */
export function getPlantUv(
    picture: PlantPicture,
    x: number,
    y: number,
    choice: number = 0,
): readonly [u: number, v: number] {
    const cells = CELLS[picture];
    const { column, row } = cells[Math.floor(choice * cells.length)];
    const inset = (share: number): number =>
        CELL_MARGIN + share * (1 - 2 * CELL_MARGIN);

    return [
        (column + inset(x)) / PLANT_TEXTURE_COLUMNS,
        (row + inset(y)) / PLANT_TEXTURE_ROWS,
    ];
}

/**
 * Creates the only texture of all plants: leaves, needles, and bark in gray.
 * The colours come from the models, so one picture serves every season.
 */
export function createPlantTexture(): DataTexture {
    const image: Image = {
        data: new Uint8Array(WIDTH * HEIGHT * 4),
        height: HEIGHT,
        width: WIDTH,
    };
    CELLS.tuft.forEach((cell, index) => {
        fillCell(image, cell, 150, 0);
        paintTuft(image, cell, `tuft:${index}`);
    });
    fillCell(image, CELLS.blossom[0], 190, 0);
    paintBlossom(image, CELLS.blossom[0]);
    fillCell(image, CELLS.bough[0], 150, 0);
    paintBough(image, CELLS.bough[0]);
    fillCell(image, CELLS.leaves[0], 118, 255);
    paintClosedLayer(image, CELLS.leaves[0], 'leaves', 900, 0.085, 0.6);
    fillCell(image, CELLS.needles[0], 110, 255);
    paintClosedLayer(image, CELLS.needles[0], 'needles', 1400, 0.13, 0.12);
    paintBark(image, CELLS.bark[0]);
    paintBirchBark(image, CELLS['birch-bark'][0]);

    const texture = new DataTexture(image.data, WIDTH, HEIGHT, RGBAFormat);
    texture.colorSpace = SRGBColorSpace;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = 4;
    texture.mipmaps = createMipmaps(image);
    texture.generateMipmaps = false;
    texture.needsUpdate = true;

    return texture;
}

/** Describes a rounded group of leaves within a tuft. */
interface Lobe {
    readonly radius: number;
    readonly x: number;
    readonly y: number;
}

/** Number of lobes on the edge of a tuft and around its middle. */
const LOBE_RINGS: readonly (readonly [
    count: number,
    distance: number,
    radius: number,
])[] = [
    [8, 0.31, 0.13],
    [5, 0.17, 0.15],
    [1, 0, 0.15],
];
const LEAVES_PER_LOBE: number = 46;

/**
 * Paints a tuft: a mass of leaves with a soft uneven outline. Each of its lobes
 * is light above and dark below, so it reads as a volume from far away.
 */
function paintTuft(image: Image, cell: Cell, name: string): void {
    const random = createPlantRandom(name);
    for (const { radius, x, y } of createLobes(random)) {
        for (let index: number = 0; index < LEAVES_PER_LOBE; index += 1) {
            const share: number = 1 - index / LEAVES_PER_LOBE;
            const direction: number = random() * 2 * Math.PI;
            const distance: number = Math.sqrt(share) * radius * 0.85;
            const up: number = (Math.sin(direction) * distance) / radius;
            paintLeaf(image, cell, {
                angle: direction + (random() - 0.5) * 1.4,
                brightness: 0.64 + 0.27 * up + 0.16 * random(),
                length: 0.105 * (0.8 + random() * 0.4),
                width: 0.6,
                x: x + Math.cos(direction) * distance,
                y: y + Math.sin(direction) * distance,
            });
        }
    }
}

/** Paints separate round heads of small petals. */
function paintBlossom(image: Image, cell: Cell): void {
    const random = createPlantRandom('blossom');
    for (const { x, y } of createLobes(random)) {
        for (let index: number = 0; index < 40; index += 1) {
            const direction: number = random() * 2 * Math.PI;
            const distance: number = Math.sqrt(1 - index / 40) * 0.075;
            paintLeaf(image, cell, {
                angle: random() * 2 * Math.PI,
                brightness: 0.8 + 0.1 * Math.sin(direction) + 0.1 * random(),
                length: 0.045,
                width: 0.8,
                x: x + Math.cos(direction) * distance,
                y: y + Math.sin(direction) * distance,
            });
        }
    }
}

/** Places lobes from the edge to the middle, which covers the others. */
function createLobes(random: () => number): readonly Lobe[] {
    return LOBE_RINGS.flatMap(([count, distance, radius]) => {
        const turn: number = random();

        return Array.from({ length: count }, (_, index): Lobe => {
            const angle: number =
                ((index + turn + (random() - 0.5) * 0.4) / count) * 2 * Math.PI;
            const reach: number = distance * (0.88 + random() * 0.16);

            return {
                radius: radius * (0.85 + random() * 0.25),
                x: 0.5 + Math.cos(angle) * reach,
                y: 0.5 + Math.sin(angle) * reach,
            };
        });
    });
}

/** Paints a twig from the bottom to the top with side twigs of needles. */
function paintBough(image: Image, cell: Cell): void {
    const random = createPlantRandom('bough');
    const paintTwig = (
        x: number,
        y: number,
        angle: number,
        length: number,
    ): void => {
        const count: number = Math.round(length * 90);
        for (let index: number = 0; index < count; index += 1) {
            const share: number = index / count;
            for (const side of [-1, 1]) {
                const needle: number = 0.075 * (1.1 - share * 0.5);
                const needleAngle: number =
                    angle + side * (0.75 + random() * 0.3);
                paintLeaf(image, cell, {
                    angle: needleAngle,
                    brightness: 0.55 + 0.25 * share + 0.2 * random(),
                    length: needle,
                    width: 0.24,
                    x:
                        x +
                        Math.cos(angle) * length * share +
                        (Math.cos(needleAngle) * needle) / 2,
                    y:
                        y +
                        Math.sin(angle) * length * share +
                        (Math.sin(needleAngle) * needle) / 2,
                });
            }
        }
    };
    const up: number = Math.PI / 2;
    for (let step: number = 0; step < 8; step += 1) {
        const y: number = 0.06 + step * 0.095;
        const length: number = 0.37 - step * 0.034;
        for (const side of [-1, 1]) {
            paintTwig(0.5, y, up - side * (0.95 - step * 0.03), length);
        }
    }
    paintTwig(0.5, 0.04, up, 0.88);
}

/** Paints overlapping leaves without a gap. They wrap at the edges. */
function paintClosedLayer(
    image: Image,
    cell: Cell,
    name: string,
    count: number,
    leafLength: number,
    width: number,
): void {
    const random = createPlantRandom(name);
    for (let index: number = 0; index < count; index += 1) {
        const share: number = index / count;
        paintLeaf(
            image,
            cell,
            {
                angle: random() * 2 * Math.PI,
                // The leaves on top are in the light.
                brightness: 0.48 + 0.38 * share + 0.14 * random(),
                length: leafLength * (0.8 + random() * 0.4),
                width,
                x: random(),
                y: random(),
            },
            true,
        );
    }
}

/** Paints long ridges with dark cracks that run up the trunk. */
function paintBark(image: Image, cell: Cell): void {
    const random = createPlantRandom('bark');
    const ridges: readonly number[] = Array.from({ length: 9 }, () => random());
    paintCell(image, cell, (x, y) => {
        // Cracks wind a little, and the picture closes around the trunk.
        const bend: number =
            0.22 * Math.sin(y * 13 + 3 * Math.sin(x * 2 * Math.PI)) +
            0.1 * Math.sin(y * 31 + x * 2 * Math.PI);
        const column: number = x * ridges.length + bend + ridges.length;
        const ridge: number = Math.floor(column) % ridges.length;
        const across: number = Math.abs((column % 1) - 0.5) * 2;
        // Cross cracks divide each ridge into plates.
        const plate: number = Math.abs(
            ((y * 3.5 + ridges[ridge] * 7) % 1) - 0.5,
        );
        const crack: number =
            Math.max(across ** 5, plate > 0.47 ? 0.22 : 0) * 0.5;

        return 0.92 - crack - 0.2 * ridges[ridge] + (random() - 0.5) * 0.09;
    });
}

/** Paints smooth pale bark with short dark lines across it. */
function paintBirchBark(image: Image, cell: Cell): void {
    const random = createPlantRandom('birch-bark');
    const marks = Array.from({ length: 34 }, () => ({
        height: 0.004 + random() ** 3 * 0.02,
        width: 0.05 + random() * 0.16,
        x: random(),
        y: random(),
    }));
    paintCell(image, cell, (x, y) => {
        const isMark: boolean = marks.some((mark) => {
            const depth: number = Math.abs(y - mark.y);
            if (depth > mark.height) return false;
            const offset: number = Math.abs(x - mark.x);
            const across: number = Math.min(offset, 1 - offset) / mark.width;

            return across < 1 && depth < mark.height * (1 - across ** 2);
        });

        return (isMark ? 0.3 : 0.93) + (random() - 0.5) * 0.06;
    });
}

function fillCell(image: Image, cell: Cell, gray: number, alpha: number): void {
    paintCell(image, cell, () => gray / 255, alpha);
}

function paintCell(
    { data, width }: Image,
    { column, row }: Cell,
    getBrightness: (x: number, y: number) => number,
    alpha: number = 255,
): void {
    for (let y: number = 0; y < CELL_SIZE; y += 1) {
        for (let x: number = 0; x < CELL_SIZE; x += 1) {
            const index: number =
                ((row * CELL_SIZE + y) * width + column * CELL_SIZE + x) * 4;
            setGray(
                data,
                index,
                getBrightness(x / CELL_SIZE, y / CELL_SIZE) * 255,
            );
            data[index + 3] = alpha;
        }
    }
}

/** Paints a pointed oval with a light middle rib. */
function paintLeaf(
    { data, width: imageWidth }: Image,
    { column, row }: Cell,
    { angle, brightness, length, width = 0.5, x, y }: PaintedLeaf,
    isWrapping: boolean = false,
): void {
    const centerX: number = x * CELL_SIZE;
    const centerY: number = y * CELL_SIZE;
    const half: number = (length * CELL_SIZE) / 2;
    const cos: number = Math.cos(angle);
    const sin: number = Math.sin(angle);
    for (
        let pixelY: number = Math.floor(centerY - half);
        pixelY <= centerY + half;
        pixelY += 1
    ) {
        for (
            let pixelX: number = Math.floor(centerX - half);
            pixelX <= centerX + half;
            pixelX += 1
        ) {
            const offsetX: number = pixelX - centerX;
            const offsetY: number = pixelY - centerY;
            const along: number = (offsetX * cos + offsetY * sin) / half;
            const across: number = (offsetY * cos - offsetX * sin) / half;
            // The widest place lies closer to the stem than to the tip.
            const edge: number = width * (1 - along ** 2) * (1 - 0.3 * along);
            if (Math.abs(along) > 1 || Math.abs(across) > edge) continue;
            if (!isWrapping && !(isInCell(pixelX) && isInCell(pixelY))) {
                continue;
            }

            const rib: number = Math.abs(across) < 0.05 ? 1.07 : 1;
            const side: number = across > 0 ? 1 : 0.9;
            const index: number =
                ((row * CELL_SIZE + wrap(pixelY)) * imageWidth +
                    column * CELL_SIZE +
                    wrap(pixelX)) *
                4;
            setGray(
                data,
                index,
                255 * brightness * rib * side * (0.9 + 0.1 * along),
            );
            data[index + 3] = 255;
        }
    }
}

function isInCell(pixel: number): boolean {
    return pixel >= 0 && pixel < CELL_SIZE;
}

function wrap(pixel: number): number {
    return (pixel + CELL_SIZE) % CELL_SIZE;
}

function setGray(data: Uint8Array, index: number, gray: number): void {
    const value: number = clampByte(gray);
    data[index] = value;
    data[index + 1] = value;
    data[index + 2] = value;
}

function clampByte(value: number): number {
    return Math.min(Math.max(Math.round(value), 0), 255);
}

/**
 * Creates smaller versions whose leaves cover the same share of a picture.
 * Plain averages would make a distant crown thin and transparent.
 */
function createMipmaps(image: Image): CompressedTextureMipmap[] {
    const wanted: number = getCoverage(countOpacities(image), 1);
    const levels: Image[] = [image];
    while (levels[levels.length - 1].width > 1) {
        levels.push(halve(levels[levels.length - 1]));
    }

    for (const level of levels.slice(1)) {
        const counts = countOpacities(level);
        let low: number = 1;
        let high: number = 6;
        for (let step: number = 0; step < 8; step += 1) {
            const middle: number = (low + high) / 2;
            if (getCoverage(counts, middle) < wanted) low = middle;
            else high = middle;
        }
        // The levels are complete here, so they can change independently.
        for (let index: number = 3; index < level.data.length; index += 4) {
            level.data[index] = clampByte(level.data[index] * low);
        }
    }

    return levels.map(({ data, height, width }) => ({ data, height, width }));
}

/** Counts the pixels of each opacity in the pictures that are cut out. */
function countOpacities({ data }: Image): Uint32Array {
    const counts = new Uint32Array(256);
    const end: number = data.length / PLANT_TEXTURE_ROWS;
    for (let index: number = 3; index < end; index += 4) {
        counts[data[index]] += 1;
    }

    return counts;
}

/** Returns the visible share of the pixels when their opacity is scaled. */
function getCoverage(counts: Uint32Array, scale: number): number {
    let total: number = 0;
    let visible: number = 0;
    counts.forEach((count, opacity) => {
        total += count;
        if (opacity * scale >= LEAF_ALPHA_TEST * 255) visible += count;
    });

    return visible / total;
}

function halve({ data, height, width }: Image): Image {
    const columns: number = Math.max(width / 2, 1);
    const rows: number = Math.max(height / 2, 1);
    const right: number = width > 1 ? 4 : 0;
    const below: number = height > 1 ? width * 4 : 0;
    const result = new Uint8Array(columns * rows * 4);
    const stepX: number = width > 1 ? 8 : 4;
    const stepY: number = width * 4 * (height > 1 ? 2 : 1);
    let index: number = 0;
    for (let row: number = 0; row < rows; row += 1) {
        for (let column: number = 0; column < columns; column += 1) {
            const corner: number = row * stepY + column * stepX;
            for (let channel: number = 0; channel < 4; channel += 1) {
                const first: number = corner + channel;
                result[index] =
                    (data[first] +
                        data[first + right] +
                        data[first + below] +
                        data[first + right + below]) /
                    4;
                index += 1;
            }
        }
    }

    return { data: result, height: rows, width: columns };
}
