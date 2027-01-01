import type { RoadPoint } from '#/roads/model';
import type { PathRange } from '#/roads/roadGeometryTypes';

/**
 * Names how a line moves sideways in a taper.
 *
 * - `straight`: a straight line whose two ends are rounded.
 * - `reverse-curve`: two equal curves that meet in the middle, as a curb does.
 */
export type TaperShape = 'reverse-curve' | 'straight';

/** Moves a line sideways between two stations along a road. */
export interface Taper {
    readonly length: number;
    /** Sideways movement. A positive value moves the line to the right. */
    readonly shift: number;
    readonly start: number;
    readonly shape: TaperShape;
}

/**
 * Describes a line beside the reference path of a road, such as a curb, a lane
 * line, or the path of a driver. The line is parallel to the path outside its
 * tapers.
 */
export interface OffsetLine {
    readonly offset: number;
    readonly tapers: readonly Taper[];
}

/** Share of a straight taper that each rounded end takes. */
const ROUNDED_END_SHARE: number = 0.15;
/** Distance between two points of a taper. */
const TAPER_STEP: number = 0.2;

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
              'reverse-curve',
              (distance - startDistance) / (endDistance - startDistance),
          );
}

/** Returns the finished part of the shift after a part of the length. */
export function getTaperProgress(shape: TaperShape, progress: number): number {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    // Both halves of a taper have the same shape.
    if (progress > 0.5) return 1 - getTaperProgress(shape, 1 - progress);
    if (shape === 'reverse-curve') return 2 * progress * progress;

    const slope: number = 1 / (1 - ROUNDED_END_SHARE);

    return progress < ROUNDED_END_SHARE
        ? (slope * progress * progress) / (2 * ROUNDED_END_SHARE)
        : slope * (progress - ROUNDED_END_SHARE / 2);
}

/** Returns the part of a reverse curve after which a part of its shift is done. */
export function getReverseCurvePosition(shift: number): number {
    return shift <= 0.5
        ? Math.sqrt(Math.max(0, shift) / 2)
        : 1 - Math.sqrt(Math.max(0, 1 - shift) / 2);
}

/** Returns the offset of a line at a station along the road. */
export function getLineOffset(
    { offset, tapers }: OffsetLine,
    station: number,
): number {
    return tapers.reduce(
        (sum, { length, shape, shift, start }) =>
            sum +
            shift *
                (length === 0
                    ? Number(station >= start)
                    : getTaperProgress(shape, (station - start) / length)),
        offset,
    );
}

/** Returns a parallel line. */
export function moveLine(line: OffsetLine, shift: number): OffsetLine {
    return { ...line, offset: line.offset + shift };
}

/** Lists the stations that show the shape of all lines in a part of a road. */
export function getTaperStations(
    lines: readonly OffsetLine[],
    start: number,
    end: number,
): readonly number[] {
    const stations: number[] = lines.flatMap(({ tapers }) =>
        tapers.flatMap((taper) => {
            const count: number = Math.ceil(taper.length / TAPER_STEP);

            return Array.from(
                { length: count + 1 },
                (_, index) =>
                    taper.start + (taper.length * index) / Math.max(count, 1),
            );
        }),
    );

    return [start, ...stations, end]
        .filter((station) => station >= start && station <= end)
        .sort((first, second) => first - second)
        .filter(
            (station, index, all) =>
                index === 0 || station - all[index - 1] > 0.001,
        );
}

/** Samples a line of a road that follows the x axis. */
export function sampleLine(
    line: OffsetLine,
    start: number,
    end: number,
): readonly RoadPoint[] {
    return getTaperStations([line], start, end).map((x) => ({
        x,
        z: getLineOffset(line, x),
    }));
}

/** Samples a line of a road that follows the x axis at even distances. */
export function sampleLineEvenly(
    line: OffsetLine,
    start: number,
    end: number,
    step: number,
): readonly RoadPoint[] {
    return Array.from(
        { length: Math.floor((end - start) / step) + 1 },
        (_, index) => {
            const x: number = start + index * step;

            return { x, z: getLineOffset(line, x) };
        },
    );
}
