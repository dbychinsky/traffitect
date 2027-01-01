import {
    getRoadProfileDescriptor,
    getTurnLaneProfileParts,
    type RoadPoint,
    type RoadProfileDefinition,
    type TurnLaneProfileParts,
} from '#/roads/model';
import type { PathRange, TurnLaneTransition } from '#/roads/roadGeometryTypes';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import { getTaperProgressAt } from '#/roads/widening/taperGeometry';

/*
 * In front of a turn lane, a road changes its width in two steps. First, both
 * directions move apart, which makes room for a left-turn lane. Then the turn
 * lanes open. All lines are described as the approaching drivers see them: from
 * the narrow road to the junction, with positive offsets on their right side.
 */

/** Describes a line that moves sideways in both steps of the transition. */
export interface TurnLaneLine {
    /** Sideways movement where the turn lanes open. */
    readonly opening: number;
    /** Offset on the narrow road. */
    readonly start: number;
}

/** Lengths of both steps and the place where the turn lanes are complete. */
interface TurnLaneTransitionPlan {
    readonly full: number;
    readonly isApproachForward: boolean;
    readonly openingLength: number;
    readonly shiftLength: number;
    readonly shiftWidth: number;
}

/**
 * Returns the turn lanes that open between two roads, or null when the join is
 * an ordinary change of the width.
 *
 * The profiles are read in the direction from the first road to the second one.
 */
export function findOpeningTurnLanes(
    profiles: readonly [RoadProfileDefinition, RoadProfileDefinition],
): (TurnLaneProfileParts & { readonly isApproachForward: boolean }) | null {
    for (const isApproachForward of [true, false]) {
        const [narrow, wide] = isApproachForward
            ? profiles
            : [profiles[1], profiles[0]];
        const parts: TurnLaneProfileParts | null =
            getTurnLaneProfileParts(wide);
        if (
            parts !== null &&
            parts.base === narrow &&
            (parts.direction === 'forward') === isApproachForward
        ) {
            return { ...parts, isApproachForward };
        }
    }

    return null;
}

/** Places both steps along the path of a join. */
export function createTurnLaneTransition({
    full,
    isApproachForward,
    openingLength,
    shiftLength,
    shiftWidth,
}: TurnLaneTransitionPlan): TurnLaneTransition {
    const sign: 1 | -1 = isApproachForward ? 1 : -1;
    const createRange = (near: number, far: number): PathRange => {
        const [first, second] = [full - sign * near, full - sign * far];

        return {
            endDistance: Math.max(first, second),
            startDistance: Math.min(first, second),
        };
    };

    return {
        isApproachForward,
        opening: createRange(0, openingLength),
        shift: createRange(openingLength, openingLength + shiftLength),
        shiftWidth,
    };
}

/** Returns the finished part of both steps at a distance along the path. */
export function getTurnLaneProgress(
    { isApproachForward, opening, shift }: TurnLaneTransition,
    distance: number,
): { readonly opening: number; readonly shift: number } {
    const getProgress = (range: PathRange): number => {
        const progress: number = getTaperProgressAt(range, distance);

        return isApproachForward ? progress : 1 - progress;
    };

    return { opening: getProgress(opening), shift: getProgress(shift) };
}

/**
 * Returns the offset of a line relative to the path of the join. A line on
 * either side of the centre line moves away from it in the first step.
 */
export function getTurnLaneLineOffset(
    transition: TurnLaneTransition,
    line: TurnLaneLine,
    side: 1 | -1,
    distance: number,
): number {
    const progress = getTurnLaneProgress(transition, distance);
    const offset: number =
        line.start +
        side * transition.shiftWidth * progress.shift +
        line.opening * progress.opening;

    return transition.isApproachForward ? offset : -offset;
}

/** Returns the offsets of a line at every point of a path. */
export function getTurnLaneLineOffsets(
    points: readonly RoadPoint[],
    transition: TurnLaneTransition,
    line: TurnLaneLine,
    side: 1 | -1,
): readonly number[] {
    let distance: number = 0;

    return points.map((point, index) => {
        if (index > 0) distance += calculateDistance(points[index - 1], point);

        return getTurnLaneLineOffset(transition, line, side, distance);
    });
}

/** Returns the left and the right edge of the pavement of such a join. */
export function getTurnLaneEdgeOffsets(
    points: readonly RoadPoint[],
    profiles: readonly [RoadProfileDefinition, RoadProfileDefinition],
    transition: TurnLaneTransition,
    inset: number = 0,
): { readonly left: readonly number[]; readonly right: readonly number[] } {
    const { isApproachForward } = transition;
    const turnLanes = findOpeningTurnLanes(profiles);
    const { laneWidth, rightPavementOffset } = getRoadProfileDescriptor(
        profiles[isApproachForward ? 0 : 1],
    );
    const edge: number = rightPavementOffset - inset;
    const near: readonly number[] = getTurnLaneLineOffsets(
        points,
        transition,
        {
            opening: turnLanes?.hasRight === true ? laneWidth : 0,
            start: edge,
        },
        1,
    );
    const far: readonly number[] = getTurnLaneLineOffsets(
        points,
        transition,
        { opening: 0, start: -edge },
        -1,
    );

    return isApproachForward
        ? { left: far, right: near }
        : { left: near, right: far };
}

/** Returns the line between both directions, beyond a left-turn lane. */
export function getTurnLaneCenterOffsets(
    points: readonly RoadPoint[],
    transition: TurnLaneTransition,
): readonly number[] {
    return getTurnLaneLineOffsets(
        points,
        transition,
        { opening: 0, start: 0 },
        -1,
    );
}
