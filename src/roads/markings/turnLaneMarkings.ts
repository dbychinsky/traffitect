import {
    getRoadProfileDescriptor,
    getRoadProfileLaneCount,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import type { TurnLaneTransition } from '#/roads/roadGeometryTypes';
import { offsetRoadPath } from '#/roads/markings/roadMarkingPathGeometry';
import { calculatePathOffsetPoint, trimRoadPath } from '#/roads/roadGeometry';
import {
    calculateRoadPathLength,
    calculateUnitDirection,
    interpolateNumber,
} from '#/roads/roadNetworkPrimitives';
import {
    findOpeningTurnLanes,
    getTurnLaneLineOffsets,
    type TurnLaneLine,
} from '#/roads/widening/turnLaneTransition';

/** Share of the opening without a lane line, where the turn lane is narrow. */
const UNMARKED_OPENING_SHARE: number = 1 / 3;

/** Describes one line in front of the turn lanes. */
export interface TurnLaneMarkingLine {
    readonly id: string;
    readonly pattern: 'dashed' | 'dotted' | 'double-solid';
    readonly points: readonly RoadPoint[];
}

/** Describes the lines across an island, which adjoining islands share. */
export interface IslandAxis {
    readonly direction: RoadPoint;
    readonly origin: RoadPoint;
}

/** Returns the axis of an island at one end of a path. */
export function getIslandAxis(
    path: readonly RoadPoint[],
    end: 'end' | 'start',
): IslandAxis {
    const last: number = path.length - 1;
    const [from, to] = end === 'start' ? [0, 1] : [last - 1, last];

    return {
        direction: calculateUnitDirection(path[from], path[to]),
        origin: path[end === 'start' ? from : to],
    };
}

/** Contains the lines and the painted island in front of the turn lanes. */
export interface TurnLaneMarkings {
    /** Outline of the island that leads traffic around a left-turn lane. */
    readonly island: readonly RoadPoint[] | null;
    /** Place where the island continues on the next road, if it does. */
    readonly islandAxis: IslandAxis | null;
    readonly lines: readonly TurnLaneMarkingLine[];
}

/**
 * Creates the lines between a narrow road and its turn lanes, except for the
 * road edges.
 */
export function createTurnLaneMarkings(
    path: readonly RoadPoint[],
    profiles: readonly [RoadProfile, RoadProfile],
    transition: TurnLaneTransition,
): TurnLaneMarkings {
    const turnLanes = findOpeningTurnLanes(profiles);
    if (turnLanes === null)
        return { island: null, islandAxis: null, lines: [] };

    const { isApproachForward, opening, shiftWidth } = transition;
    const { laneWidth } = getRoadProfileDescriptor(turnLanes.base);
    const laneCount: number = getRoadProfileLaneCount(
        turnLanes.base,
        'forward',
    );
    const createPath = (
        line: TurnLaneLine,
        side: 1 | -1,
    ): readonly RoadPoint[] => {
        const offsets = getTurnLaneLineOffsets(path, transition, line, side);

        return path.map((_, index) =>
            calculatePathOffsetPoint(path, index, offsets[index]),
        );
    };
    const openPoint: number = interpolateNumber(
        opening.startDistance,
        opening.endDistance,
        isApproachForward ? UNMARKED_OPENING_SHARE : 1 - UNMARKED_OPENING_SHARE,
    );
    const [from, to] = isApproachForward
        ? [openPoint, opening.endDistance]
        : [opening.startDistance, openPoint];
    const openingPath: readonly RoadPoint[] = trimRoadPath(
        path,
        from,
        calculateRoadPathLength(path) - to,
    );
    /** Separates an opening turn lane from the lane beside it. */
    const createDottedLine = (
        id: string,
        offset: number,
    ): TurnLaneMarkingLine => ({
        id,
        pattern: 'dotted',
        points: offsetRoadPath(
            openingPath,
            (isApproachForward ? 1 : -1) * (offset + shiftWidth),
        ),
    });
    const center: readonly RoadPoint[] = createPath(
        { opening: 0, start: 0 },
        -1,
    );
    const islandEdge: readonly RoadPoint[] | null =
        turnLanes.hasLeft || turnLanes.hasMedian
            ? createPath(
                  { opening: turnLanes.hasLeft ? -laneWidth : 0, start: 0 },
                  1,
              )
            : null;

    return {
        island:
            islandEdge === null
                ? null
                : [...center, ...[...islandEdge].reverse()],
        islandAxis: turnLanes.hasMedian
            ? // The join overlaps the road, so the trimmed path ends where it does.
              getIslandAxis(
                  trimRoadPath(
                      path,
                      isApproachForward ? 0 : opening.startDistance,
                      isApproachForward
                          ? calculateRoadPathLength(path) - opening.endDistance
                          : 0,
                  ),
                  isApproachForward ? 'end' : 'start',
              )
            : null,
        lines: [
            { id: 'centre', pattern: 'double-solid', points: center },
            ...(islandEdge === null
                ? []
                : [
                      {
                          id: 'island',
                          pattern: 'double-solid' as const,
                          points: islandEdge,
                      },
                  ]),
            ...(turnLanes.hasLeft ? [createDottedLine('left-turn', 0)] : []),
            ...(turnLanes.hasRight
                ? [createDottedLine('right-turn', laneCount * laneWidth)]
                : []),
            ...([1, -1] as const).flatMap((side) =>
                Array.from({ length: laneCount - 1 }, (_, index) => ({
                    id: `lane:${side}:${index}`,
                    pattern: 'dashed' as const,
                    points: createPath(
                        { opening: 0, start: side * (index + 1) * laneWidth },
                        side,
                    ),
                })),
            ),
        ],
    };
}
