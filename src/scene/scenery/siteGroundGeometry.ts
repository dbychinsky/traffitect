import type { BufferGeometry } from 'three';
import { block } from '#/scene/models/modelParts';
import { flat } from '#/scene/scenery/groundGeometry';
import type { SiteArea, SiteGround } from '#/scenery/siteArea';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The ground of a site lies directly on the meadow of the map. Only asphalt and
 * paving are part of a model, never grass: the common ground shows through
 * wherever a site is not in use, also on the islands of a parking.
 */

type Parts = readonly BufferGeometry[];

const CURB_WIDTH: number = 0.06;
const CURB_HEIGHT: number = 0.07;
/** Distance behind an edge at which the neighbouring surface is looked up. */
const PROBE_DISTANCE: number = 0.01;
/** Shorter remains of an edge come from areas that nearly meet. */
const MINIMUM_CURB_LENGTH: number = 0.03;
const BED_HEIGHT: number = 0.075;

/** Creates the asphalt of a site. */
export function createSiteAsphalt({ asphalt }: SiteGround): Parts {
    return asphalt.map(({ back, front, left, right }) =>
        flat(
            sceneColors.sceneryLot,
            [right - left, back - front],
            [(left + right) / 2, (front + back) / 2],
        ),
    );
}

/** A curb along one axis, centred on the edge of the asphalt. */
export interface CurbRun {
    readonly axis: 'x' | 'z';
    readonly end: number;
    /** Position of the edge on the other axis. */
    readonly offset: number;
    readonly start: number;
}

/**
 * Finds the edges of the asphalt that need a curb. An edge stays open where the
 * asphalt continues, at a walk or a building, and at an entrance.
 */
export function findCurbRuns({
    asphalt,
    covered,
    entrances,
}: SiteGround): readonly CurbRun[] {
    const neighbours: readonly SiteArea[] = [
        ...asphalt,
        ...covered,
        ...entrances,
    ];

    return asphalt.flatMap((area) =>
        (
            [
                ['x', area.front, -1, area.left, area.right],
                ['x', area.back, 1, area.left, area.right],
                ['z', area.left, -1, area.front, area.back],
                ['z', area.right, 1, area.front, area.back],
            ] as const
        ).flatMap(([axis, offset, direction, start, end]) => {
            const probe: number = offset + direction * PROBE_DISTANCE;
            const gaps = neighbours
                .map((other) =>
                    axis === 'x'
                        ? {
                              across: [other.front, other.back] as const,
                              along: [other.left, other.right] as const,
                          }
                        : {
                              across: [other.left, other.right] as const,
                              along: [other.front, other.back] as const,
                          },
                )
                .filter(
                    ({ across: [from, to] }) => probe >= from && probe <= to,
                )
                .map(({ along }) => along);

            return subtractRanges([start, end], gaps).map(([from, to]) => ({
                axis,
                end: to,
                offset,
                start: from,
            }));
        }),
    );
}

/** Creates the curbs between the asphalt of a site and open ground. */
export function createSiteCurbs(ground: SiteGround): Parts {
    return findCurbRuns(ground).map(({ axis, end, offset, start }) => {
        // Two curbs overlap at a corner, which closes it.
        const length: number = end - start + CURB_WIDTH;
        const middle: number = (start + end) / 2;

        return axis === 'x'
            ? block(
                  sceneColors.roadCurbTop,
                  [length, CURB_HEIGHT, CURB_WIDTH],
                  [middle, CURB_HEIGHT / 2, offset],
              )
            : block(
                  sceneColors.roadCurbTop,
                  [CURB_WIDTH, CURB_HEIGHT, length],
                  [offset, CURB_HEIGHT / 2, middle],
              );
    });
}

/** Creates a bed of soil within a curb for plants on a paved area. */
export function createPlantingBed({
    back,
    front,
    left,
    right,
}: SiteArea): Parts {
    const width: number = right - left;
    const depth: number = back - front;
    const x: number = (left + right) / 2;
    const z: number = (front + back) / 2;

    return [
        block(
            sceneColors.roadCurbTop,
            [width, BED_HEIGHT, depth],
            [x, BED_HEIGHT / 2, z],
        ),
        block(
            sceneColors.scenerySoil,
            [width - 0.07, 0.03, depth - 0.07],
            [x, BED_HEIGHT - 0.004, z],
        ),
    ];
}

type Range = readonly [start: number, end: number];

function subtractRanges(
    range: Range,
    gaps: readonly Range[],
): readonly Range[] {
    return gaps
        .reduce<readonly Range[]>(
            (ranges, [gapStart, gapEnd]) =>
                ranges.flatMap(([start, end]): readonly Range[] =>
                    gapEnd <= start || gapStart >= end
                        ? [[start, end]]
                        : [
                              [start, gapStart],
                              [gapEnd, end],
                          ],
                ),
            [range],
        )
        .filter(([start, end]) => end - start > MINIMUM_CURB_LENGTH);
}
