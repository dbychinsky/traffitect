import type { RoadPoint } from '#/roads/model';
import {
    markingFeetToScene,
    US_CROSSHATCH_ANGLE_DEGREES,
    US_MARKING_DIMENSIONS,
} from '#/roads/markings/usMarkingReference';
import {
    createSegmentQuad,
    type MarkingScenePolygon,
} from '#/roads/markings/markingShapeGeometry';

/**
 * Crosshatch pattern of a painted island.
 * `chevron` separates flows in the same direction and is white.
 * `diagonal` separates opposing flows, which is yellow, or marks a shoulder.
 */
export type IslandCrosshatchPattern = 'chevron' | 'diagonal';

/**
 * Options of an island crosshatch.
 * Lengths are scene units.
 */
export interface IslandCrosshatchOptions {
    readonly pattern: IslandCrosshatchPattern;
    /** Unit vector of the traffic that approaches the island. */
    readonly trafficDirection: RoadPoint;
    /** Angle to the longitudinal lines, 30 to 45 degrees. */
    readonly angleDegrees?: number;
    readonly lineWidth?: number;
    /** Longitudinal distance between two chevrons or diagonal lines. */
    readonly spacing?: number;
    /**
     * Point on the chevron axis. Defaults to the centroid of the boundary.
     */
    readonly axisOrigin?: RoadPoint;
    /**
     * Side towards which a diagonal line runs downstream.
     * Lines should slant away from the traffic in the adjacent lane.
     */
    readonly slant?: 'left' | 'right';
}

const MINIMUM_INTERVAL: number = 1e-6;

/**
 * Default crosshatch line width, the low-speed value.
 */
export const ISLAND_CROSSHATCH_LINE_WIDTH: number = markingFeetToScene(
    US_MARKING_DIMENSIONS.crosshatchLineWidth,
);

/**
 * Default crosshatch spacing, an application value.
 */
export const ISLAND_CROSSHATCH_SPACING: number = markingFeetToScene(
    US_MARKING_DIMENSIONS.crosshatchSpacing,
);

/**
 * Width of the channelizing line that outlines an island.
 */
export const CHANNELIZING_LINE_WIDTH: number = markingFeetToScene(
    US_MARKING_DIMENSIONS.channelizingLineWidth,
);

/**
 * Creates the crosshatch lines inside a painted island.
 * The boundary is a simple polygon in scene coordinates.
 * Each line is clipped to the boundary; its square end can extend past the
 * boundary by at most half the line width, which the outline covers.
 * Chevron points face the approaching traffic.
 */
export function createIslandCrosshatchPolygons(
    boundary: readonly RoadPoint[],
    options: IslandCrosshatchOptions,
): readonly MarkingScenePolygon[] {
    if (boundary.length < 3) {
        return [];
    }

    const angle: number =
        (Math.min(
            Math.max(
                options.angleDegrees ?? US_CROSSHATCH_ANGLE_DEGREES.maximum,
                US_CROSSHATCH_ANGLE_DEGREES.minimum,
            ),
            US_CROSSHATCH_ANGLE_DEGREES.maximum,
        ) *
            Math.PI) /
        180;
    const lineWidth: number = options.lineWidth ?? ISLAND_CROSSHATCH_LINE_WIDTH;
    const spacing: number = options.spacing ?? ISLAND_CROSSHATCH_SPACING;
    const forward: RoadPoint = options.trafficDirection;
    const right: RoadPoint = { x: -forward.z, z: forward.x };
    const origin: RoadPoint = options.axisOrigin ?? getCentroid(boundary);
    const along: readonly number[] = boundary.map((point) =>
        dot(subtract(point, origin), forward),
    );
    const across: readonly number[] = boundary.map((point) =>
        dot(subtract(point, origin), right),
    );
    const lateralReach: number = Math.max(...across.map(Math.abs));
    const longitudinalReach: number = lateralReach / Math.tan(angle);
    const rayLength: number =
        Math.hypot(
            Math.max(...along) - Math.min(...along),
            Math.max(...across) - Math.min(...across),
        ) +
        2 * lateralReach;
    const firstStation: number = Math.min(...along) - longitudinalReach;
    const lastStation: number = Math.max(...along) + longitudinalReach;
    const segments: (readonly [RoadPoint, RoadPoint])[] = [];
    const armDirection = (side: 1 | -1): RoadPoint => ({
        x: forward.x * Math.cos(angle) + right.x * Math.sin(angle) * side,
        z: forward.z * Math.cos(angle) + right.z * Math.sin(angle) * side,
    });

    for (
        let station: number = firstStation;
        station <= lastStation + MINIMUM_INTERVAL;
        station += spacing
    ) {
        const apex: RoadPoint = {
            x: origin.x + forward.x * station,
            z: origin.z + forward.z * station,
        };

        if (options.pattern === 'chevron') {
            for (const side of [1, -1] as const) {
                const direction: RoadPoint = armDirection(side);

                segments.push([apex, move(apex, direction, rayLength)]);
            }
        } else {
            const direction: RoadPoint = armDirection(
                options.slant === 'left' ? -1 : 1,
            );

            segments.push([
                move(apex, direction, -rayLength),
                move(apex, direction, rayLength),
            ]);
        }
    }

    return Object.freeze(
        segments.flatMap(([start, end]) =>
            clipSegmentToPolygon(start, end, boundary).flatMap(
                ([clippedStart, clippedEnd]) => {
                    const quad = createSegmentQuad(
                        clippedStart,
                        clippedEnd,
                        lineWidth,
                    );

                    return quad === null ? [] : [quad];
                },
            ),
        ),
    );
}

/**
 * Creates the channelizing line around a painted island.
 */
export function createIslandOutlinePolygons(
    boundary: readonly RoadPoint[],
    lineWidth: number = CHANNELIZING_LINE_WIDTH,
): readonly MarkingScenePolygon[] {
    return Object.freeze(
        boundary.flatMap((point, index) => {
            const quad = createSegmentQuad(
                point,
                boundary[(index + 1) % boundary.length],
                lineWidth,
                lineWidth / 2,
            );

            return quad === null ? [] : [quad];
        }),
    );
}

/**
 * Returns the parts of a segment inside a simple polygon.
 */
export function clipSegmentToPolygon(
    start: RoadPoint,
    end: RoadPoint,
    polygon: readonly RoadPoint[],
): readonly (readonly [RoadPoint, RoadPoint])[] {
    const parameters: number[] = [0, 1];

    for (const [index, edgeStart] of polygon.entries()) {
        const parameter: number | null = intersectSegments(
            start,
            end,
            edgeStart,
            polygon[(index + 1) % polygon.length],
        );

        if (parameter !== null) {
            parameters.push(parameter);
        }
    }

    parameters.sort((first, second) => first - second);

    const pointAt = (parameter: number): RoadPoint => ({
        x: start.x + (end.x - start.x) * parameter,
        z: start.z + (end.z - start.z) * parameter,
    });
    const intervals: [number, number][] = [];

    for (let index: number = 1; index < parameters.length; index += 1) {
        const from: number = parameters[index - 1];
        const to: number = parameters[index];

        if (
            to - from < MINIMUM_INTERVAL ||
            !isPointInsidePolygon(pointAt((from + to) / 2), polygon)
        ) {
            continue;
        }

        const previous: [number, number] | undefined = intervals.at(-1);

        if (previous !== undefined && from - previous[1] < MINIMUM_INTERVAL) {
            previous[1] = to;
        } else {
            intervals.push([from, to]);
        }
    }

    return intervals.map(([from, to]) => [pointAt(from), pointAt(to)] as const);
}

function intersectSegments(
    start: RoadPoint,
    end: RoadPoint,
    edgeStart: RoadPoint,
    edgeEnd: RoadPoint,
): number | null {
    const direction: RoadPoint = subtract(end, start);
    const edge: RoadPoint = subtract(edgeEnd, edgeStart);
    const denominator: number = cross(direction, edge);

    if (Math.abs(denominator) < 1e-12) {
        return null;
    }

    const offset: RoadPoint = subtract(edgeStart, start);
    const segmentParameter: number = cross(offset, edge) / denominator;
    const edgeParameter: number = cross(offset, direction) / denominator;

    return segmentParameter >= 0 &&
        segmentParameter <= 1 &&
        edgeParameter >= 0 &&
        edgeParameter <= 1
        ? segmentParameter
        : null;
}

function isPointInsidePolygon(
    point: RoadPoint,
    polygon: readonly RoadPoint[],
): boolean {
    let isInside: boolean = false;

    for (
        let index: number = 0, previous: number = polygon.length - 1;
        index < polygon.length;
        previous = index, index += 1
    ) {
        const current: RoadPoint = polygon[index];
        const last: RoadPoint = polygon[previous];

        if (
            current.z > point.z !== last.z > point.z &&
            point.x <
                ((last.x - current.x) * (point.z - current.z)) /
                    (last.z - current.z) +
                    current.x
        ) {
            isInside = !isInside;
        }
    }

    return isInside;
}

function getCentroid(points: readonly RoadPoint[]): RoadPoint {
    return {
        x: points.reduce((sum, { x }) => sum + x, 0) / points.length,
        z: points.reduce((sum, { z }) => sum + z, 0) / points.length,
    };
}

function move(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}

function subtract(first: RoadPoint, second: RoadPoint): RoadPoint {
    return { x: first.x - second.x, z: first.z - second.z };
}

function dot(first: RoadPoint, second: RoadPoint): number {
    return first.x * second.x + first.z * second.z;
}

function cross(first: RoadPoint, second: RoadPoint): number {
    return first.x * second.z - first.z * second.x;
}
