import {
    isHighwayProfile,
    type RoadProfileDefinition,
    type RoadSegmentId,
} from '#/roads/model';
import type { RoadNetwork, RoadSegment } from '#/roads/network';

/**
 * Lists the sidewalks that both sides of a road can have.
 *
 * - `none`: the asphalt meets the landscape.
 * - `residential`: a curb and a lawn separate the sidewalk from the asphalt.
 * - `urban`: the sidewalk lies directly beside the asphalt.
 */
export const SIDEWALK_TYPES = ['none', 'urban', 'residential'] as const;

export type SidewalkType = (typeof SIDEWALK_TYPES)[number];

/** Sidewalk of a road that does not name one, as in older map files. */
export const DEFAULT_SIDEWALK_TYPE: SidewalkType = 'urban';

/** Width of a sidewalk without its curb and lawn. */
export const SIDEWALK_WIDTH: number = 0.325;
/** Width of the curb between the asphalt and the lawn. */
export const RESIDENTIAL_CURB_WIDTH: number = 0.08;
/**
 * Width of the lawn between the curb and a residential sidewalk.
 *
 * It is about 2.3 metres wide, which leaves room for street trees and lamps.
 */
export const RESIDENTIAL_LAWN_WIDTH: number = 0.39;
/** Distance from the asphalt to the near edge of a residential sidewalk. */
export const RESIDENTIAL_SIDEWALK_OFFSET: number =
    RESIDENTIAL_CURB_WIDTH + RESIDENTIAL_LAWN_WIDTH;

/**
 * Width of the land that a road needs beside its asphalt.
 *
 * A road without a sidewalk keeps the room for one, so a player can add it.
 */
export const ROADSIDE_WIDTHS: Readonly<Record<SidewalkType, number>> =
    Object.freeze({
        none: SIDEWALK_WIDTH,
        residential: RESIDENTIAL_SIDEWALK_OFFSET + SIDEWALK_WIDTH,
        urban: SIDEWALK_WIDTH,
    });

/** Returns whether a value names a sidewalk type. */
export function isSidewalkType(value: unknown): value is SidewalkType {
    return SIDEWALK_TYPES.some((type) => type === value);
}

/** Returns whether a road can have a sidewalk. A highway never has one. */
export function supportsSidewalk(profile: RoadProfileDefinition): boolean {
    return !isHighwayProfile(profile);
}

/** Returns the sidewalk that a road really has. */
export function getRoadSidewalkType({
    profile,
    sidewalkType,
}: {
    readonly profile: RoadProfileDefinition;
    readonly sidewalkType?: SidewalkType;
}): SidewalkType {
    return supportsSidewalk(profile)
        ? (sidewalkType ?? DEFAULT_SIDEWALK_TYPE)
        : 'none';
}

/** Returns the stored form of a sidewalk type. The default is not stored. */
export function getSidewalkTypeData(
    type: SidewalkType | undefined,
): Pick<RoadSegment, 'sidewalkType'> {
    return type === undefined || type === DEFAULT_SIDEWALK_TYPE
        ? {}
        : { sidewalkType: type };
}

/**
 * Sets the sidewalk on both sides of one road.
 *
 * Nodes, profiles, and segment IDs stay the same, so lanes and routes do not
 * change. Returns the same network when the sidewalk does not change.
 */
export function setRoadSidewalkType(
    network: RoadNetwork,
    segmentId: RoadSegmentId,
    type: SidewalkType,
): RoadNetwork {
    const segment: RoadSegment | undefined = network.segments.find(
        ({ id }) => id === segmentId,
    );
    if (
        segment === undefined ||
        !supportsSidewalk(segment.profile) ||
        getRoadSidewalkType(segment) === type
    ) {
        return network;
    }

    const changed: RoadSegment & { sidewalkType?: SidewalkType } = {
        ...segment,
        ...getSidewalkTypeData(type),
    };
    if (type === DEFAULT_SIDEWALK_TYPE) delete changed.sidewalkType;

    return {
        ...network,
        segments: network.segments.map((candidate) =>
            candidate.id === segmentId ? changed : candidate,
        ),
    };
}

/**
 * Returns the sidewalk of a place that two roads share, such as a corner.
 *
 * The sidewalk beside the asphalt has priority, and a road without a sidewalk
 * does not interrupt the sidewalk of the other road.
 */
export function getSharedSidewalkType(
    types: readonly SidewalkType[],
): SidewalkType {
    if (types.includes('urban')) return 'urban';

    return types.includes('residential') ? 'residential' : 'none';
}
