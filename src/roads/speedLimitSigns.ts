import type { TrafficSignStandardId } from '#/config/regions/trafficSignPresentation';
import { getRoadPathPose } from '#/roads/markings/roadMarkingPathGeometry';
import {
    getRoadProfileDescriptor,
    isHighwayProfile,
    type RoadNodeId,
    type RoadPoint,
    type RoadProfile,
    type RoadSegmentId,
} from '#/roads/model';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import type { RoadRenderLayout, RoadRenderSection } from '#/roads/roadGeometry';
import {
    calculateDistance,
    calculateRoadPathLength,
    offsetPoint,
} from '#/roads/roadNetworkPrimitives';
import { doesCircleIntersectRenderedPavement } from '#/roads/roadPavement';
import { getRoadSpeedLimit } from '#/roads/speedLimits';

/** Names the three R2-1 sizes of the MUTCD, from the smallest. */
export type SpeedLimitSignSize = 'freeway' | 'multi-lane' | 'single-lane';

/** Describes one R2-1 sign, which faces the traffic of one direction. */
export interface SpeedLimitSign {
    /** Travel direction of the traffic that reads the sign. */
    readonly headingRadians: number;
    readonly id: string;
    readonly position: RoadPoint;
    readonly segmentId: RoadSegmentId;
    readonly size: SpeedLimitSignSize;
    /** Posted limit in miles per hour. */
    readonly speedLimit: number;
}

/** Distance from the start of a road to its sign. */
const SIGN_DISTANCE: number = 1.4;
const SIGN_DISTANCE_STEP: number = 0.4;
/** A sign behind a crossing stands clear of its crosswalks and turning cars. */
const JUNCTION_SIGN_DISTANCE: number = 5;
/** Free road behind a sign, so it does not stand at the next stop line. */
const SIGN_END_CLEARANCE: number = 1.2;
/** Distance between the pavement and the post, in the middle of a sidewalk. */
const SIGN_LATERAL_OFFSET: number = 0.2;
const SIGN_PAVEMENT_CLEARANCE: number = 0.1;
/** Free space around a sign, wide enough for a driveway. */
const SIGN_SPACING: number = 0.75;

/**
 * Places the speed limit signs of a network by the US rules.
 *
 * A sign stands on the right, where a road starts or where its limit differs
 * from the limit of a road that leads traffic to it. Streets with one common
 * limit therefore need no sign at each junction. The signs are derived state
 * and are not saved. A road that is too short for a sign has none.
 */
export function buildSpeedLimitSigns(
    network: RoadNetwork,
    layout: RoadRenderLayout,
    standardId: TrafficSignStandardId,
    obstaclePositions: readonly RoadPoint[] = [],
): readonly SpeedLimitSign[] {
    if (standardId !== 'US') return [];

    const occupied: RoadPoint[] = [...obstaclePositions];
    const roadsByNodeId: ReadonlyMap<RoadNodeId, readonly RoadSegment[]> =
        groupRoadsByNode(network);
    const sections: ReadonlyMap<RoadSegmentId, RoadRenderSection> = new Map(
        layout.sections.map((section) => [section.id, section]),
    );
    const signs: SpeedLimitSign[] = [];

    for (const segment of network.segments) {
        const section: RoadRenderSection | undefined = sections.get(segment.id);
        if (section === undefined || segment.isTurningCircle) continue;

        const { backwardLaneCount } = getRoadProfileDescriptor(segment.profile);
        for (const direction of backwardLaneCount === 0
            ? (['forward'] as const)
            : (['forward', 'backward'] as const)) {
            const startNodeId: RoadNodeId =
                direction === 'forward'
                    ? segment.startNodeId
                    : segment.endNodeId;
            const roadsAtStart: readonly RoadSegment[] =
                roadsByNodeId.get(startNodeId) ?? [];
            if (!needsSign(segment, roadsAtStart)) continue;

            const pose = findSignPose(
                section,
                direction,
                layout,
                occupied,
                roadsAtStart.length > 2
                    ? JUNCTION_SIGN_DISTANCE
                    : SIGN_DISTANCE,
            );
            if (pose === null) continue;

            occupied.push(pose.position);
            signs.push({
                ...pose,
                id: `speed-limit:${segment.id}:${direction}`,
                segmentId: segment.id,
                size: getSignSize(segment.profile),
                speedLimit: getRoadSpeedLimit(segment),
            });
        }
    }

    return signs;
}

function groupRoadsByNode({
    segments,
}: RoadNetwork): ReadonlyMap<RoadNodeId, readonly RoadSegment[]> {
    const roads: Map<RoadNodeId, RoadSegment[]> = new Map();
    for (const segment of segments) {
        for (const nodeId of [segment.startNodeId, segment.endNodeId]) {
            const group: RoadSegment[] = roads.get(nodeId) ?? [];
            group.push(segment);
            roads.set(nodeId, group);
        }
    }

    return roads;
}

function needsSign(
    segment: RoadSegment,
    roadsAtStart: readonly RoadSegment[],
): boolean {
    const speedLimit: number = getRoadSpeedLimit(segment);

    return (
        roadsAtStart.length === 1 ||
        roadsAtStart.some((road) => getRoadSpeedLimit(road) !== speedLimit)
    );
}

function findSignPose(
    { pathPoints, profile }: RoadRenderSection,
    direction: 'backward' | 'forward',
    layout: RoadRenderLayout,
    occupied: readonly RoadPoint[],
    preferredDistance: number,
): Pick<SpeedLimitSign, 'headingRadians' | 'position'> | null {
    const path: readonly RoadPoint[] =
        direction === 'forward' ? pathPoints : [...pathPoints].reverse();
    const { leftPavementOffset, rightPavementOffset } =
        getRoadProfileDescriptor(profile);
    const offset: number =
        (direction === 'forward' ? rightPavementOffset : leftPavementOffset) +
        SIGN_LATERAL_OFFSET;
    const length: number = calculateRoadPathLength(path);

    // A short road still gets its sign, closer to its start.
    const firstDistance: number = Math.max(
        SIGN_DISTANCE,
        Math.min(preferredDistance, length - SIGN_END_CLEARANCE),
    );

    for (
        let distance: number = firstDistance;
        distance <= length - SIGN_END_CLEARANCE;
        distance += SIGN_DISTANCE_STEP
    ) {
        const pose = getRoadPathPose(path, distance / length);
        if (pose === null) return null;

        const position: RoadPoint = offsetPoint(
            pose.point,
            { x: -pose.direction.z, z: pose.direction.x },
            offset,
        );
        if (
            occupied.every(
                (other) => calculateDistance(other, position) >= SIGN_SPACING,
            ) &&
            !doesCircleIntersectRenderedPavement(
                layout,
                position,
                SIGN_PAVEMENT_CLEARANCE,
            )
        ) {
            return {
                headingRadians: Math.atan2(pose.direction.z, pose.direction.x),
                position,
            };
        }
    }

    return null;
}

function getSignSize(profile: RoadProfile): SpeedLimitSignSize {
    if (isHighwayProfile(profile)) return 'freeway';

    const { backwardLaneCount, forwardLaneCount } =
        getRoadProfileDescriptor(profile);

    return Math.max(backwardLaneCount, forwardLaneCount) > 1
        ? 'multi-lane'
        : 'single-lane';
}
