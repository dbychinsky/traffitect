import type { RoadPoint } from '#/roads/model';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { offsetPoint } from '#/roads/roadNetworkPrimitives';

/**
 * Describes one oriented vehicle body in the XZ world plane.
 */
export interface VehicleFootprint {
    readonly headingRadians: number;
    readonly length: number;
    readonly position: RoadPoint;
    readonly width: number;
}

const GEOMETRY_EPSILON: number = 0.000001;

/**
 * Creates a physical footprint for a vehicle with a valid world position.
 */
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

/**
 * Returns whether two oriented vehicle bodies physically intersect.
 */
export function isVehicleFootprintOverlapping(
    first: VehicleFootprint,
    second: VehicleFootprint,
): boolean {
    return (
        areFootprintsWithinReach(first, second) &&
        getVehicleFootprintPenetrationDepth(first, second) > GEOMETRY_EPSILON
    );
}

/**
 * Rejects distant bodies by their circumscribed circles.
 *
 * Bodies whose circles are disjoint cannot intersect, so the exact polygon
 * test is needed only for nearby pairs.
 */
function areFootprintsWithinReach(
    first: VehicleFootprint,
    second: VehicleFootprint,
): boolean {
    const reach: number =
        (Math.hypot(first.length, first.width) +
            Math.hypot(second.length, second.width)) /
        2;
    const offsetX: number = second.position.x - first.position.x;
    const offsetZ: number = second.position.z - first.position.z;

    return offsetX * offsetX + offsetZ * offsetZ <= reach * reach;
}

/**
 * Returns the minimum positive SAT projection overlap of two vehicle bodies.
 */
export function getVehicleFootprintPenetrationDepth(
    first: VehicleFootprint,
    second: VehicleFootprint,
): number {
    return getFootprintPolygonPenetrationDepth(
        createFootprintPolygon(first),
        createFootprintPolygon(second),
    );
}

/**
 * Contains the precomputed corners and separating axes of one vehicle body.
 */
export interface FootprintPolygon {
    readonly axes: readonly RoadPoint[];
    readonly corners: readonly RoadPoint[];
}

/**
 * Precomputes the corners and axes of a vehicle body.
 *
 * Callers that test one body against many others, such as the junction conflict
 * analysis, build each polygon once instead of once per pair.
 */
export function createFootprintPolygon(
    footprint: VehicleFootprint,
): FootprintPolygon {
    const corners: readonly RoadPoint[] = createFootprintCorners(footprint);

    return { axes: getPolygonAxes(corners), corners };
}

/**
 * Returns whether two precomputed vehicle bodies physically intersect.
 */
export function isFootprintPolygonOverlapping(
    first: FootprintPolygon,
    second: FootprintPolygon,
): boolean {
    return (
        getFootprintPolygonPenetrationDepth(first, second) > GEOMETRY_EPSILON
    );
}

/**
 * Returns whether two fixed-step vehicle motions occupy intersecting swept
 * world-space regions.
 *
 * The sampled swept check prevents a vehicle from passing through another
 * vehicle between two fixed simulation states.
 */
export function isVehicleMotionOverlapping(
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
            isVehicleFootprintOverlapping(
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

function getFootprintPolygonPenetrationDepth(
    first: FootprintPolygon,
    second: FootprintPolygon,
): number {
    let minimumOverlap: number = Number.POSITIVE_INFINITY;

    for (const axes of [first.axes, second.axes]) {
        for (const axis of axes) {
            const overlap: number = getProjectionOverlap(
                first.corners,
                second.corners,
                axis,
            );

            if (overlap <= GEOMETRY_EPSILON) {
                return 0;
            }

            minimumOverlap = Math.min(minimumOverlap, overlap);
        }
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

    return (
        Math.min(
            projectPolygonMaximum(first, axis),
            projectPolygonMaximum(second, axis),
        ) -
        Math.max(
            projectPolygonMinimum(first, axis),
            projectPolygonMinimum(second, axis),
        )
    );
}

// The projection helpers avoid temporary arrays because collision checks run
// for many vehicle pairs in every fixed step.
function projectPolygonMinimum(
    points: readonly RoadPoint[],
    axis: RoadPoint,
): number {
    let minimum: number = Number.POSITIVE_INFINITY;

    for (const point of points) {
        minimum = Math.min(minimum, point.x * axis.x + point.z * axis.z);
    }

    return minimum;
}

function projectPolygonMaximum(
    points: readonly RoadPoint[],
    axis: RoadPoint,
): number {
    let maximum: number = Number.NEGATIVE_INFINITY;

    for (const point of points) {
        maximum = Math.max(maximum, point.x * axis.x + point.z * axis.z);
    }

    return maximum;
}
