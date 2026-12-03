import type { RoadPoint } from '#/roads/model';
import type { PhysicalLane } from '#/traffic/lanes/laneGraph';

/**
 * Unit direction of a lane centerline at one of its endpoints.
 */
export interface LaneTangent {
    readonly x: number;
    readonly z: number;
}

const DEGENERATE_TANGENT_EPSILON: number = 0.000001;

/**
 * Returns the unit travel direction at the lane end, or null when degenerate.
 */
export function getLaneEndTangent(lane: PhysicalLane): LaneTangent | null {
    return getLaneTangent(lane.centerline.at(-2), lane.centerline.at(-1));
}

/**
 * Returns the unit travel direction at the lane start, or null when degenerate.
 */
export function getLaneStartTangent(lane: PhysicalLane): LaneTangent | null {
    return getLaneTangent(lane.centerline[0], lane.centerline[1]);
}

function getLaneTangent(
    from: RoadPoint | undefined,
    to: RoadPoint | undefined,
): LaneTangent | null {
    if (from === undefined || to === undefined) {
        return null;
    }

    const x: number = to.x - from.x;
    const z: number = to.z - from.z;
    const length: number = Math.hypot(x, z);

    return length <= DEGENERATE_TANGENT_EPSILON || !Number.isFinite(length)
        ? null
        : { x: x / length, z: z / length };
}
