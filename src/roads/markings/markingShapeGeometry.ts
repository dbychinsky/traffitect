import type { RoadPoint } from '#/roads/model';
import { MARKING_SCENE_UNITS_PER_METRE } from '#/roads/markings/usMarkingReference';

/**
 * A filled polygon of a pavement marking design.
 * Design coordinates are physical metres: `x` points to the driver's right and
 * `z` points forward along the travel direction.
 */
export type MarkingDesignPolygon = readonly RoadPoint[];

/**
 * A filled polygon of a pavement marking on the scene ground plane.
 */
export type MarkingScenePolygon = readonly RoadPoint[];

/**
 * Places a marking design on the road.
 * `direction` must be a unit vector along the travel direction.
 */
export interface MarkingPose {
    readonly center: RoadPoint;
    readonly direction: RoadPoint;
}

/**
 * The lateral width and longitudinal length of a design in metres.
 */
export interface MarkingDesignSize {
    readonly length: number;
    readonly width: number;
}

const MINIMUM_SEGMENT_LENGTH: number = 1e-9;

/**
 * Converts design polygons in metres to scene polygons.
 * The design origin is placed at the pose centre.
 */
export function placeMarkingDesign(
    polygons: readonly MarkingDesignPolygon[],
    pose: MarkingPose,
): readonly MarkingScenePolygon[] {
    const scale: number = MARKING_SCENE_UNITS_PER_METRE;
    const right: RoadPoint = { x: -pose.direction.z, z: pose.direction.x };

    return Object.freeze(
        polygons.map((polygon) =>
            Object.freeze(
                polygon.map((point) =>
                    Object.freeze({
                        x:
                            pose.center.x +
                            (right.x * point.x + pose.direction.x * point.z) *
                                scale,
                        z:
                            pose.center.z +
                            (right.z * point.x + pose.direction.z * point.z) *
                                scale,
                    }),
                ),
            ),
        ),
    );
}

/**
 * Measures the axis-aligned extent of a design.
 */
export function measureMarkingDesign(
    polygons: readonly MarkingDesignPolygon[],
): MarkingDesignSize {
    const bounds = getBounds(polygons);

    return {
        length: bounds.maxZ - bounds.minZ,
        width: bounds.maxX - bounds.minX,
    };
}

/**
 * Moves a design so that the centre of its bounding box is the origin.
 */
export function centerMarkingDesign(
    polygons: readonly MarkingDesignPolygon[],
): readonly MarkingDesignPolygon[] {
    const bounds = getBounds(polygons);
    const centerX: number = (bounds.minX + bounds.maxX) / 2;
    const centerZ: number = (bounds.minZ + bounds.maxZ) / 2;

    return Object.freeze(
        polygons.map((polygon) =>
            Object.freeze(
                polygon.map((point) =>
                    Object.freeze({
                        x: point.x - centerX,
                        z: point.z - centerZ,
                    }),
                ),
            ),
        ),
    );
}

/**
 * Mirrors a design across its forward axis, for example a left turn arrow
 * into a right turn arrow.
 */
export function mirrorMarkingDesign(
    polygons: readonly MarkingDesignPolygon[],
): readonly MarkingDesignPolygon[] {
    return Object.freeze(
        polygons.map((polygon) =>
            Object.freeze(
                polygon.map((point) =>
                    Object.freeze({ x: -point.x, z: point.z }),
                ),
            ),
        ),
    );
}

/**
 * Converts a stroke centreline to one rectangle per segment.
 * Square caps extend every segment by half the width, so consecutive segments
 * also cover the outer corner of their join.
 * Overlapping rectangles are intended; they are painted in one colour.
 */
export function createStrokeQuads(
    points: readonly RoadPoint[],
    width: number,
    isClosed: boolean = false,
): readonly MarkingDesignPolygon[] {
    const quads: MarkingDesignPolygon[] = [];
    const segmentCount: number = isClosed ? points.length : points.length - 1;

    for (let index: number = 0; index < segmentCount; index += 1) {
        const quad: MarkingDesignPolygon | null = createSegmentQuad(
            points[index],
            points[(index + 1) % points.length],
            width,
            width / 2,
        );

        if (quad !== null) {
            quads.push(quad);
        }
    }

    return Object.freeze(quads);
}

/**
 * Creates the rectangle of one straight painted segment.
 * `capLength` extends the rectangle beyond both endpoints.
 */
export function createSegmentQuad(
    start: RoadPoint,
    end: RoadPoint,
    width: number,
    capLength: number = 0,
): MarkingDesignPolygon | null {
    const length: number = Math.hypot(end.x - start.x, end.z - start.z);

    if (length < MINIMUM_SEGMENT_LENGTH) {
        return null;
    }

    const along: RoadPoint = {
        x: (end.x - start.x) / length,
        z: (end.z - start.z) / length,
    };
    const across: RoadPoint = {
        x: (-along.z * width) / 2,
        z: (along.x * width) / 2,
    };
    const from: RoadPoint = {
        x: start.x - along.x * capLength,
        z: start.z - along.z * capLength,
    };
    const to: RoadPoint = {
        x: end.x + along.x * capLength,
        z: end.z + along.z * capLength,
    };

    return Object.freeze([
        Object.freeze({ x: from.x + across.x, z: from.z + across.z }),
        Object.freeze({ x: to.x + across.x, z: to.z + across.z }),
        Object.freeze({ x: to.x - across.x, z: to.z - across.z }),
        Object.freeze({ x: from.x - across.x, z: from.z - across.z }),
    ]);
}

/**
 * An axis-aligned box in design coordinates.
 */
export interface MarkingDesignBox {
    readonly maxX: number;
    readonly maxZ: number;
    readonly minX: number;
    readonly minZ: number;
}

/**
 * Clips a convex polygon to an axis-aligned box.
 * Returns an empty polygon when nothing remains.
 */
export function clipPolygonToBox(
    polygon: MarkingDesignPolygon,
    box: MarkingDesignBox,
): MarkingDesignPolygon {
    const edges: readonly {
        readonly isInside: (point: RoadPoint) => boolean;
        readonly intersect: (from: RoadPoint, to: RoadPoint) => RoadPoint;
    }[] = [
        createBoxEdge('x', box.minX, 1),
        createBoxEdge('x', box.maxX, -1),
        createBoxEdge('z', box.minZ, 1),
        createBoxEdge('z', box.maxZ, -1),
    ];
    let result: readonly RoadPoint[] = polygon;

    for (const edge of edges) {
        const input: readonly RoadPoint[] = result;
        const output: RoadPoint[] = [];

        for (const [index, current] of input.entries()) {
            const previous: RoadPoint = input.at(index - 1) ?? current;

            if (edge.isInside(current)) {
                if (!edge.isInside(previous)) {
                    output.push(edge.intersect(previous, current));
                }
                output.push(current);
            } else if (edge.isInside(previous)) {
                output.push(edge.intersect(previous, current));
            }
        }

        result = output;
    }

    return Object.freeze(result.map((point) => Object.freeze({ ...point })));
}

function createBoxEdge(
    axis: 'x' | 'z',
    limit: number,
    sign: 1 | -1,
): {
    readonly isInside: (point: RoadPoint) => boolean;
    readonly intersect: (from: RoadPoint, to: RoadPoint) => RoadPoint;
} {
    return {
        isInside: (point) => (point[axis] - limit) * sign >= 0,
        intersect: (from, to) => {
            const ratio: number =
                (limit - from[axis]) / (to[axis] - from[axis]);

            return {
                x: from.x + (to.x - from.x) * ratio,
                z: from.z + (to.z - from.z) * ratio,
            };
        },
    };
}

function getBounds(polygons: readonly MarkingDesignPolygon[]): {
    readonly maxX: number;
    readonly maxZ: number;
    readonly minX: number;
    readonly minZ: number;
} {
    const points: readonly RoadPoint[] = polygons.flat();

    if (points.length === 0) {
        return { maxX: 0, maxZ: 0, minX: 0, minZ: 0 };
    }

    return {
        maxX: Math.max(...points.map(({ x }) => x)),
        maxZ: Math.max(...points.map(({ z }) => z)),
        minX: Math.min(...points.map(({ x }) => x)),
        minZ: Math.min(...points.map(({ z }) => z)),
    };
}
