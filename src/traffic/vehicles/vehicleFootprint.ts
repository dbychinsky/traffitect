import type { RoadPoint } from '#/roads/model';
import type { Vehicle } from './vehicleModel';

/** Describes one oriented vehicle body in the XZ world plane. */
export interface VehicleFootprint {
    readonly headingRadians: number;
    readonly length: number;
    readonly position: RoadPoint;
    readonly width: number;
}

const GEOMETRY_EPSILON: number = 0.000001;

/** Creates a physical footprint for a vehicle with a valid world position. */
export function createVehicleFootprint(
    vehicle: Vehicle,
): VehicleFootprint | null {
    return vehicle.position === null
        ? null
        : Object.freeze({
              headingRadians: vehicle.headingRadians,
              length: vehicle.length,
              position: vehicle.position,
              width: vehicle.width,
          });
}

/** Returns whether two oriented vehicle bodies physically intersect. */
export function areVehicleFootprintsOverlapping(
    first: VehicleFootprint,
    second: VehicleFootprint,
): boolean {
    return (
        getVehicleFootprintPenetrationDepth(first, second) > GEOMETRY_EPSILON
    );
}

/** Returns the minimum positive SAT projection overlap of two vehicle bodies. */
export function getVehicleFootprintPenetrationDepth(
    first: VehicleFootprint,
    second: VehicleFootprint,
): number {
    return getConvexPolygonPenetrationDepth(
        createFootprintCorners(first),
        createFootprintCorners(second),
    );
}

/**
 * Returns whether two fixed-step vehicle motions occupy intersecting swept
 * world-space regions.
 *
 * The sampled swept check prevents a vehicle from passing through another
 * vehicle between two fixed simulation states.
 */
export function areVehicleMotionsOverlapping(
    first: readonly VehicleFootprint[],
    second: readonly VehicleFootprint[],
): boolean {
    const firstSamples: readonly VehicleFootprint[] = densifyMotion(first);
    const secondSamples: readonly VehicleFootprint[] = densifyMotion(second);

    if (firstSamples.length === 0 || secondSamples.length === 0) {
        return false;
    }

    for (
        let firstIndex: number = 0;
        firstIndex < firstSamples.length;
        firstIndex += 1
    ) {
        const firstProgress: number =
            firstSamples.length === 1
                ? 0
                : firstIndex / (firstSamples.length - 1);
        const secondCentreIndex: number = Math.round(
            firstProgress * (secondSamples.length - 1),
        );

        if (
            areVehicleFootprintsOverlapping(
                firstSamples[firstIndex],
                secondSamples[secondCentreIndex],
            )
        ) {
            return true;
        }
    }

    return false;
}

function densifyMotion(
    footprints: readonly VehicleFootprint[],
): readonly VehicleFootprint[] {
    if (footprints.length < 2) {
        return footprints;
    }

    const samples: VehicleFootprint[] = [];

    for (let index: number = 0; index < footprints.length - 1; index += 1) {
        const first: VehicleFootprint = footprints[index];
        const second: VehicleFootprint = footprints[index + 1];

        samples.push(first, interpolateFootprint(first, second, 0.5));
    }

    samples.push(footprints[footprints.length - 1]);
    return samples;
}

function interpolateFootprint(
    first: VehicleFootprint,
    second: VehicleFootprint,
    progress: number,
): VehicleFootprint {
    const headingDifference: number = Math.atan2(
        Math.sin(second.headingRadians - first.headingRadians),
        Math.cos(second.headingRadians - first.headingRadians),
    );

    return {
        headingRadians: first.headingRadians + headingDifference * progress,
        length: first.length + (second.length - first.length) * progress,
        position: {
            x:
                first.position.x +
                (second.position.x - first.position.x) * progress,
            z:
                first.position.z +
                (second.position.z - first.position.z) * progress,
        },
        width: first.width + (second.width - first.width) * progress,
    };
}

function createFootprintCorners(
    footprint: VehicleFootprint,
): readonly RoadPoint[] {
    const direction: RoadPoint = {
        x: Math.cos(footprint.headingRadians),
        z: Math.sin(footprint.headingRadians),
    };
    const normal: RoadPoint = { x: -direction.z, z: direction.x };
    const halfLength: number = footprint.length / 2;
    const halfWidth: number = footprint.width / 2;

    return [
        offsetPoint(
            offsetPoint(footprint.position, direction, halfLength),
            normal,
            halfWidth,
        ),
        offsetPoint(
            offsetPoint(footprint.position, direction, halfLength),
            normal,
            -halfWidth,
        ),
        offsetPoint(
            offsetPoint(footprint.position, direction, -halfLength),
            normal,
            -halfWidth,
        ),
        offsetPoint(
            offsetPoint(footprint.position, direction, -halfLength),
            normal,
            halfWidth,
        ),
    ];
}

function getConvexPolygonPenetrationDepth(
    first: readonly RoadPoint[],
    second: readonly RoadPoint[],
): number {
    const axes: readonly RoadPoint[] = [
        ...getPolygonAxes(first),
        ...getPolygonAxes(second),
    ];
    let minimumOverlap: number = Number.POSITIVE_INFINITY;

    for (const axis of axes) {
        const overlap: number = getProjectionOverlap(first, second, axis);

        if (overlap <= GEOMETRY_EPSILON) {
            return 0;
        }

        minimumOverlap = Math.min(minimumOverlap, overlap);
    }

    return Number.isFinite(minimumOverlap) ? minimumOverlap : 0;
}

function getPolygonAxes(points: readonly RoadPoint[]): readonly RoadPoint[] {
    return points.map((point, index) => {
        const nextPoint: RoadPoint = points[(index + 1) % points.length];
        const edge: RoadPoint = {
            x: nextPoint.x - point.x,
            z: nextPoint.z - point.z,
        };
        const length: number = Math.hypot(edge.x, edge.z);

        return length <= GEOMETRY_EPSILON
            ? { x: 0, z: 0 }
            : { x: -edge.z / length, z: edge.x / length };
    });
}

function getProjectionOverlap(
    first: readonly RoadPoint[],
    second: readonly RoadPoint[],
    axis: RoadPoint,
): number {
    if (axis.x === 0 && axis.z === 0) {
        return Number.POSITIVE_INFINITY;
    }

    const firstProjection: readonly [number, number] = projectPolygon(
        first,
        axis,
    );
    const secondProjection: readonly [number, number] = projectPolygon(
        second,
        axis,
    );

    return (
        Math.min(firstProjection[1], secondProjection[1]) -
        Math.max(firstProjection[0], secondProjection[0])
    );
}

function projectPolygon(
    points: readonly RoadPoint[],
    axis: RoadPoint,
): readonly [number, number] {
    const projections: readonly number[] = points.map(
        (point) => point.x * axis.x + point.z * axis.z,
    );

    return [Math.min(...projections), Math.max(...projections)];
}

function offsetPoint(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}
