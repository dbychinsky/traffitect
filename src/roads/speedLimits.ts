import {
    getBaseRoadProfile,
    type BaseRoadProfile,
    type RoadSegmentId,
} from '#/roads/model';
import type { RoadNetwork, RoadSegment } from '#/roads/network';

const MINIMUM_SPEED_LIMIT: number = 15;
const MAXIMUM_SPEED_LIMIT: number = 70;
/** US limits are posted in multiples of five miles per hour. */
const SPEED_LIMIT_STEP: number = 5;

/** Lists the speed limits that a road can have, in miles per hour. */
export const SPEED_LIMITS: readonly number[] = Object.freeze(
    Array.from(
        {
            length:
                (MAXIMUM_SPEED_LIMIT - MINIMUM_SPEED_LIMIT) / SPEED_LIMIT_STEP +
                1,
        },
        (_, index) => MINIMUM_SPEED_LIMIT + index * SPEED_LIMIT_STEP,
    ),
);

/**
 * Speed limit of each road profile in miles per hour.
 *
 * 25 mph for local streets and 55 mph for highways are common US statutory
 * limits. 35 mph for main streets is a value of this game between them.
 */
export const DEFAULT_SPEED_LIMITS: Readonly<Record<BaseRoadProfile, number>> =
    Object.freeze({
        'asymmetric-1-forward-2-backward': 35,
        'asymmetric-2-forward-1-backward': 35,
        'asymmetric-2-forward-3-backward': 35,
        'asymmetric-3-forward-2-backward': 35,
        'four-lane': 35,
        highway: 55,
        'one-way-four-lane': 35,
        'one-way-one-lane': 25,
        'one-way-two-lane': 35,
        'two-lane': 25,
    });

/** Returns whether a value is a speed limit that a road can have. */
export function isSpeedLimit(value: unknown): value is number {
    return typeof value === 'number' && SPEED_LIMITS.includes(value);
}

/** Returns the effective speed limit of a road in miles per hour. */
export function getRoadSpeedLimit({
    profile,
    speedLimit,
}: Pick<RoadSegment, 'profile' | 'speedLimit'>): number {
    return speedLimit ?? DEFAULT_SPEED_LIMITS[getBaseRoadProfile(profile)];
}

/**
 * Sets the speed limit of one road. Null restores the limit of its profile.
 *
 * Returns the same network when the effective limit does not change.
 */
export function setRoadSpeedLimit(
    network: RoadNetwork,
    segmentId: RoadSegmentId,
    speedLimit: number | null,
): RoadNetwork {
    const segment: RoadSegment | undefined = network.segments.find(
        ({ id }) => id === segmentId,
    );
    if (
        segment === undefined ||
        (speedLimit !== null && !isSpeedLimit(speedLimit))
    ) {
        return network;
    }

    const defaultLimit: number =
        DEFAULT_SPEED_LIMITS[getBaseRoadProfile(segment.profile)];
    const nextLimit: number = speedLimit ?? defaultLimit;
    if (nextLimit === getRoadSpeedLimit(segment)) return network;

    // The limit of the profile is not stored, like in older map files.
    const changed: RoadSegment & { speedLimit?: number } = {
        ...segment,
        speedLimit: nextLimit,
    };
    if (nextLimit === defaultLimit) delete changed.speedLimit;

    return {
        ...network,
        segments: network.segments.map((candidate) =>
            candidate.id === segmentId ? changed : candidate,
        ),
    };
}
