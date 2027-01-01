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
const SEARCH_STEP: number = 0.012;

/** Joins groups of leaves into one soft volume without visible seams. */
export function createCrownShape(clumps: readonly CrownClump[]): CrownShape {
    const center = new Vector3();
    for (const clump of clumps) center.add(new Vector3(...clump.center));
    center.divideScalar(clumps.length);

    const getDistance = (point: Vector3): number => {
        const distance: number = clumps.reduce(
            (nearest, clump) =>
                blendDistances(nearest, getClumpDistance(point, clump)),
            1,
        );

        return (
            distance -
            BUMP_HEIGHT *
                Math.sin(point.x * 31 + point.y * 7) *
                Math.sin(point.y * 27 + point.z * 9 + 1) *
                Math.sin(point.z * 29 + point.x * 5 + 2)
        );
    };

    return {
        center,
        getDistance,
        getNormal: (point) => {
            const slope = (x: number, y: number, z: number): number =>
                getDistance(point.clone().add(new Vector3(x, y, z))) -
                getDistance(point.clone().sub(new Vector3(x, y, z)));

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
    const at = (reach: number): Vector3 =>
        center.clone().addScaledVector(direction, reach);
    let outside: number = 0.7;
    while (outside > SEARCH_STEP && getDistance(at(outside)) > 0) {
        outside -= SEARCH_STEP;
    }
    let inside: number = outside;
    outside += SEARCH_STEP;
    for (let step: number = 0; step < 6; step += 1) {
        const middle: number = (inside + outside) / 2;
        if (getDistance(at(middle)) > 0) outside = middle;
        else inside = middle;
    }

    return at(inside);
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
    point: Vector3,
    { center, radii }: CrownClump,
): number {
    const share: number = Math.hypot(
        (point.x - center[0]) / radii[0],
        (point.y - center[1]) / radii[1],
        (point.z - center[2]) / radii[2],
    );

    return (share - 1) * Math.min(...radii);
}

function blendDistances(first: number, second: number): number {
    const share: number = Math.max(
        BLEND_DISTANCE - Math.abs(first - second),
        0,
    );

    return Math.min(first, second) - share ** 2 / (4 * BLEND_DISTANCE);
}
