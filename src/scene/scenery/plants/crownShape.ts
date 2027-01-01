import { IcosahedronGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vector } from '#/scene/models/modelParts';

/** Describes one rounded group of leaves at the end of a branch. */
export interface CrownClump {
    readonly center: Vector;
    /** Distances from the center to the surface. */
    readonly radii: Vector;
}

/** Contains a crown whose groups of leaves flow into each other. */
export interface CrownShape {
    readonly center: Vector3;
    /** Returns the distance to the surface, below zero inside the crown. */
    readonly getDistance: (point: Vector3) => number;
    /** Returns the outward direction at a point. */
    readonly getNormal: (point: Vector3) => Vector3;
    /** Returns how much sky a point sees: zero in a gap, one on a hill. */
    readonly getOpenness: (point: Vector3, normal: Vector3) => number;
}

/** Distance over which two groups of leaves flow into each other. */
const BLEND_DISTANCE: number = 0.045;
/** Height of the small bumps that keep a group from being an exact ball. */
const BUMP_HEIGHT: number = 0.014;
const SAMPLE_OFFSET: number = 0.004;
const OPENNESS_DISTANCES: readonly number[] = [0.04, 0.09, 0.15];
/** Distance from the center to a place outside every crown. */
const MAXIMUM_REACH: number = 0.8;
const MAXIMUM_STEPS: number = 40;
const SURFACE_TOLERANCE: number = 0.002;

/** Joins groups of leaves into one soft volume without visible seams. */
export function createCrownShape(clumps: readonly CrownClump[]): CrownShape {
    const center = new Vector3();
    for (const clump of clumps) center.add(new Vector3(...clump.center));
    center.divideScalar(clumps.length);

    // Trees call this very often, so it creates no objects.
    const getDistanceAt = (x: number, y: number, z: number): number => {
        let distance: number = 1;
        for (const clump of clumps) {
            distance = blendDistances(
                distance,
                getClumpDistance(x, y, z, clump),
            );
        }

        return (
            distance -
            BUMP_HEIGHT *
                Math.sin(x * 31 + y * 7) *
                Math.sin(y * 27 + z * 9 + 1) *
                Math.sin(z * 29 + x * 5 + 2)
        );
    };
    const getDistance = ({ x, y, z }: Vector3): number =>
        getDistanceAt(x, y, z);

    return {
        center,
        getDistance,
        getNormal: (point) => {
            const slope = (x: number, y: number, z: number): number =>
                getDistanceAt(point.x + x, point.y + y, point.z + z) -
                getDistanceAt(point.x - x, point.y - y, point.z - z);

            return new Vector3(
                slope(SAMPLE_OFFSET, 0, 0),
                slope(0, SAMPLE_OFFSET, 0),
                slope(0, 0, SAMPLE_OFFSET),
            ).normalize();
        },
        getOpenness: (point, normal) =>
            OPENNESS_DISTANCES.reduce(
                (total, distance) =>
                    total +
                    Math.min(
                        Math.max(
                            getDistance(
                                point.clone().addScaledVector(normal, distance),
                            ) / distance,
                            0,
                        ),
                        1,
                    ),
                0,
            ) / OPENNESS_DISTANCES.length,
    };
}

/** Returns the outermost surface point in a direction from the center. */
export function findCrownSurface(
    { center, getDistance }: CrownShape,
    direction: Vector3,
): Vector3 {
    const point = new Vector3();
    let reach: number = MAXIMUM_REACH;
    for (let step: number = 0; step < MAXIMUM_STEPS; step += 1) {
        const distance: number = getDistance(
            point.copy(center).addScaledVector(direction, reach),
        );
        if (distance < SURFACE_TOLERANCE || reach <= 0) break;
        // The surface is at least this far away, so a step cannot miss it.
        reach = Math.max(reach - distance, 0);
    }

    return point;
}

/**
 * Creates a closed surface around a crown.
 *
 * The normals come from the exact shape, so the surface looks smooth with few
 * faces. A smaller scale gives a core below separate leaves.
 */
export function createCrownSurface(
    shape: CrownShape,
    subdivisions: number,
    scale: number = 1,
): BufferGeometry {
    const sphere = new IcosahedronGeometry(1, subdivisions);
    sphere.deleteAttribute('uv');
    sphere.deleteAttribute('normal');
    const geometry: BufferGeometry = mergeVertices(sphere);
    sphere.dispose();
    const positions = geometry.getAttribute('position');
    const normals = positions.clone();
    for (let index: number = 0; index < positions.count; index += 1) {
        const direction = new Vector3()
            .fromBufferAttribute(positions, index)
            .normalize();
        const point = findCrownSurface(shape, direction);
        const normal = shape.getNormal(point);
        point.lerp(shape.center, 1 - scale);
        positions.setXYZ(index, point.x, point.y, point.z);
        normals.setXYZ(index, normal.x, normal.y, normal.z);
    }
    geometry.setAttribute('normal', normals);

    return geometry;
}

function getClumpDistance(
    x: number,
    y: number,
    z: number,
    { center, radii }: CrownClump,
): number {
    const shareX: number = (x - center[0]) / radii[0];
    const shareY: number = (y - center[1]) / radii[1];
    const shareZ: number = (z - center[2]) / radii[2];

    return (
        (Math.sqrt(shareX ** 2 + shareY ** 2 + shareZ ** 2) - 1) *
        Math.min(radii[0], radii[1], radii[2])
    );
}

function blendDistances(first: number, second: number): number {
    const share: number = Math.max(
        BLEND_DISTANCE - Math.abs(first - second),
        0,
    );

    return Math.min(first, second) - share ** 2 / (4 * BLEND_DISTANCE);
}
