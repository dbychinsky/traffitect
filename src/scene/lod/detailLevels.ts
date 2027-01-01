/**
 * Names the amount of detail: 0 is the complete model, 1 has no small parts,
 * and 2 keeps only the silhouette and the main colours.
 */
export type DetailLevel = 0 | 1 | 2;

/**
 * Contains the scale on the screen, in pixels per scene unit, below which a
 * model changes to level 1 and to level 2.
 *
 * All models share one scale. The limit therefore tells how many pixels a
 * detail of a known size covers, for a small house and for a large factory.
 */
export type DetailLimits = readonly [reduced: number, minimal: number];

/** At these limits, a part that disappears is at most two pixels thick. */
export const MODEL_DETAIL_LIMITS: DetailLimits = [27, 15];

/** Vehicles are smaller and have finer details than all other models. */
export const VEHICLE_DETAIL_LIMITS: DetailLimits = [64, 21];

/**
 * The cards of leaves cover each other, so simpler plants save more than
 * triangles. A tree is about 50 pixels high at the first limit.
 */
export const PLANT_DETAIL_LIMITS: DetailLimits = [64, 28];

/** Size on the screen in pixels below which an object is not drawn. */
export const MINIMUM_OBJECT_PIXELS: number = 2.5;

/** Size on the screen in pixels below which an object casts no shadow. */
export const MINIMUM_SHADOW_PIXELS: number = 6;

/**
 * Share of a limit that the scale has to cross before anything changes. It
 * stops an object at a limit from changing back and forth.
 */
export const DETAIL_HYSTERESIS: number = 0.1;

/**
 * Returns the detail level for a scale on the screen.
 *
 * `current` is the level in the previous frame, or null for a new object.
 */
export function selectDetailLevel(
    pixelsPerUnit: number,
    limits: DetailLimits,
    current: DetailLevel | null,
): DetailLevel {
    const isBelow = (index: 0 | 1): boolean =>
        isBelowLimit(
            pixelsPerUnit,
            limits[index],
            current === null ? null : current > index,
        );
    if (isBelow(1)) return 2;

    return isBelow(0) ? 1 : 0;
}

/**
 * Returns whether a value is below a limit, with a margin in favour of the
 * previous answer. `wasBelow` is null when there is no previous answer.
 */
export function isBelowLimit(
    value: number,
    limit: number,
    wasBelow: boolean | null,
): boolean {
    if (wasBelow === null) return value < limit;

    return (
        value <
        limit * (wasBelow ? 1 + DETAIL_HYSTERESIS : 1 - DETAIL_HYSTERESIS)
    );
}
