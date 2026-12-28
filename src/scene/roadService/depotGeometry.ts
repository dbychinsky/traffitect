import {
    BufferGeometry,
    Float32BufferAttribute,
    type BufferGeometry as Geometry,
} from 'three';
import type { RoadPoint } from '#/roads/model';
import {
    calculateDistance,
    interpolatePoint,
} from '#/roads/roadNetworkPrimitives';
import {
    DEPOT_LOT,
    getDepotFrontDirection,
    type RoadServiceDepot,
} from '#/roadService/depot';
import type { DepotDriveway } from '#/roadService/depotPlacement';
import { ASPHALT_TEXTURE_TILE_SIZE } from '#/scene/roads/asphaltTexture';
import { ROAD_ELEVATION } from '#/scene/roads/roadRenderGeometry';
import {
    ROAD_CURB_HEIGHT,
    ROAD_SIDEWALK_WIDTH,
} from '#/scene/roads/roadsideRenderGeometry';

/** Height of the paved lot, slightly above the ground and the road. */
export const DEPOT_LOT_ELEVATION: number = 0.05;

const CROSSING_ELEVATION: number = ROAD_ELEVATION + ROAD_CURB_HEIGHT + 0.008;
const ROAD_END_ELEVATION: number = ROAD_ELEVATION + 0.006;
/** Horizontal length of each ramp beside the raised sidewalk crossing. */
const RAMP_LENGTH: number = 0.1;
/** Heights at the distances of `getDrivewayDistances`. */
const DRIVEWAY_ELEVATIONS: readonly number[] = [
    DEPOT_LOT_ELEVATION,
    DEPOT_LOT_ELEVATION,
    CROSSING_ELEVATION,
    CROSSING_ELEVATION,
    ROAD_END_ELEVATION,
];

/**
 * Builds a driveway that rises over the sidewalk and ends on the road.
 */
export function createDepotDrivewayGeometry({
    gate,
    roadLeft,
    roadRight,
}: DepotDriveway): Geometry {
    const left: readonly RoadPoint[] = createEdge(gate.left, roadLeft);
    const right: readonly RoadPoint[] = createEdge(gate.right, roadRight);
    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [];

    DRIVEWAY_ELEVATIONS.forEach((elevation, index) => {
        for (const point of [left[index], right[index]]) {
            positions.push(point.x, elevation, point.z);
            textureCoordinates.push(
                point.x / ASPHALT_TEXTURE_TILE_SIZE,
                point.z / ASPHALT_TEXTURE_TILE_SIZE,
            );
        }
        if (index > 0) {
            const first: number = (index - 1) * 2;
            indices.push(
                first,
                first + 1,
                first + 2,
                first + 1,
                first + 3,
                first + 2,
            );
        }
    });

    const geometry: Geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute(
        'uv',
        new Float32BufferAttribute(textureCoordinates, 2),
    );
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    return geometry;
}

/** Returns the points of one side at which the driveway changes its height. */
function createEdge(gate: RoadPoint, road: RoadPoint): readonly RoadPoint[] {
    const length: number = calculateDistance(gate, road);

    return getDrivewayDistances(length).map((distance) =>
        interpolatePoint(gate, road, distance / length),
    );
}

/** Returns the distances from the gate at which the height changes. */
function getDrivewayDistances(length: number): readonly number[] {
    return [
        0,
        length - ROAD_SIDEWALK_WIDTH - RAMP_LENGTH,
        length - ROAD_SIDEWALK_WIDTH,
        length,
        length + RAMP_LENGTH,
    ].map((distance) => Math.max(distance, 0));
}

/**
 * Returns the height of the ground at a point on the lot, on a driveway, or on
 * the road beside it.
 */
export function getDepotGroundElevation(
    depot: RoadServiceDepot,
    driveways: readonly DepotDriveway[],
    point: RoadPoint,
): number {
    const front: RoadPoint = getDepotFrontDirection(depot);
    const distance: number =
        (point.x - depot.position.x) * front.x +
        (point.z - depot.position.z) * front.z -
        DEPOT_LOT.depth / 2;
    if (distance <= 0) return DEPOT_LOT_ELEVATION;

    const driveway: DepotDriveway | undefined = [...driveways].sort(
        (first, second) =>
            calculateDistance(first.gate.left, point) -
            calculateDistance(second.gate.left, point),
    )[0];
    if (driveway === undefined) return ROAD_ELEVATION;

    const distances: readonly number[] = getDrivewayDistances(
        calculateDistance(
            interpolatePoint(driveway.gate.left, driveway.gate.right, 0.5),
            interpolatePoint(driveway.roadLeft, driveway.roadRight, 0.5),
        ),
    );
    const index: number = distances.findIndex((end) => distance < end);
    if (index < 0) return ROAD_ELEVATION;

    const start: number = distances[index - 1] ?? 0;
    const progress: number = (distance - start) / (distances[index] - start);
    const from: number = DRIVEWAY_ELEVATIONS[index - 1] ?? DEPOT_LOT_ELEVATION;

    return from + (DRIVEWAY_ELEVATIONS[index] - from) * progress;
}
