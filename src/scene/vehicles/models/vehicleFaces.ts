import type { VehicleBodyStyleId } from '#/scene/vehicles/models/vehicleBodyStyles';

/*
 * The faces of the vehicles: what makes the front and the rear of a body style
 * recognisable. All positions are shares. A sideways one is a share of half the
 * width, and a height is 0 at the sill and 1 at the shoulder.
 */

/** Contains an area on one side of the nose or the tail. */
export interface FaceArea {
    readonly heights: readonly [low: number, high: number];
    readonly range: readonly [inner: number, outer: number];
}

/**
 * - `round`: one or two round lamps in bright rings.
 * - `slim`: a narrow strip of light.
 * - `square`: rectangular lamps in a bright frame.
 * - `swept`: a lamp that sweeps back over the shoulder.
 */
export type HeadlightShape = 'round' | 'slim' | 'square' | 'swept';

/** Describes the headlight and the amber indicator of one side. */
export interface FaceHeadlight extends FaceArea {
    /** Number of lamps side by side, or one above the other when tall. */
    readonly count: 1 | 2;
    readonly indicator: FaceArea;
    readonly shape: HeadlightShape;
}

/** Describes the opening between the headlights. */
export interface FaceGrille {
    readonly bars: number;
    /** Amounts by which the outer ends of the edges move inwards. */
    readonly cut?: { readonly high?: number; readonly low?: number };
    readonly frame: 'black' | 'chrome' | 'paint';
    readonly half: number;
    readonly hasBadge: boolean;
    readonly heights: readonly [low: number, high: number];
    /** `grid` has bars in both directions. */
    readonly pattern: 'grid' | 'horizontal' | 'vertical';
    readonly trim: 'black' | 'chrome' | 'paint';
}

/**
 * - `bar`: a strip of light across the whole tail.
 * - `block`: wide rectangular lamps.
 * - `round`: two round lamps on each side.
 * - `swept`: lamps around the corner with a light bar between them.
 * - `tall`: upright lamps at the corners.
 */
export type TailShape = 'bar' | 'block' | 'round' | 'swept' | 'tall';

export interface FaceTail {
    readonly brake: FaceArea;
    readonly shape: TailShape;
    readonly turn: FaceArea;
}

/**
 * - `chrome`: a bright bumper across the whole front.
 * - `mouth`: one wide opening.
 * - `plain`: a dark bumper without openings.
 * - `split`: a slot in the middle and fog lamps at the sides.
 */
export type BumperShape = 'chrome' | 'mouth' | 'plain' | 'split';

export interface VehicleFace {
    readonly bumper: BumperShape;
    readonly grille: FaceGrille | null;
    readonly headlight: FaceHeadlight;
    /** Lower edge of the front number plate. */
    readonly plate: number;
    readonly tail: FaceTail;
}

const area = (
    inner: number,
    outer: number,
    low: number,
    high: number,
): FaceArea => ({ heights: [low, high], range: [inner, outer] });

const SWEPT_TAIL: FaceTail = {
    brake: area(0.5, 0.74, 0.6, 1.06),
    shape: 'swept',
    turn: area(0.76, 0.955, 0.6, 1.06),
};
const TALL_TAIL: FaceTail = {
    brake: area(0.8, 0.975, 0.74, 1.1),
    shape: 'tall',
    turn: area(0.8, 0.975, 0.42, 0.72),
};
const BLOCK_TAIL: FaceTail = {
    brake: area(0.46, 0.74, 0.62, 0.92),
    shape: 'block',
    turn: area(0.76, 0.94, 0.62, 0.92),
};

/** The fire trucks cover the lower half of this face with their own bumper. */
const FIRE_TRUCK_FACE: VehicleFace = {
    bumper: 'plain',
    grille: {
        bars: 3,
        frame: 'chrome',
        half: 0.46,
        hasBadge: true,
        heights: [0.5, 0.9],
        pattern: 'horizontal',
        trim: 'chrome',
    },
    headlight: {
        ...area(0.56, 0.9, 0.5, 0.74),
        count: 2,
        indicator: area(0.56, 0.9, 0.78, 0.9),
        shape: 'square',
    },
    plate: 0.41,
    tail: BLOCK_TAIL,
};

/** Contains the face of every body style. */
export const VEHICLE_FACES: Readonly<Record<VehicleBodyStyleId, VehicleFace>> =
    {
        ambulance: {
            bumper: 'chrome',
            grille: {
                bars: 4,
                frame: 'chrome',
                half: 0.44,
                hasBadge: false,
                heights: [0.44, 0.9],
                pattern: 'horizontal',
                trim: 'chrome',
            },
            headlight: {
                ...area(0.54, 0.84, 0.5, 0.88),
                count: 1,
                indicator: area(0.86, 0.96, 0.52, 0.86),
                shape: 'square',
            },
            plate: 0.12,
            tail: BLOCK_TAIL,
        },
        bus: {
            bumper: 'plain',
            grille: null,
            headlight: {
                ...area(0.52, 0.86, 0.42, 0.7),
                count: 2,
                indicator: area(0.88, 0.97, 0.46, 0.66),
                shape: 'round',
            },
            plate: 0.46,
            tail: TALL_TAIL,
        },
        // An upright car of an earlier time with a lot of bright metal.
        'classic-sedan': {
            bumper: 'chrome',
            grille: {
                bars: 9,
                frame: 'chrome',
                half: 0.42,
                hasBadge: false,
                heights: [0.5, 0.9],
                pattern: 'grid',
                trim: 'chrome',
            },
            headlight: {
                ...area(0.48, 0.84, 0.54, 0.88),
                count: 2,
                indicator: area(0.86, 0.96, 0.56, 0.86),
                shape: 'square',
            },
            plate: 0.12,
            tail: {
                brake: area(0.34, 0.7, 0.6, 0.9),
                shape: 'block',
                turn: area(0.72, 0.95, 0.6, 0.9),
            },
        },
        // No upper grille: the air enters through the wide mouth.
        coupe: {
            bumper: 'mouth',
            grille: null,
            headlight: {
                ...area(0.52, 0.95, 0.86, 1.3),
                count: 1,
                indicator: area(0.84, 0.94, 0.56, 0.7),
                shape: 'slim',
            },
            plate: 0.6,
            tail: {
                brake: area(0.34, 0.6, 0.56, 0.94),
                shape: 'round',
                turn: area(0.62, 0.88, 0.56, 0.94),
            },
        },
        crossover: {
            bumper: 'split',
            grille: {
                bars: 7,
                cut: { low: 0.16 },
                frame: 'black',
                half: 0.5,
                hasBadge: true,
                heights: [0.44, 0.84],
                pattern: 'vertical',
                trim: 'chrome',
            },
            headlight: {
                ...area(0.54, 0.95, 0.9, 1.22),
                count: 1,
                indicator: area(0.64, 0.84, 0.66, 0.76),
                shape: 'slim',
            },
            plate: 0.2,
            tail: {
                brake: area(0.5, 0.74, 0.78, 1),
                shape: 'bar',
                turn: area(0.76, 0.955, 0.78, 1),
            },
        },
        'fire-engine': FIRE_TRUCK_FACE,
        // Round eyes and a narrow smile.
        hatchback: {
            bumper: 'mouth',
            grille: {
                bars: 1,
                cut: { high: -0.06, low: -0.08 },
                frame: 'paint',
                half: 0.4,
                hasBadge: true,
                heights: [0.72, 0.84],
                pattern: 'horizontal',
                trim: 'chrome',
            },
            headlight: {
                ...area(0.54, 0.86, 0.64, 1.02),
                count: 1,
                indicator: area(0.66, 0.86, 0.44, 0.54),
                shape: 'round',
            },
            plate: 0.5,
            tail: TALL_TAIL,
        },
        'ladder-truck': FIRE_TRUCK_FACE,
        // A large bright frame with a heavy bar, and lamps beside it.
        pickup: {
            bumper: 'chrome',
            grille: {
                bars: 1,
                frame: 'chrome',
                half: 0.5,
                hasBadge: true,
                heights: [0.42, 0.93],
                pattern: 'horizontal',
                trim: 'chrome',
            },
            headlight: {
                ...area(0.6, 0.86, 0.48, 0.92),
                count: 2,
                indicator: area(0.88, 0.97, 0.5, 0.9),
                shape: 'square',
            },
            plate: 0.1,
            tail: TALL_TAIL,
        },
        'police-sedan': {
            bumper: 'split',
            grille: {
                bars: 7,
                frame: 'black',
                half: 0.46,
                hasBadge: false,
                heights: [0.52, 0.88],
                pattern: 'grid',
                trim: 'black',
            },
            headlight: {
                ...area(0.54, 0.95, 0.7, 1.2),
                count: 2,
                indicator: area(0.86, 0.94, 0.56, 0.66),
                shape: 'swept',
            },
            plate: 0.18,
            tail: SWEPT_TAIL,
        },
        'police-suv': {
            bumper: 'split',
            grille: {
                bars: 3,
                frame: 'black',
                half: 0.48,
                hasBadge: false,
                heights: [0.48, 0.9],
                pattern: 'horizontal',
                trim: 'black',
            },
            headlight: {
                ...area(0.56, 0.86, 0.6, 0.94),
                count: 2,
                indicator: area(0.88, 0.96, 0.62, 0.92),
                shape: 'square',
            },
            plate: 0.18,
            tail: TALL_TAIL,
        },
        sedan: {
            bumper: 'split',
            grille: {
                bars: 3,
                cut: { high: 0.1, low: 0.12 },
                frame: 'chrome',
                half: 0.46,
                hasBadge: true,
                heights: [0.52, 0.92],
                pattern: 'horizontal',
                trim: 'chrome',
            },
            headlight: {
                ...area(0.55, 0.85, 0.66, 1.3),
                count: 2,
                indicator: area(0.86, 0.955, 0.66, 1.3),
                shape: 'swept',
            },
            plate: 0.18,
            tail: {
                ...SWEPT_TAIL,
                brake: area(0.42, 0.74, 0.6, 1.1),
            },
        },
        // A flat cab with slots in the paint and lamps in the bumper.
        truck: {
            bumper: 'plain',
            grille: {
                bars: 3,
                frame: 'paint',
                half: 0.62,
                hasBadge: true,
                heights: [0.56, 0.94],
                pattern: 'horizontal',
                trim: 'paint',
            },
            headlight: {
                ...area(0.56, 0.84, 0.18, 0.42),
                count: 1,
                indicator: area(0.86, 0.97, 0.2, 0.4),
                shape: 'square',
            },
            plate: 0.16,
            tail: BLOCK_TAIL,
        },
        // A work van: plain plastic between large lamps.
        van: {
            bumper: 'plain',
            grille: {
                bars: 2,
                frame: 'black',
                half: 0.5,
                hasBadge: true,
                heights: [0.56, 0.86],
                pattern: 'horizontal',
                trim: 'paint',
            },
            headlight: {
                ...area(0.58, 0.94, 0.58, 1.24),
                count: 1,
                indicator: area(0.7, 0.92, 0.46, 0.54),
                shape: 'swept',
            },
            plate: 0.24,
            tail: TALL_TAIL,
        },
    };
