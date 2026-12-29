import {
    getRoadProfileDescriptor,
    type RoadPoint,
    type RoadProfileDefinition,
} from '#/roads/model';
import {
    calculatePathOffsetPoint,
    isPointInsideTriangle,
    triangulateRoadPolygon,
} from '#/roads/roadGeometryPrimitives';
import type {
    RoadPavementLayout,
    VehiclePavementViolation,
} from '#/roads/roadGeometryTypes';
import { validateProfileRoadStrip } from '#/roads/roadStripValidation';
import { createRoadEndCapTriangles, getRoadEndCap } from '#/roads/roadEndCaps';
import {
    calculateDistance,
    crossProduct,
    subtractPoints,
} from '#/roads/roadNetworkPrimitives';

const POINT_EQUALITY_EPSILON: number = 0.000001;

/**
 * Checks a point against the strip of a profile without constructing a network.
 */
export function isPointWithinProfilePavement(
    path: readonly RoadPoint[],
    profile: RoadProfileDefinition,
    point: RoadPoint,
): boolean {
    const descriptor = getRoadProfileDescriptor(profile);
    if (
        descriptor.asymmetricOrientation !== null &&
        !validateProfileRoadStrip(path, profile).valid
    ) {
        return false;
    }
    const triangles: PavementTriangle[] = [];
    appendRoadStripTriangles(
        triangles,
        path,
        descriptor.rightBoundaryOffset,
        descriptor.leftBoundaryOffset,
        descriptor.rightBoundaryOffset,
        descriptor.leftBoundaryOffset,
    );
    appendEndCapTriangles(triangles, path, profile, 'start');
    appendEndCapTriangles(triangles, path, profile, 'end');
    return isPointInsideAnyTriangle(point, triangles);
}

function appendEndCapTriangles(
    triangles: PavementTriangle[],
    path: readonly RoadPoint[],
    profile: RoadProfileDefinition,
    endpoint: 'start' | 'end',
): void {
    const cap = getRoadEndCap(path, profile, endpoint);

    if (cap !== null) {
        triangles.push(...createRoadEndCapTriangles(cap));
    }
}

/**
 * Checks whether every sampled vehicle footprint stays on rendered pavement.
 */
export function isVehiclePathWithinPavement(
    layout: RoadPavementLayout,
    pathPoints: readonly RoadPoint[],
    vehicleLength: number,
    vehicleWidth: number,
): boolean {
    if (pathPoints.length < 2 || vehicleLength <= 0 || vehicleWidth <= 0) {
        return false;
    }

    return (
        findFirstVehiclePavementViolation(
            layout,
            pathPoints,
            vehicleLength,
            vehicleWidth,
        ) === null
    );
}

/**
 * Returns the first sampled footprint corner outside rendered pavement.
 */
export function findFirstVehiclePavementViolation(
    layout: RoadPavementLayout,
    pathPoints: readonly RoadPoint[],
    vehicleLength: number,
    vehicleWidth: number,
): VehiclePavementViolation | null {
    if (pathPoints.length < 2 || vehicleLength <= 0 || vehicleWidth <= 0) {
        return {
            corner: pathPoints[0] ?? { x: Number.NaN, z: Number.NaN },
            pathDistance: 0,
            sampleIndex: 0,
        };
    }

    const sampledPath: readonly RoadPoint[] = samplePath(pathPoints);
    let pathDistance: number = 0;

    for (let index: number = 0; index < sampledPath.length; index += 1) {
        const tangent: RoadPoint | null = getPathTangent(sampledPath, index);

        if (tangent === null) {
            return {
                corner: sampledPath[index],
                pathDistance,
                sampleIndex: index,
            };
        }

        const outsideCorner: RoadPoint | null = findOutsideVehicleCorner(
            layout,
            sampledPath[index],
            tangent,
            vehicleLength,
            vehicleWidth,
        );

        if (outsideCorner !== null) {
            return {
                corner: outsideCorner,
                pathDistance,
                sampleIndex: index,
            };
        }

        if (index < sampledPath.length - 1) {
            pathDistance += calculateDistance(
                sampledPath[index],
                sampledPath[index + 1],
            );
        }
    }

    return null;
}

const VEHICLE_PATH_SAMPLE_DISTANCE: number = 0.1;

function samplePath(points: readonly RoadPoint[]): readonly RoadPoint[] {
    const sampledPoints: RoadPoint[] = [];

    for (let index: number = 1; index < points.length; index += 1) {
        const startPoint: RoadPoint = points[index - 1];
        const endPoint: RoadPoint = points[index];
        const segmentLength: number = calculateDistance(startPoint, endPoint);
        const sampleCount: number = Math.max(
            1,
            Math.ceil(segmentLength / VEHICLE_PATH_SAMPLE_DISTANCE),
        );

        for (
            let sampleIndex: number = 0;
            sampleIndex < sampleCount;
            sampleIndex += 1
        ) {
            const progress: number = sampleIndex / sampleCount;
            sampledPoints.push({
                x: startPoint.x + (endPoint.x - startPoint.x) * progress,
                z: startPoint.z + (endPoint.z - startPoint.z) * progress,
            });
        }
    }

    sampledPoints.push(points.at(-1)!);
    return sampledPoints;
}

function getPathTangent(
    points: readonly RoadPoint[],
    pointIndex: number,
): RoadPoint | null {
    const previousPoint: RoadPoint = points[Math.max(0, pointIndex - 1)];
    const nextPoint: RoadPoint =
        points[Math.min(points.length - 1, pointIndex + 1)];
    const length: number = calculateDistance(previousPoint, nextPoint);

    return length <= POINT_EQUALITY_EPSILON
        ? null
        : {
              x: (nextPoint.x - previousPoint.x) / length,
              z: (nextPoint.z - previousPoint.z) / length,
          };
}

function findOutsideVehicleCorner(
    layout: RoadPavementLayout,
    centre: RoadPoint,
    tangent: RoadPoint,
    vehicleLength: number,
    vehicleWidth: number,
): RoadPoint | null {
    const normal: RoadPoint = { x: -tangent.z, z: tangent.x };
    const halfLength: number = vehicleLength / 2;
    const halfWidth: number = vehicleWidth / 2;

    for (const longitudinalOffset of [-halfLength, halfLength]) {
        for (const lateralOffset of [-halfWidth, halfWidth]) {
            const corner: RoadPoint = {
                x:
                    centre.x +
                    tangent.x * longitudinalOffset +
                    normal.x * lateralOffset,
                z:
                    centre.z +
                    tangent.z * longitudinalOffset +
                    normal.z * lateralOffset,
            };

            if (!isPointOnRenderedPavement(layout, corner)) {
                return corner;
            }
        }
    }

    return null;
}

type PavementTriangle = readonly [RoadPoint, RoadPoint, RoadPoint];

/**
 * Groups pavement triangles into uniform cells for point containment queries.
 */
interface PavementIndex {
    readonly cells: ReadonlyMap<number, readonly PavementTriangle[]>;
    /**
     * Near-degenerate or very large triangles that are checked for every point.
     */
    readonly unboundedTriangles: readonly PavementTriangle[];
}

const PAVEMENT_INDEX_CELL_SIZE: number = 2;
const PAVEMENT_INDEX_MAX_CELLS_PER_TRIANGLE: number = 4096;
/**
 * Spreads cell rows in the numeric key; a collision only merges two buckets.
 */
const PAVEMENT_INDEX_ROW_STRIDE: number = 1_000_003;

/**
 * Caches the pavement index per immutable render layout.
 * Containment checks run for every sampled vehicle corner, so rebuilding strip
 * offsets and polygon triangulations, or scanning every road section per point,
 * would make lane graph construction quadratic in the number of road sections.
 */
const pavementIndexByLayout: WeakMap<RoadPavementLayout, PavementIndex> =
    new WeakMap();

function isPointOnRenderedPavement(
    layout: RoadPavementLayout,
    point: RoadPoint,
): boolean {
    const index: PavementIndex = getPavementIndex(layout);
    const cellTriangles: readonly PavementTriangle[] | undefined =
        index.cells.get(
            getPavementCellKey(
                getPavementCellCoordinate(point.x),
                getPavementCellCoordinate(point.z),
            ),
        );

    return (
        (cellTriangles !== undefined &&
            isPointInsideAnyTriangle(point, cellTriangles)) ||
        isPointInsideAnyTriangle(point, index.unboundedTriangles)
    );
}

/**
 * Tests a circular footprint against rendered road and junction pavement.
 */
export function doesCircleIntersectRenderedPavement(
    layout: RoadPavementLayout,
    center: RoadPoint,
    radius: number,
): boolean {
    const index = getPavementIndex(layout);
    const triangles = new Set(index.unboundedTriangles);
    const minX = getPavementCellCoordinate(center.x - radius);
    const maxX = getPavementCellCoordinate(center.x + radius);
    const minZ = getPavementCellCoordinate(center.z - radius);
    const maxZ = getPavementCellCoordinate(center.z + radius);
    for (let x = minX; x <= maxX; x += 1) {
        for (let z = minZ; z <= maxZ; z += 1) {
            for (const triangle of index.cells.get(getPavementCellKey(x, z)) ??
                []) {
                triangles.add(triangle);
            }
        }
    }
    return [...triangles].some(
        (triangle) =>
            isPointInsideTriangle(
                center,
                triangle[0],
                triangle[1],
                triangle[2],
            ) ||
            triangle.some(
                (point, index) =>
                    distanceToSegment(
                        center,
                        point,
                        triangle[(index + 1) % 3],
                    ) <= radius,
            ),
    );
}

/** Returns the distance from a point to a straight line segment. */
export function distanceToSegment(
    point: RoadPoint,
    start: RoadPoint,
    end: RoadPoint,
): number {
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const lengthSquared = dx * dx + dz * dz;
    const projection =
        lengthSquared === 0
            ? 0
            : Math.max(
                  0,
                  Math.min(
                      1,
                      ((point.x - start.x) * dx + (point.z - start.z) * dz) /
                          lengthSquared,
                  ),
              );
    return Math.hypot(
        point.x - start.x - dx * projection,
        point.z - start.z - dz * projection,
    );
}

function isPointInsideAnyTriangle(
    point: RoadPoint,
    triangles: readonly PavementTriangle[],
): boolean {
    for (const triangle of triangles) {
        if (
            isPointInsideTriangle(point, triangle[0], triangle[1], triangle[2])
        ) {
            return true;
        }
    }

    return false;
}

function getPavementIndex(layout: RoadPavementLayout): PavementIndex {
    const cachedIndex: PavementIndex | undefined =
        pavementIndexByLayout.get(layout);

    if (cachedIndex !== undefined) {
        return cachedIndex;
    }

    const triangles: PavementTriangle[] = [];

    for (const section of layout.sections) {
        const descriptor = getRoadProfileDescriptor(section.profile);
        appendRoadStripTriangles(
            triangles,
            section.pathPoints,
            descriptor.rightBoundaryOffset,
            descriptor.leftBoundaryOffset,
            descriptor.rightBoundaryOffset,
            descriptor.leftBoundaryOffset,
        );
        if (section.hasStartCap) {
            appendLayoutEndCapTriangles(
                triangles,
                section.pathPoints,
                section.profile,
                'start',
            );
        }
        if (section.hasEndCap) {
            appendLayoutEndCapTriangles(
                triangles,
                section.pathPoints,
                section.profile,
                'end',
            );
        }
    }

    for (const junction of layout.junctions) {
        if (junction.pathPoints === null) {
            appendPolygonTriangles(triangles, junction.points);
        } else if (junction.pathProfiles !== null) {
            const startDescriptor = getRoadProfileDescriptor(
                junction.pathProfiles[0],
            );
            const endDescriptor = getRoadProfileDescriptor(
                junction.pathProfiles[1],
            );
            appendRoadStripTriangles(
                triangles,
                junction.pathPoints,
                startDescriptor.rightBoundaryOffset,
                startDescriptor.leftBoundaryOffset,
                endDescriptor.rightBoundaryOffset,
                endDescriptor.leftBoundaryOffset,
            );
        }
    }

    for (const { points } of layout.turningCircles ?? []) {
        appendPolygonTriangles(triangles, points);
    }

    const index: PavementIndex = createPavementIndex(triangles);
    pavementIndexByLayout.set(layout, index);

    return index;
}

function appendLayoutEndCapTriangles(
    triangles: PavementTriangle[],
    path: readonly RoadPoint[],
    profile: RoadProfileDefinition,
    endpoint: 'start' | 'end',
): void {
    appendEndCapTriangles(triangles, path, profile, endpoint);
}

function createPavementIndex(
    triangles: readonly PavementTriangle[],
): PavementIndex {
    const cells: Map<number, PavementTriangle[]> = new Map();
    const unboundedTriangles: PavementTriangle[] = [];

    for (const triangle of triangles) {
        const margin: number | null =
            calculateTriangleContainmentMargin(triangle);

        if (margin === null) {
            unboundedTriangles.push(triangle);
            continue;
        }

        const minimumCellX: number = getPavementCellCoordinate(
            Math.min(triangle[0].x, triangle[1].x, triangle[2].x) - margin,
        );
        const maximumCellX: number = getPavementCellCoordinate(
            Math.max(triangle[0].x, triangle[1].x, triangle[2].x) + margin,
        );
        const minimumCellZ: number = getPavementCellCoordinate(
            Math.min(triangle[0].z, triangle[1].z, triangle[2].z) - margin,
        );
        const maximumCellZ: number = getPavementCellCoordinate(
            Math.max(triangle[0].z, triangle[1].z, triangle[2].z) + margin,
        );

        if (
            (maximumCellX - minimumCellX + 1) *
                (maximumCellZ - minimumCellZ + 1) >
            PAVEMENT_INDEX_MAX_CELLS_PER_TRIANGLE
        ) {
            unboundedTriangles.push(triangle);
            continue;
        }

        for (
            let cellX: number = minimumCellX;
            cellX <= maximumCellX;
            cellX += 1
        ) {
            for (
                let cellZ: number = minimumCellZ;
                cellZ <= maximumCellZ;
                cellZ += 1
            ) {
                const key: number = getPavementCellKey(cellX, cellZ);
                const cellTriangles: PavementTriangle[] | undefined =
                    cells.get(key);

                if (cellTriangles === undefined) {
                    cells.set(key, [triangle]);
                } else {
                    cellTriangles.push(triangle);
                }
            }
        }
    }

    return { cells, unboundedTriangles };
}

/**
 * Returns how far outside its bounding box isPointInsideTriangle can accept a
 * point.
 * The three edge cross products sum to twice the signed area, so with the
 * epsilon tolerance every barycentric coordinate stays within [-delta, 1 + 2 *
 * delta] for delta = epsilon / |2A|.
 * The accepted point is therefore at most 3 * delta * extent outside the box.
 * Returns null for near-degenerate triangles, whose tolerance region is
 * unbounded.
 */
function calculateTriangleContainmentMargin(
    triangle: PavementTriangle,
): number | null {
    const doubleArea: number = Math.abs(
        crossProduct(
            subtractPoints(triangle[1], triangle[0]),
            subtractPoints(triangle[2], triangle[0]),
        ),
    );

    if (doubleArea <= 3 * POINT_EQUALITY_EPSILON) {
        return null;
    }

    const extent: number = Math.max(
        Math.max(triangle[0].x, triangle[1].x, triangle[2].x) -
            Math.min(triangle[0].x, triangle[1].x, triangle[2].x),
        Math.max(triangle[0].z, triangle[1].z, triangle[2].z) -
            Math.min(triangle[0].z, triangle[1].z, triangle[2].z),
    );
    const delta: number = POINT_EQUALITY_EPSILON / doubleArea;

    // Doubling the bound absorbs floating-point rounding of the cross products.
    return 2 * (3 * delta * extent) + POINT_EQUALITY_EPSILON;
}

function getPavementCellCoordinate(value: number): number {
    return Math.floor(value / PAVEMENT_INDEX_CELL_SIZE);
}

function getPavementCellKey(cellX: number, cellZ: number): number {
    return cellX * PAVEMENT_INDEX_ROW_STRIDE + cellZ;
}

function appendRoadStripTriangles(
    triangles: PavementTriangle[],
    pathPoints: readonly RoadPoint[],
    initialRightOffset: number,
    initialLeftOffset: number,
    finalRightOffset: number,
    finalLeftOffset: number,
): void {
    const progresses: readonly number[] = calculatePathProgresses(pathPoints);

    for (let index: number = 1; index < pathPoints.length; index += 1) {
        const startRightOffset: number = interpolateRoadWidth(
            initialRightOffset,
            finalRightOffset,
            progresses[index - 1],
        );
        const startLeftOffset: number = interpolateRoadWidth(
            initialLeftOffset,
            finalLeftOffset,
            progresses[index - 1],
        );
        const endRightOffset: number = interpolateRoadWidth(
            initialRightOffset,
            finalRightOffset,
            progresses[index],
        );
        const endLeftOffset: number = interpolateRoadWidth(
            initialLeftOffset,
            finalLeftOffset,
            progresses[index],
        );
        const startLeft: RoadPoint = calculatePathOffsetPoint(
            pathPoints,
            index - 1,
            startRightOffset,
        );
        const startRight: RoadPoint = calculatePathOffsetPoint(
            pathPoints,
            index - 1,
            startLeftOffset,
        );
        const endLeft: RoadPoint = calculatePathOffsetPoint(
            pathPoints,
            index,
            endRightOffset,
        );
        const endRight: RoadPoint = calculatePathOffsetPoint(
            pathPoints,
            index,
            endLeftOffset,
        );

        triangles.push(
            [startLeft, startRight, endLeft],
            [startRight, endRight, endLeft],
        );
    }
}

function calculatePathProgresses(
    points: readonly RoadPoint[],
): readonly number[] {
    const distances: number[] = [0];

    for (let index: number = 1; index < points.length; index += 1) {
        distances.push(
            distances[index - 1] +
                calculateDistance(points[index - 1], points[index]),
        );
    }

    const pathLength: number = distances.at(-1) ?? 0;

    return pathLength <= POINT_EQUALITY_EPSILON
        ? distances.map(() => 0)
        : distances.map((distance: number) => distance / pathLength);
}

function interpolateRoadWidth(
    startWidth: number,
    endWidth: number,
    progress: number,
): number {
    const smoothedProgress: number = progress * progress * (3 - 2 * progress);

    return startWidth + (endWidth - startWidth) * smoothedProgress;
}

function appendPolygonTriangles(
    triangles: PavementTriangle[],
    polygon: readonly RoadPoint[],
): void {
    const indices: readonly number[] = triangulateRoadPolygon(polygon);

    for (let index: number = 0; index < indices.length; index += 3) {
        triangles.push([
            polygon[indices[index]],
            polygon[indices[index + 1]],
            polygon[indices[index + 2]],
        ]);
    }
}
