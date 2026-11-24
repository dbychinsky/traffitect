import type { RoadPoint } from '#/roads/model';
import {
    METRES_PER_FOOT,
    US_MARKING_DIMENSIONS,
    US_WORD_LINE_GAP_IN_HEIGHTS,
} from '#/roads/markings/usMarkingReference';
import {
    centerMarkingDesign,
    clipPolygonToBox,
    createStrokeQuads,
    measureMarkingDesign,
    placeMarkingDesign,
    type MarkingDesignPolygon,
    type MarkingPose,
    type MarkingScenePolygon,
} from '#/roads/markings/markingShapeGeometry';

/**
 * Options of a pavement word message.
 * All values are physical metres.
 */
export interface PavementWordOptions {
    /** Height of one character along the travel direction. */
    readonly characterHeight?: number;
    /** Longitudinal clear space between two lines of the message. */
    readonly lineGap?: number;
    /**
     * Widest allowed line across the lane.
     * A wider line is compressed laterally, which elongates its characters.
     */
    readonly maximumWidth?: number;
}

/**
 * A laid out word message.
 */
export interface PavementWordLayout {
    /** Polygons in metres, centred on the bounding box of the message. */
    readonly polygons: readonly MarkingDesignPolygon[];
    readonly length: number;
    readonly width: number;
}

/**
 * The glyph grid: characters are drawn on a 4 x 6 cell with stroke centrelines
 * and a uniform stroke width, and then stretched along the travel direction.
 *
 * This is an approximate stroke alphabet for the prototype.
 * It follows the elongation principle of the SHS pavement alphabet but is not
 * traced from its contours.
 */
const GLYPH_CELL_WIDTH: number = 4;
const GLYPH_CELL_HEIGHT: number = 6;
const GLYPH_STROKE_WIDTH: number = 0.9;
const GLYPH_SPACING: number = 0.8;
/**
 * Default ratio between the longitudinal and the lateral scale of a glyph.
 * Approximate value for the prototype alphabet.
 */
const GLYPH_ELONGATION: number = 2.5;

const L: number = 0.5;
const R: number = 3.5;
const B: number = 0.5;
const T: number = 5.5;
const C: number = 2;
const M: number = 3;
/**
 * Space between the cell edge and the outer edge of an outer stroke.
 * The ink box inside this margin is the character height and width.
 */
const INK_MARGIN: number = L - GLYPH_STROKE_WIDTH / 2;

type GlyphStroke = readonly (readonly [number, number])[];

interface Glyph {
    readonly closedStrokes?: readonly GlyphStroke[];
    readonly strokes: readonly GlyphStroke[];
}

const ROUND_TOP: number = 4.6;
const ROUND_BOTTOM: number = 1.4;
const ROUND_LEFT: number = 1.2;
const ROUND_RIGHT: number = 2.8;

const O_STROKE: GlyphStroke = [
    [ROUND_LEFT, B],
    [ROUND_RIGHT, B],
    [R, ROUND_BOTTOM],
    [R, ROUND_TOP],
    [ROUND_RIGHT, T],
    [ROUND_LEFT, T],
    [L, ROUND_TOP],
    [L, ROUND_BOTTOM],
];

const P_BOWL: GlyphStroke = [
    [L, B],
    [L, T],
    [2.6, T],
    [R, ROUND_TOP],
    [R, 3.6],
    [2.6, 2.7],
    [L, 2.7],
];

/**
 * Stroke centrelines in grid units, `x` to the right and `y` up the character,
 * that is, away from the approaching driver.
 */
const GLYPHS: Readonly<Record<string, Glyph>> = Object.freeze({
    A: {
        strokes: [
            [
                [L, B],
                [L, 4.4],
                [1.4, T],
                [2.6, T],
                [R, 4.4],
                [R, B],
            ],
            [
                [L, 2.6],
                [R, 2.6],
            ],
        ],
    },
    B: {
        strokes: [
            [
                [L, B],
                [L, T],
                [2.6, T],
                [R, 4.7],
                [R, 3.8],
                [2.6, M],
                [L, M],
            ],
            [
                [2.6, M],
                [R, 2.2],
                [R, 1.3],
                [2.6, B],
                [L, B],
            ],
        ],
    },
    C: {
        strokes: [
            [
                [R, ROUND_TOP],
                [ROUND_RIGHT, T],
                [ROUND_LEFT, T],
                [L, ROUND_TOP],
                [L, ROUND_BOTTOM],
                [ROUND_LEFT, B],
                [ROUND_RIGHT, B],
                [R, ROUND_BOTTOM],
            ],
        ],
    },
    D: {
        strokes: [
            [
                [L, B],
                [L, T],
                [2.4, T],
                [R, 4.4],
                [R, 1.6],
                [2.4, B],
                [L, B],
            ],
        ],
    },
    E: {
        strokes: [
            [
                [R, T],
                [L, T],
                [L, B],
                [R, B],
            ],
            [
                [L, M],
                [2.8, M],
            ],
        ],
    },
    F: {
        strokes: [
            [
                [R, T],
                [L, T],
                [L, B],
            ],
            [
                [L, M],
                [2.8, M],
            ],
        ],
    },
    G: {
        strokes: [
            [
                [R, ROUND_TOP],
                [ROUND_RIGHT, T],
                [ROUND_LEFT, T],
                [L, ROUND_TOP],
                [L, ROUND_BOTTOM],
                [ROUND_LEFT, B],
                [ROUND_RIGHT, B],
                [R, ROUND_BOTTOM],
                [R, 2.6],
                [2.2, 2.6],
            ],
        ],
    },
    H: {
        strokes: [
            [
                [L, B],
                [L, T],
            ],
            [
                [R, B],
                [R, T],
            ],
            [
                [L, M],
                [R, M],
            ],
        ],
    },
    I: {
        strokes: [
            [
                [C, B],
                [C, T],
            ],
            [
                [1, T],
                [3, T],
            ],
            [
                [1, B],
                [3, B],
            ],
        ],
    },
    J: {
        strokes: [
            [
                [R, T],
                [R, ROUND_BOTTOM],
                [ROUND_RIGHT, B],
                [ROUND_LEFT, B],
                [L, ROUND_BOTTOM],
                [L, 2],
            ],
        ],
    },
    K: {
        strokes: [
            [
                [L, B],
                [L, T],
            ],
            [
                [R, T],
                [L, 2.4],
            ],
            [
                [1.6, 3.3],
                [R, B],
            ],
        ],
    },
    L: {
        strokes: [
            [
                [L, T],
                [L, B],
                [R, B],
            ],
        ],
    },
    M: {
        strokes: [
            [
                [L, B],
                [L, T],
                [C, 2.6],
                [R, T],
                [R, B],
            ],
        ],
    },
    N: {
        strokes: [
            [
                [L, B],
                [L, T],
                [R, B],
                [R, T],
            ],
        ],
    },
    O: { closedStrokes: [O_STROKE], strokes: [] },
    P: { strokes: [P_BOWL] },
    Q: {
        closedStrokes: [O_STROKE],
        strokes: [
            [
                [2.2, 1.8],
                [R, B],
            ],
        ],
    },
    R: {
        strokes: [
            P_BOWL,
            [
                [2, 2.7],
                [R, B],
            ],
        ],
    },
    S: {
        strokes: [
            [
                [R, ROUND_TOP],
                [ROUND_RIGHT, T],
                [ROUND_LEFT, T],
                [L, ROUND_TOP],
                [L, 3.8],
                [ROUND_LEFT, M],
                [ROUND_RIGHT, M],
                [R, 2.2],
                [R, ROUND_BOTTOM],
                [ROUND_RIGHT, B],
                [ROUND_LEFT, B],
                [L, ROUND_BOTTOM],
            ],
        ],
    },
    T: {
        strokes: [
            [
                [L, T],
                [R, T],
            ],
            [
                [C, T],
                [C, B],
            ],
        ],
    },
    U: {
        strokes: [
            [
                [L, T],
                [L, ROUND_BOTTOM],
                [ROUND_LEFT, B],
                [ROUND_RIGHT, B],
                [R, ROUND_BOTTOM],
                [R, T],
            ],
        ],
    },
    V: {
        strokes: [
            [
                [L, T],
                [C, B],
                [R, T],
            ],
        ],
    },
    W: {
        strokes: [
            [
                [L, T],
                [1.1, B],
                [C, 3.4],
                [2.9, B],
                [R, T],
            ],
        ],
    },
    X: {
        strokes: [
            [
                [L, T],
                [R, B],
            ],
            [
                [L, B],
                [R, T],
            ],
        ],
    },
    Y: {
        strokes: [
            [
                [L, T],
                [C, M],
                [R, T],
            ],
            [
                [C, M],
                [C, B],
            ],
        ],
    },
    Z: {
        strokes: [
            [
                [L, T],
                [R, T],
                [L, B],
                [R, B],
            ],
        ],
    },
});

/**
 * Lists the characters that the prototype alphabet can draw.
 */
export const PAVEMENT_ALPHABET: readonly string[] = Object.freeze(
    Object.keys(GLYPHS),
);

/**
 * Lays out a word message.
 * Words are in travel order: the first word is nearest to the approaching
 * driver, the next words follow downstream, so the message reads from the
 * bottom up.
 * Returns `null` when a word is empty or contains an unsupported character.
 */
export function layoutPavementWords(
    words: readonly string[],
    options: PavementWordOptions = {},
): PavementWordLayout | null {
    const characterHeight: number =
        options.characterHeight ??
        US_MARKING_DIMENSIONS.wordDefaultHeight * METRES_PER_FOOT;
    const lineGap: number =
        options.lineGap ??
        characterHeight * US_WORD_LINE_GAP_IN_HEIGHTS.minimum;

    if (
        words.length === 0 ||
        words.some(
            (word) =>
                word.length === 0 ||
                [...word].some((character) => GLYPHS[character] === undefined),
        )
    ) {
        return null;
    }

    const longitudinalScale: number =
        characterHeight / (GLYPH_CELL_HEIGHT - 2 * INK_MARGIN);
    const widestLine: number = Math.max(
        ...words.map((word) => getLineGridWidth(word) - 2 * INK_MARGIN),
    );
    const lateralScale: number = Math.min(
        longitudinalScale / GLYPH_ELONGATION,
        (options.maximumWidth ?? Number.POSITIVE_INFINITY) / widestLine,
    );
    const polygons: MarkingDesignPolygon[] = [];

    for (const [lineIndex, word] of words.entries()) {
        const lineStart: number = -getLineGridWidth(word) / 2;
        const lineBase: number = lineIndex * (characterHeight + lineGap);

        for (const [characterIndex, character] of [...word].entries()) {
            const glyphLeft: number =
                lineStart + characterIndex * (GLYPH_CELL_WIDTH + GLYPH_SPACING);

            for (const quad of createGlyphQuads(GLYPHS[character])) {
                polygons.push(
                    quad.map((point) => ({
                        x: (glyphLeft + point.x) * lateralScale,
                        z:
                            lineBase +
                            (point.z - INK_MARGIN) * longitudinalScale,
                    })),
                );
            }
        }
    }

    const centered: readonly MarkingDesignPolygon[] =
        centerMarkingDesign(polygons);
    const size = measureMarkingDesign(centered);

    return Object.freeze({
        length: size.length,
        polygons: centered,
        width: size.width,
    });
}

/**
 * Places a laid out word message on the road.
 * The pose centre is the centre of the whole message.
 */
export function placePavementWords(
    layout: PavementWordLayout,
    pose: MarkingPose,
): readonly MarkingScenePolygon[] {
    return placeMarkingDesign(layout.polygons, pose);
}

function getLineGridWidth(word: string): number {
    return word.length * GLYPH_CELL_WIDTH + (word.length - 1) * GLYPH_SPACING;
}

/**
 * Builds the stroke rectangles of a glyph in grid units.
 * The grid is isotropic here, so every stroke keeps a uniform width before the
 * layout stretches the glyph.
 */
function createGlyphQuads(glyph: Glyph): readonly MarkingDesignPolygon[] {
    const toPoints = (stroke: GlyphStroke): readonly RoadPoint[] =>
        stroke.map(([x, z]) => ({ x, z }));

    // The square caps of diagonal strokes would reach past the character
    // height, so every stroke is trimmed to the ink box.
    return [
        ...glyph.strokes.flatMap((stroke) =>
            createStrokeQuads(toPoints(stroke), GLYPH_STROKE_WIDTH),
        ),
        ...(glyph.closedStrokes ?? []).flatMap((stroke) =>
            createStrokeQuads(toPoints(stroke), GLYPH_STROKE_WIDTH, true),
        ),
    ].flatMap((quad) => {
        const clipped: MarkingDesignPolygon = clipPolygonToBox(quad, {
            maxX: GLYPH_CELL_WIDTH - INK_MARGIN,
            maxZ: GLYPH_CELL_HEIGHT - INK_MARGIN,
            minX: INK_MARGIN,
            minZ: INK_MARGIN,
        });

        return clipped.length < 3 ? [] : [clipped];
    });
}
