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
import type { DepotDriveway } from '#/roadService/depotPlacement';
import { ASPHALT_TEXTURE_TILE_SIZE } from '#/scene/roads/asphaltTexture';
import { ROAD_ELEVATION } from '#/scene/roads/roadRenderGeometry';
import { ROAD_CURB_HEIGHT } from '#/scene/roads/roadsideRenderGeometry';

/** Height of the paved lot, slightly above the ground and the road. */
export const DEPOT_LOT_ELEVATION: number = 0.05;

const CROSSING_ELEVATION: number = ROAD_ELEVATION + ROAD_CURB_HEIGHT + 0.008;
const ROAD_END_ELEVATION: number = ROAD_ELEVATION + 0.006;
/** Horizontal length of each ramp beside the raised sidewalk crossing. */
const RAMP_LENGTH: number = 0.1;

/**
 * Builds a driveway that rises over the sidewalk and ends on the road.
 */
export function createDepotDrivewayGeometry({
    gate,
    roadLeft,
    roadRight,
    roadsideWidth,
}: DepotDriveway): Geometry {
    const left: readonly RoadPoint[] = createEdge(
        gate.left,
        roadLeft,
        roadsideWidth,
    );
    const right: readonly RoadPoint[] = createEdge(
        gate.right,
        roadRight,
        roadsideWidth,
    );
    const elevations: readonly number[] = [
        DEPOT_LOT_ELEVATION,
        DEPOT_LOT_ELEVATION,
        CROSSING_ELEVATION,
        CROSSING_ELEVATION,
        ROAD_END_ELEVATION,
    ];
    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [];

    elevations.forEach((elevation, index) => {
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
function createEdge(
    gate: RoadPoint,
    road: RoadPoint,
    roadsideWidth: number,
): readonly RoadPoint[] {
    const length: number = calculateDistance(gate, road);

    return [
        0,
        length - roadsideWidth - RAMP_LENGTH,
        length - roadsideWidth,
        length,
        length + RAMP_LENGTH,
    ].map((distance) =>
        interpolatePoint(gate, road, Math.max(distance, 0) / length),
    );
}
