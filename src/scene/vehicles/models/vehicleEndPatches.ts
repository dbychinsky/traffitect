import type { VehicleFinish } from '#/scene/vehicles/models/vehicleBodyFinishes';
import {
    getEndDirection,
    type BodyEnd,
    type VehicleBodyShell,
} from '#/scene/vehicles/models/vehicleBodyShell';
import {
    addPatch,
    type SurfaceBuilder,
} from '#/scene/vehicles/models/vehicleBodySurface';

/** Lamps become lower beyond this share of the width of an end. */
const LAMP_SWEEP_START: number = 0.6;
const LAMP_BASE: number = 0.5;
/** The corners of a patch are cut beyond this share of its width. */
const CUT_START: number = 0.62;

/** Adds one patch to the nose or the tail. */
export type EndPatcher = (
    finish: VehicleFinish,
    /** Sideways range as shares of half the width of the end. */
    range: readonly [from: number, to: number],
    /** Height range: 0 is the sill, 1 the shoulder, above 1 the top. */
    heights: readonly [low: number, high: number],
    offset: number,
    options?: {
        /**
         * Moves the outer ends of the upper and the lower edge inwards, or
         * outwards when negative. The patch must lie in the middle.
         */
        readonly cut?: { readonly high?: number; readonly low?: number };
        readonly isRaised?: boolean;
        /** Lowers the outer top edge, which gives a lamp a swept shape. */
        readonly isSwept?: boolean;
    },
) => void;

/**
 * Returns a function that adds patches to the nose or the tail.
 *
 * The patches bend exactly where the shell mesh bends.
 */
export function createEndPatcher(
    surface: SurfaceBuilder,
    { endColumns, ends, getEndFolds, getEndHeight }: VehicleBodyShell,
    end: BodyEnd,
): EndPatcher {
    const columns: readonly number[] = endColumns[end];
    const width: number = columns[columns.length - 1];

    return (
        finish,
        [fromShare, toShare],
        [low, high],
        offset,
        { cut, isRaised = false, isSwept = false } = {},
    ) => {
        const from: number = fromShare * width;
        const to: number = toShare * width;
        const getHeight = (z: number, share: number): number => {
            const outer: number = Math.max(
                (Math.abs(z) / width - LAMP_SWEEP_START) /
                    (1 - LAMP_SWEEP_START),
                0,
            );
            const swept: number =
                isSwept && share > LAMP_BASE
                    ? LAMP_BASE + (share - LAMP_BASE) * (1 - 0.35 * outer)
                    : share;

            // Only the rounded corner of a lamp continues above the shoulder.
            const isCorner: boolean = Math.abs(z) > columns[0] + 0.001;

            return getEndHeight(
                end,
                z,
                isSwept && !isCorner ? Math.min(swept, 1) : swept,
            );
        };
        /** Grows from the cut of a corner to its full amount at the end. */
        const getCut = (z: number, amount: number = 0): number =>
            amount *
            Math.max((Math.abs(z) / to - CUT_START) / (1 - CUT_START), 0);
        const middle: number = (from + to) / 2;
        const corners: readonly number[] =
            cut === undefined ? [] : [-to * CUT_START, to * CUT_START];
        const inside: number[] = [
            ...columns.map((z) => -z),
            ...columns,
            ...corners,
        ].filter((z) => z > from + 0.0005 && z < to - 0.0005);
        addPatch(
            surface,
            {
                at: ends[end].at,
                outward: [
                    getEndDirection(end),
                    0.35,
                    Math.abs(middle) > width * 0.6 ? Math.sign(middle) : 0,
                ],
            },
            {
                finish,
                folds: (z) => getEndFolds(end, z),
                high: (z) => getHeight(z, high - getCut(z, cut?.high)),
                isMirrored: false,
                isRaised,
                low: (z) => getHeight(z, low + getCut(z, cut?.low)),
                offset,
                stations: [from, ...inside.sort((a, b) => a - b), to],
            },
        );
    };
}

/** Returns a sideways range on the left (-1) or the right (1) side. */
export function sideRange(
    side: number,
    inner: number,
    outer: number,
): readonly [from: number, to: number] {
    return side < 0 ? [-outer, -inner] : [inner, outer];
}
