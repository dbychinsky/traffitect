import type { RoadPoint } from '#/roads/model';
import {
    isFootprintPolygonOverlapping,
    createFootprintPolygon,
    type FootprintPolygon,
} from '#/traffic/vehicles/vehicleFootprint';
import { LARGEST_PASSENGER_CAR_DIMENSIONS } from '#/traffic/vehicles/vehicleTypes';

/**
 * Distance between sampled vehicle poses along a movement path.
 */
const POSE_SAMPLE_STEP: number = 0.1;
/**
 * Extra body size so near-touching movements still count as conflicting.
 */
const BODY_CLEARANCE_MARGIN: number = 0.02;
const GEOMETRY_EPSILON: number = 0.000001;
/**
 * Junction clearance is sized for the largest passenger car.
 * Larger vehicle categories, such as trucks and buses, are meant to be kept off
 * junctions this tight instead of widening clearance for every car.
 */
const MAXIMUM_BODY_LENGTH: number =
    LARGEST_PASSENGER_CAR_DIMENSIONS.length + BODY_CLEARANCE_MARGIN;
const MAXIMUM_BODY_WIDTH: number =
    LARGEST_PASSENGER_CAR_DIMENSIONS.width + BODY_CLEARANCE_MARGIN;
/**
 * Poses farther apart than the body diagonal cannot overlap.
 */
const BODY_DIAGONAL: number = Math.hypot(
    MAXIMUM_BODY_LENGTH,
    MAXIMUM_BODY_WIDTH,
);
const BODY_DIAGONAL_SQUARED: number = BODY_DIAGONAL * BODY_DIAGONAL;

/**
 * Describes one sampled vehicle body on a movement path.
 */
interface MovementBodyPose {
    readonly distance: number;
    /**
     * Precomputed once per pose, because each pose meets many other poses.
     */
    readonly polygon: FootprintPolygon;
    readonly position: RoadPoint;
}

/**
 * Contains the sampled vehicle bodies of one movement and their bounds.
 */
export interface MovementBody {
    readonly maxX: number;
    readonly maxZ: number;
    readonly minX: number;
    readonly minZ: number;
    readonly poses: readonly MovementBodyPose[];
}

/**
 * Describes the path distances where two movements can touch each other.
 */
export interface MovementBodyOverlap {
    readonly firstEnd: number;
    readonly firstStart: number;
    readonly secondEnd: number;
    readonly secondStart: number;
}

/**
 * Samples the bodies of the largest passenger car along a movement path.
 */
export function createMovementBody(path: readonly RoadPoint[]): MovementBody {
    const poses: readonly MovementBodyPose[] = sampleMovementBodyPoses(path);
    const xs: readonly number[] = poses.map((pose) => pose.position.x);
    const zs: readonly number[] = poses.map((pose) => pose.position.z);

    return {
        maxX: Math.max(...xs) + BODY_DIAGONAL,
        maxZ: Math.max(...zs) + BODY_DIAGONAL,
        minX: Math.min(...xs) - BODY_DIAGONAL,
        minZ: Math.min(...zs) - BODY_DIAGONAL,
        poses,
    };
}

/**
 * Finds where the bodies of the largest passenger car can overlap while driving
 * two movement paths.
 *
 * Lane-strip clearance alone misses tight turns, where a vehicle body swings
 * far beyond the path centerline.
 * Such movements never meet geometrically but still block each other
 * physically, so they must not be admitted together.
 */
export function findMovementBodyOverlap(
    firstBody: MovementBody,
    secondBody: MovementBody,
): MovementBodyOverlap | null {
    if (
        firstBody.maxX < secondBody.minX ||
        secondBody.maxX < firstBody.minX ||
        firstBody.maxZ < secondBody.minZ ||
        secondBody.maxZ < firstBody.minZ
    ) {
        return null;
    }

    let overlap: MovementBodyOverlap | null = null;

    for (const first of firstBody.poses) {
        for (const second of secondBody.poses) {
            const deltaX: number = first.position.x - second.position.x;
            const deltaZ: number = first.position.z - second.position.z;

            if (
                deltaX * deltaX + deltaZ * deltaZ > BODY_DIAGONAL_SQUARED ||
                !isFootprintPolygonOverlapping(first.polygon, second.polygon)
            ) {
                continue;
            }

            overlap =
                overlap === null
                    ? {
                          firstEnd: first.distance,
                          firstStart: first.distance,
                          secondEnd: second.distance,
                          secondStart: second.distance,
                      }
                    : {
                          firstEnd: Math.max(overlap.firstEnd, first.distance),
                          firstStart: Math.min(
                              overlap.firstStart,
                              first.distance,
                          ),
                          secondEnd: Math.max(
                              overlap.secondEnd,
                              second.distance,
                          ),
                          secondStart: Math.min(
                              overlap.secondStart,
                              second.distance,
                          ),
                      };
        }
    }

    return overlap;
}

function sampleMovementBodyPoses(
    points: readonly RoadPoint[],
): readonly MovementBodyPose[] {
    const poses: MovementBodyPose[] = [];
    let pathDistance: number = 0;

    for (let index: number = 1; index < points.length; index += 1) {
        const start: RoadPoint = points[index - 1];
        const end: RoadPoint = points[index];
        const length: number = Math.hypot(end.x - start.x, end.z - start.z);

        if (length <= GEOMETRY_EPSILON) {
            continue;
        }

        const headingRadians: number = Math.atan2(
            end.z - start.z,
            end.x - start.x,
        );
        const sampleCount: number = Math.max(
            1,
            Math.ceil(length / POSE_SAMPLE_STEP),
        );

        // The first pose of a segment repeats the last pose of the previous
        // one, so only the first segment samples its start point.
        for (
            let sample: number = poses.length === 0 ? 0 : 1;
            sample <= sampleCount;
            sample += 1
        ) {
            const progress: number = sample / sampleCount;
            const position: RoadPoint = {
                x: start.x + (end.x - start.x) * progress,
                z: start.z + (end.z - start.z) * progress,
            };

            poses.push({
                distance: pathDistance + length * progress,
                polygon: createFootprintPolygon({
                    headingRadians,
                    length: MAXIMUM_BODY_LENGTH,
                    position,
                    width: MAXIMUM_BODY_WIDTH,
                }),
                position,
            });
        }

        pathDistance += length;
    }

    return poses;
}
