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

/** Contains the lines and the painted island in front of the turn lanes. */
export interface TurnLaneMarkings {
    /** Outline of the island that leads traffic around a left-turn lane. */
    readonly island: readonly RoadPoint[] | null;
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
    if (turnLanes === null) return { island: null, lines: [] };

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
    const islandEdge: readonly RoadPoint[] | null = turnLanes.hasLeft
        ? createPath({ opening: -laneWidth, start: 0 }, 1)
        : null;

    return {
        island:
            islandEdge === null
                ? null
                : [...center, ...[...islandEdge].reverse()],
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
                      createDottedLine('left-turn', 0),
                  ]),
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
