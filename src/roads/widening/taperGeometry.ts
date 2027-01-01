import type { PathRange } from '#/roads/roadGeometryTypes';

/** A shorter taper is a step. */
const MINIMUM_TAPER_LENGTH: number = 0.000001;

/** Returns the finished part of a taper at a distance along its path. */
export function getTaperProgressAt(
    { endDistance, startDistance }: PathRange,
    distance: number,
): number {
    return endDistance - startDistance <= MINIMUM_TAPER_LENGTH
        ? Number(distance >= startDistance)
        : getTaperProgress(
              (distance - startDistance) / (endDistance - startDistance),
          );
}

/**
 * Returns the finished part of the shift after a part of the length. Two equal
 * curves meet in the middle, as a curb does.
 */
function getTaperProgress(progress: number): number {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;

    return progress > 0.5
        ? 1 - 2 * (1 - progress) * (1 - progress)
        : 2 * progress * progress;
}

/** Returns the part of a reverse curve after which a part of its shift is done. */
export function getReverseCurvePosition(shift: number): number {
    return shift <= 0.5
        ? Math.sqrt(Math.max(0, shift) / 2)
        : 1 - Math.sqrt(Math.max(0, 1 - shift) / 2);
}
