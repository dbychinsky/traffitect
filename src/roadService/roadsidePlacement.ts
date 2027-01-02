import { getRoadMaximumPavementOffset, type RoadPoint } from '#/roads/model';
import {
    findNearestRoadSegment,
    findRoadDirectionAtHit,
    type RoadNetwork,
    type RoadSegment,
    type RoadSegmentHit,
} from '#/roads/network';
import {
    createRoadRenderLayout,
    type RoadRenderLayout,
} from '#/roads/roadGeometry';
import { normalizeAngle } from '#/roads/roadNetworkPrimitives';
import { isRoadsideNear } from '#/roads/roadsideClearance';
import { getRoadSidewalkType, ROADSIDE_WIDTHS } from '#/roads/sidewalkTypes';
import {
    toMapPoint,
    type MapFootprint,
    type MapPose,
} from '#/roadService/mapPose';

/** Keeps a small gap between objects and the sidewalk. */
const ROADSIDE_GAP: number = 0.125;
const ROADSIDE_GAP_TOLERANCE: number = 0.05;
const CLEARANCE_SAMPLE_STEP: number = 0.5;
/** Distance from a road edge within which a proposal aligns with the road. */
const ALIGNMENT_DISTANCE: number = 6;
const SETBACK_STEP: number = 0.2;
const MAXIMUM_SETBACK_STEPS: number = 10;

const layouts: WeakMap<RoadNetwork, RoadRenderLayout> = new WeakMap();

/**
 * Returns the cached pavement of a road network.
 */
export function getRoadLayout(network: RoadNetwork): RoadRenderLayout {
    const existing: RoadRenderLayout | undefined = layouts.get(network);
    if (existing !== undefined) return existing;

    const layout: RoadRenderLayout = createRoadRenderLayout(network);
    layouts.set(network, layout);

    return layout;
}

/**
 * Returns whether a shape lies completely inside the square build area.
 */
export function isInsideBuildArea(
    shape: readonly RoadPoint[],
    halfAreaSize: number,
): boolean {
    return shape.every(
        ({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) <= halfAreaSize,
    );
}

/**
 * Turns the front of an object to the nearest road and moves it off the
 * pavement and the sidewalk. Its rotation is added to that direction.
 *
 * With `roadside` it always lies directly beside the road. Returns null when no
 * road is near.
 */
export function alignWithRoad(
    network: RoadNetwork,
    proposal: MapPose,
    footprint: MapFootprint,
    position: 'pointer' | 'roadside' = 'pointer',
): MapPose | null {
    const hit: RoadSegmentHit | null = findNearestRoadSegment(
        network,
        proposal.position,
        ALIGNMENT_DISTANCE,
    );
    const roadAngle: number | null =
        hit === null ? null : findRoadDirectionAtHit(network, hit);
    const road: RoadSegment | undefined = network.segments.find(
        (segment) => segment.id === hit?.segmentId,
    );
    if (hit === null || roadAngle === null || road === undefined) {
        return null;
    }

    const normal: RoadPoint = {
        x: -Math.sin(roadAngle),
        z: Math.cos(roadAngle),
    };
    const pointerOffset: number =
        (proposal.position.x - hit.point.x) * normal.x +
        (proposal.position.z - hit.point.z) * normal.z;
    const side: number = pointerOffset < 0 ? -1 : 1;
    const away: RoadPoint = { x: normal.x * side, z: normal.z * side };
    const offset: number = proposal.rotationRadians;
    const halfExtent: number =
        (footprint.depth * Math.abs(Math.cos(offset)) +
            footprint.width * Math.abs(Math.sin(offset))) /
            2 -
        (footprint.centerZ ?? 0) * Math.cos(offset);
    const minimumDistance: number =
        getRoadMaximumPavementOffset(road.profile) +
        ROADSIDE_WIDTHS[getRoadSidewalkType(road)] +
        ROADSIDE_GAP +
        halfExtent;

    function atDistance(distance: number): MapPose {
        return {
            position: {
                x: hit!.point.x + away.x * distance,
                z: hit!.point.z + away.z * distance,
            },
            // The local back direction, positive z, points away from the road.
            rotationRadians: normalizeAngle(
                Math.atan2(away.x, away.z) + offset,
            ),
        };
    }

    const distance: number =
        position === 'roadside'
            ? minimumDistance
            : Math.max(Math.abs(pointerOffset), minimumDistance);
    let pose: MapPose = atDistance(distance);
    // The inside of a curve bends toward the corners of the object.
    for (
        let step: number = 1;
        step <= MAXIMUM_SETBACK_STEPS && overlapsRoad(network, pose, footprint);
        step += 1
    ) {
        pose = atDistance(distance + step * SETBACK_STEP);
    }

    return pose;
}

/**
 * Tests a complete object with overlapping circles, including a clearance for
 * the sidewalk.
 */
export function overlapsRoad(
    network: RoadNetwork,
    pose: MapPose,
    { depth, width, centerZ = 0 }: MapFootprint,
): boolean {
    const layout: RoadRenderLayout = getRoadLayout(network);
    const columns: number = Math.ceil(width / CLEARANCE_SAMPLE_STEP);
    const rows: number = Math.ceil(depth / CLEARANCE_SAMPLE_STEP);

    for (let column: number = 0; column <= columns; column += 1) {
        for (let row: number = 0; row <= rows; row += 1) {
            const point: RoadPoint = toMapPoint(
                pose,
                (column / columns - 0.5) * width,
                centerZ + (row / rows - 0.5) * depth,
            );
            if (
                isRoadsideNear(
                    layout,
                    point,
                    ROADSIDE_GAP - ROADSIDE_GAP_TOLERANCE,
                )
            ) {
                return true;
            }
        }
    }

    return false;
}

/**
 * Tests two convex shapes with the separating axis theorem.
 */
export function doConvexShapesOverlap(
    first: readonly RoadPoint[],
    second: readonly RoadPoint[],
): boolean {
    return ![first, second].some((shape) =>
        shape.some((point, index) => {
            const next: RoadPoint = shape[(index + 1) % shape.length];
            const axis: RoadPoint = {
                x: next.z - point.z,
                z: point.x - next.x,
            };
            const project = (corner: RoadPoint): number =>
                corner.x * axis.x + corner.z * axis.z;
            const firstRange: readonly number[] = first.map(project);
            const secondRange: readonly number[] = second.map(project);

            return (
                Math.max(...firstRange) <= Math.min(...secondRange) ||
                Math.max(...secondRange) <= Math.min(...firstRange)
            );
        }),
    );
}
