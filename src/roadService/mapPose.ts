import type { RoadPoint } from '#/roads/model';

/**
 * Places a rectangular object on the map.
 */
export interface MapPose {
    /** Centre of the object. */
    readonly position: RoadPoint;
    /**
     * Rotation around the vertical axis, as in Three.js. At zero, the front of
     * the object faces negative z.
     */
    readonly rotationRadians: number;
}

/**
 * Describes the area of an object; the depth is measured from front to back.
 */
export interface MapFootprint {
    readonly depth: number;
    readonly width: number;
    /** Offset of the footprint centre along the object's local z axis. */
    readonly centerZ?: number;
}

/**
 * Converts a point from the coordinates of an object to the map.
 */
export function toMapPoint(
    { position, rotationRadians }: MapPose,
    x: number,
    z: number,
): RoadPoint {
    const cosine: number = Math.cos(rotationRadians);
    const sine: number = Math.sin(rotationRadians);

    return {
        x: position.x + x * cosine + z * sine,
        z: position.z - x * sine + z * cosine,
    };
}

/**
 * Returns the unit direction of the front of an object.
 */
export function getFrontDirection({ rotationRadians }: MapPose): RoadPoint {
    return { x: -Math.sin(rotationRadians), z: -Math.cos(rotationRadians) };
}

/**
 * Returns the corners of an object in order, starting at its front.
 */
export function getFootprintPolygon(
    pose: MapPose,
    { depth, width, centerZ = 0 }: MapFootprint,
): readonly RoadPoint[] {
    const x: number = width / 2;
    const z: number = depth / 2;

    return [
        toMapPoint(pose, -x, centerZ - z),
        toMapPoint(pose, x, centerZ - z),
        toMapPoint(pose, x, centerZ + z),
        toMapPoint(pose, -x, centerZ + z),
    ];
}

/**
 * Returns whether an object covers a point.
 */
export function isPointInFootprint(
    pose: MapPose,
    { depth, width, centerZ = 0 }: MapFootprint,
    point: RoadPoint,
): boolean {
    const { x: frontX, z: frontZ } = getFrontDirection(pose);
    const dx: number = point.x - pose.position.x;
    const dz: number = point.z - pose.position.z;

    return (
        Math.abs(dx * frontX + dz * frontZ + centerZ) <= depth / 2 &&
        Math.abs(dx * frontZ - dz * frontX) <= width / 2
    );
}
