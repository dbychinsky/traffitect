import {
    getRoadProfileLaneCount,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import {
    createDirectionLaneId,
    createRoadDirectionId,
} from '#/traffic/analytics/directionFlow';
import type { TrafficElementReference } from '#/traffic/analytics/trafficMetrics';

/** Compass names clockwise from the top of the initial map view. */
const COMPASS_NAMES: readonly string[] = [
    'Northbound',
    'Northeastbound',
    'Eastbound',
    'Southeastbound',
    'Southbound',
    'Southwestbound',
    'Westbound',
    'Northwestbound',
];

/**
 * Describes one part of a road that the player can inspect.
 */
export interface RoadStatisticsScope {
    readonly element: TrafficElementReference;
    readonly isLane: boolean;
    readonly label: string;
}

/**
 * Lists a road, its travel directions, and the lanes of each direction.
 *
 * Lanes count from the outer edge. A direction with one lane has no separate
 * lane entry, because both would show the same traffic.
 */
export function createRoadStatisticsScopes(
    segmentId: string,
    profile: RoadProfile,
    [start, end]: readonly [RoadPoint, RoadPoint],
): readonly RoadStatisticsScope[] {
    return [
        {
            element: { id: segmentId, kind: 'segments' },
            isLane: false,
            label: 'Whole road',
        },
        ...(['forward', 'backward'] as const).flatMap((direction) => {
            const laneCount: number = getRoadProfileLaneCount(
                profile,
                direction,
            );
            if (laneCount === 0) return [];

            const directionId = createRoadDirectionId(segmentId, direction);
            const label: string =
                direction === 'forward'
                    ? getCompassName(start, end)
                    : getCompassName(end, start);
            return [
                {
                    element: { id: directionId, kind: 'directions' as const },
                    isLane: false,
                    label,
                },
                ...Array.from(
                    { length: laneCount > 1 ? laneCount : 0 },
                    (_, index) => ({
                        element: {
                            id: createDirectionLaneId(directionId, index),
                            kind: 'lanes' as const,
                        },
                        isLane: true,
                        label: `Lane ${index + 1}${getLanePosition(index, laneCount)}`,
                    }),
                ),
            ];
        }),
    ];
}

/**
 * Names the direction from one point to another; the map top is north.
 */
function getCompassName(from: RoadPoint, to: RoadPoint): string {
    const turns: number =
        Math.atan2(to.x - from.x, from.z - to.z) / (2 * Math.PI);
    const index: number = Math.round(turns * COMPASS_NAMES.length);

    return COMPASS_NAMES[(index + COMPASS_NAMES.length) % COMPASS_NAMES.length];
}

function getLanePosition(index: number, laneCount: number): string {
    if (index === 0) return ' (outer)';
    return index === laneCount - 1 ? ' (inner)' : '';
}
