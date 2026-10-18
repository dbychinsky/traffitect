import type {
    IntegerPoint,
    IntegerPolygon,
    IntegerRegion,
} from '#/geometry/clipper2Adapter';
import type { LatticeTriangle } from '#/geometry/roadGeometryTypes';

/** A typed result from the geometry-only triangulator. */
export type TriangulationResult =
    | { readonly ok: true; readonly value: readonly LatticeTriangle[] }
    | { readonly ok: false; readonly error: string };

/** Triangulates every component while preserving holes and exact lattice area. */
export function triangulateRegion(region: IntegerRegion): TriangulationResult {
    const triangles: LatticeTriangle[] = [];
    for (const [componentIndex, component] of region.components.entries()) {
        const componentTriangles = triangulateComponent(
            component,
            componentIndex,
        );
        if (!componentTriangles.ok) {
            return componentTriangles;
        }
        triangles.push(...componentTriangles.value);
    }
    return { ok: true, value: triangles };
}

function triangulateComponent(
    component: IntegerPolygon,
    componentIndex: number,
): TriangulationResult {
    const mergedRing = bridgeHoles(component.outer, component.holes ?? []);
    if (!mergedRing.ok) {
        return mergedRing;
    }
    const triangles = earClip(
        mergedRing.value,
        componentIndex,
        (component.holes ?? []).length === 0,
    );
    if (!triangles.ok) {
        return triangles;
    }
    const expectedArea = polygonAreaTwice(component);
    const actualArea = triangles.value.reduce(
        (total, triangle) => total + triangleAreaTwice(triangle.vertices),
        0n,
    );
    if (expectedArea !== actualArea) {
        return {
            ok: false,
            error: `Triangulation area mismatch: expected ${expectedArea}, got ${actualArea}.`,
        };
    }
    return triangles;
}

function bridgeHoles(
    outer: readonly IntegerPoint[],
    holes: readonly (readonly IntegerPoint[])[],
):
    | { readonly ok: true; readonly value: IntegerPoint[] }
    | {
          readonly ok: false;
          readonly error: string;
      } {
    let mergedRing: IntegerPoint[] = simplifyRing(
        ensureCounterClockwise(outer),
    );
    const pendingHoles: IntegerPoint[][] = holes.map((hole) =>
        simplifyRing(ensureClockwise(hole)),
    );
    while (pendingHoles.length > 0) {
        const hole = pendingHoles.shift()!;
        const holeIndex = rightmostVertexIndex(hole);
        const outerIndex = findVisibleBridgeVertex(
            mergedRing,
            hole,
            holeIndex,
            pendingHoles,
        );
        if (outerIndex === undefined) {
            return {
                ok: false,
                error: 'No visible bridge exists between an outer ring and hole.',
            };
        }
        mergedRing = simplifyRing(
            spliceBridge(mergedRing, outerIndex, hole, holeIndex),
        );
    }
    return { ok: true, value: mergedRing };
}

function findVisibleBridgeVertex(
    outer: readonly IntegerPoint[],
    hole: readonly IntegerPoint[],
    holeIndex: number,
    pendingHoles: readonly (readonly IntegerPoint[])[],
): number | undefined {
    const holePoint = hole[holeIndex]!;
    const candidates = outer
        .map((point, index) => ({
            index,
            distance: squaredDistance(holePoint, point),
        }))
        .sort((first, second) => first.distance - second.distance);
    return candidates.find(({ index }) => {
        const outerPoint = outer[index]!;
        const midpoint = midpointOf(holePoint, outerPoint);
        return (
            pointInRing(midpoint, outer) &&
            !pendingHoles.some((pendingHole) =>
                pointInRing(midpoint, pendingHole),
            ) &&
            !ringBridgeIntersects(outer, holePoint, outerPoint, index) &&
            !ringBridgeIntersects(hole, holePoint, outerPoint, holeIndex) &&
            !pendingHoles.some((pendingHole) =>
                ringBridgeIntersects(pendingHole, holePoint, outerPoint),
            )
        );
    })?.index;
}

function ringBridgeIntersects(
    ring: readonly IntegerPoint[],
    first: IntegerPoint,
    second: IntegerPoint,
    allowedIndex?: number,
): boolean {
    for (let index = 0; index < ring.length; index += 1) {
        const edgeStart = ring[index]!;
        const edgeEnd = ring[(index + 1) % ring.length]!;
        if (
            allowedIndex !== undefined &&
            (index === allowedIndex ||
                (index + 1) % ring.length === allowedIndex)
        ) {
            continue;
        }
        if (segmentsIntersect(first, second, edgeStart, edgeEnd)) {
            return true;
        }
    }
    return false;
}

function spliceBridge(
    outer: readonly IntegerPoint[],
    outerIndex: number,
    hole: readonly IntegerPoint[],
    holeIndex: number,
): IntegerPoint[] {
    const holePath = [...hole.slice(holeIndex), ...hole.slice(0, holeIndex)];
    return [
        ...outer.slice(0, outerIndex + 1),
        ...holePath,
        holePath[0]!,
        ...outer.slice(outerIndex),
    ];
}

function earClip(
    ring: readonly IntegerPoint[],
    componentIndex: number,
    validateDiagonal: boolean,
): TriangulationResult {
    const vertices: IntegerPoint[] = [...ring];
    const triangles: LatticeTriangle[] = [];
    let guard = vertices.length * vertices.length;
    while (vertices.length > 3 && guard > 0) {
        guard -= 1;
        const earIndex = vertices.findIndex((_, index) =>
            isEar(vertices, index, validateDiagonal),
        );
        if (earIndex < 0) {
            return {
                ok: false,
                error: 'No valid ear remains while triangulating a region.',
            };
        }
        const previousIndex =
            (earIndex + vertices.length - 1) % vertices.length;
        const nextIndex = (earIndex + 1) % vertices.length;
        triangles.push({
            componentIndex,
            vertices: [
                vertices[previousIndex]!,
                vertices[earIndex]!,
                vertices[nextIndex]!,
            ],
        });
        vertices.splice(earIndex, 1);
    }
    if (vertices.length !== 3 || triangleAreaTwice(vertices) <= 0n) {
        return {
            ok: false,
            error: 'The final triangulation triangle is degenerate.',
        };
    }
    triangles.push({
        componentIndex,
        vertices: [vertices[0]!, vertices[1]!, vertices[2]!],
    });
    return { ok: true, value: triangles };
}

function isEar(
    vertices: readonly IntegerPoint[],
    index: number,
    validateDiagonal: boolean,
): boolean {
    const previous = vertices[(index + vertices.length - 1) % vertices.length]!;
    const current = vertices[index]!;
    const next = vertices[(index + 1) % vertices.length]!;
    if (cross(previous, current, next) <= 0n) {
        return false;
    }
    if (
        validateDiagonal &&
        !isInternalDiagonal(previous, next, vertices, index)
    ) {
        return false;
    }
    return !vertices.some(
        (point, pointIndex) =>
            pointIndex !== index &&
            pointIndex !== (index + vertices.length - 1) % vertices.length &&
            pointIndex !== (index + 1) % vertices.length &&
            pointInTriangle(point, previous, current, next),
    );
}

function isInternalDiagonal(
    first: IntegerPoint,
    second: IntegerPoint,
    vertices: readonly IntegerPoint[],
    currentIndex: number,
): boolean {
    const previousIndex =
        (currentIndex + vertices.length - 1) % vertices.length;
    const nextIndex = (currentIndex + 1) % vertices.length;
    for (let index = 0; index < vertices.length; index += 1) {
        const edgeStartIndex = index;
        const edgeEndIndex = (index + 1) % vertices.length;
        if (
            edgeStartIndex === previousIndex ||
            edgeEndIndex === previousIndex ||
            edgeStartIndex === nextIndex ||
            edgeEndIndex === nextIndex
        ) {
            continue;
        }
        if (
            segmentsIntersect(
                first,
                second,
                vertices[edgeStartIndex]!,
                vertices[edgeEndIndex]!,
            )
        ) {
            return false;
        }
    }
    return pointInRing(midpointOf(first, second), vertices);
}

function pointInTriangle(
    point: IntegerPoint,
    first: IntegerPoint,
    second: IntegerPoint,
    third: IntegerPoint,
): boolean {
    const firstCross = cross(first, second, point);
    const secondCross = cross(second, third, point);
    const thirdCross = cross(third, first, point);
    return firstCross > 0n && secondCross > 0n && thirdCross > 0n;
}

function ensureCounterClockwise(ring: readonly IntegerPoint[]): IntegerPoint[] {
    return signedAreaTwice(ring) >= 0n ? [...ring] : [...ring].reverse();
}

function ensureClockwise(ring: readonly IntegerPoint[]): IntegerPoint[] {
    return signedAreaTwice(ring) <= 0n ? [...ring] : [...ring].reverse();
}

function simplifyRing(ring: readonly IntegerPoint[]): IntegerPoint[] {
    const simplified: IntegerPoint[] = [];
    for (const point of ring) {
        if (
            simplified.at(-1)?.x === point.x &&
            simplified.at(-1)?.z === point.z
        ) {
            continue;
        }
        simplified.push(point);
    }
    let changed = true;
    while (changed && simplified.length > 3) {
        changed = false;
        for (let index = 0; index < simplified.length; index += 1) {
            const previous =
                simplified[
                    (index + simplified.length - 1) % simplified.length
                ]!;
            const current = simplified[index]!;
            const next = simplified[(index + 1) % simplified.length]!;
            if (
                cross(previous, current, next) === 0n &&
                isBetween(previous, current, next)
            ) {
                simplified.splice(index, 1);
                changed = true;
                break;
            }
        }
    }
    return simplified;
}

function isBetween(
    first: IntegerPoint,
    middle: IntegerPoint,
    second: IntegerPoint,
): boolean {
    return (
        (middle.x - first.x) * (middle.x - second.x) +
            (middle.z - first.z) * (middle.z - second.z) <=
        0
    );
}

function rightmostVertexIndex(ring: readonly IntegerPoint[]): number {
    return ring.reduce(
        (bestIndex, point, index) =>
            point.x > ring[bestIndex]!.x ||
            (point.x === ring[bestIndex]!.x && point.z < ring[bestIndex]!.z)
                ? index
                : bestIndex,
        0,
    );
}

function pointInRing(
    point: IntegerPoint,
    ring: readonly IntegerPoint[],
): boolean {
    let inside = false;
    for (
        let index = 0, previous = ring.length - 1;
        index < ring.length;
        previous = index++
    ) {
        const currentPoint = ring[index]!;
        const previousPoint = ring[previous]!;
        const crosses =
            currentPoint.z > point.z !== previousPoint.z > point.z &&
            point.x <
                ((previousPoint.x - currentPoint.x) *
                    (point.z - currentPoint.z)) /
                    (previousPoint.z - currentPoint.z) +
                    currentPoint.x;
        if (crosses) {
            inside = !inside;
        }
    }
    return inside;
}

function segmentsIntersect(
    firstStart: IntegerPoint,
    firstEnd: IntegerPoint,
    secondStart: IntegerPoint,
    secondEnd: IntegerPoint,
): boolean {
    const firstOrientations = [
        cross(firstStart, firstEnd, secondStart),
        cross(firstStart, firstEnd, secondEnd),
    ];
    const secondOrientations = [
        cross(secondStart, secondEnd, firstStart),
        cross(secondStart, secondEnd, firstEnd),
    ];
    if (
        firstOrientations[0] === 0n &&
        firstOrientations[1] === 0n &&
        secondOrientations[0] === 0n &&
        secondOrientations[1] === 0n
    ) {
        return (
            rangesOverlap(
                firstStart.x,
                firstEnd.x,
                secondStart.x,
                secondEnd.x,
            ) &&
            rangesOverlap(firstStart.z, firstEnd.z, secondStart.z, secondEnd.z)
        );
    }
    return (
        signsDifferOrTouch(firstOrientations[0]!, firstOrientations[1]!) &&
        signsDifferOrTouch(secondOrientations[0]!, secondOrientations[1]!)
    );
}

function signsDifferOrTouch(first: bigint, second: bigint): boolean {
    return (first <= 0n && second >= 0n) || (first >= 0n && second <= 0n);
}

function rangesOverlap(
    firstStart: number,
    firstEnd: number,
    secondStart: number,
    secondEnd: number,
): boolean {
    return (
        Math.max(
            Math.min(firstStart, firstEnd),
            Math.min(secondStart, secondEnd),
        ) <=
        Math.min(
            Math.max(firstStart, firstEnd),
            Math.max(secondStart, secondEnd),
        )
    );
}

function midpointOf(first: IntegerPoint, second: IntegerPoint): IntegerPoint {
    return {
        x: (first.x + second.x) / 2,
        z: (first.z + second.z) / 2,
    };
}

function squaredDistance(first: IntegerPoint, second: IntegerPoint): number {
    return (first.x - second.x) ** 2 + (first.z - second.z) ** 2;
}

function cross(
    first: IntegerPoint,
    second: IntegerPoint,
    third: IntegerPoint,
): bigint {
    return (
        BigInt(second.x - first.x) * BigInt(third.z - first.z) -
        BigInt(second.z - first.z) * BigInt(third.x - first.x)
    );
}

function signedAreaTwice(ring: readonly IntegerPoint[]): bigint {
    let area = 0n;
    for (let index = 0; index < ring.length; index += 1) {
        const first = ring[index]!;
        const second = ring[(index + 1) % ring.length]!;
        area += BigInt(first.x) * BigInt(second.z);
        area -= BigInt(second.x) * BigInt(first.z);
    }
    return area;
}

function polygonAreaTwice(polygon: IntegerPolygon): bigint {
    return (
        absoluteAreaTwice(polygon.outer) -
        (polygon.holes ?? []).reduce(
            (total, hole) => total + absoluteAreaTwice(hole),
            0n,
        )
    );
}

function absoluteAreaTwice(ring: readonly IntegerPoint[]): bigint {
    const area = signedAreaTwice(ring);
    return area < 0n ? -area : area;
}

function triangleAreaTwice(
    vertices:
        | readonly [IntegerPoint, IntegerPoint, IntegerPoint]
        | readonly IntegerPoint[],
): bigint {
    return cross(vertices[0]!, vertices[1]!, vertices[2]!);
}
