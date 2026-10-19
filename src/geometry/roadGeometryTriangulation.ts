import {
    areaTwice,
    difference,
    symmetricDifference,
    triangulatePolygon,
    type IntegerPoint,
    type IntegerRegion,
    union,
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
        const result = triangulatePolygon(component);
        const expectedArea = areaTwice({ components: [component] });
        const primaryTriangles = result.ok ? result.value : undefined;
        const validPrimary =
            primaryTriangles !== undefined &&
            isValidTriangulation(component, primaryTriangles, expectedArea);
        // The Clipper2 TypeScript triangulator can report success while
        // producing invalid triangles for concave polygons and polygons with
        // holes. Use exact integer ear clipping after bridging holes, then
        // validate the fallback with the same area and spatial checks.
        const fallbackTriangles = validPrimary
            ? undefined
            : triangulatePolygonWithHoles(component);
        const validFallback =
            fallbackTriangles !== undefined &&
            isValidTriangulation(component, fallbackTriangles, expectedArea)
                ? fallbackTriangles
                : undefined;
        const selectedTriangles = validPrimary
            ? primaryTriangles
            : validFallback;
        if (selectedTriangles === undefined) {
            return {
                ok: false,
                error: result.ok
                    ? `Triangulation area mismatch: expected ${expectedArea}, got ${triangleArea(result.value)}.`
                    : result.error.message,
            };
        }
        triangles.push(
            ...selectedTriangles.map((triangle) => ({
                componentIndex,
                vertices: triangle.vertices,
            })),
        );
    }
    return { ok: true, value: triangles };
}

function isValidTriangulation(
    component: IntegerRegion['components'][number],
    triangles: readonly {
        readonly vertices: readonly [IntegerPoint, IntegerPoint, IntegerPoint];
    }[],
    expectedArea: bigint,
): boolean {
    if (triangleArea(triangles) !== expectedArea) {
        return false;
    }
    const partitioned = union(
        triangles.map((triangle) => ({ outer: triangle.vertices })),
    );
    if (!partitioned.ok) {
        return false;
    }
    const missing = difference([component], partitioned.value.components);
    const added = difference(partitioned.value.components, [component]);
    const symmetric = symmetricDifference(
        [component],
        partitioned.value.components,
    );
    return (
        missing.ok &&
        added.ok &&
        symmetric.ok &&
        areaTwice(missing.value) === 0n &&
        areaTwice(added.value) === 0n &&
        areaTwice(symmetric.value) === 0n
    );
}

function triangleArea(
    triangles: readonly {
        readonly vertices: readonly [IntegerPoint, IntegerPoint, IntegerPoint];
    }[],
): bigint {
    return triangles.reduce(
        (total, triangle) => total + triangleAreaTwice(triangle.vertices),
        0n,
    );
}

function triangulateSimplePolygon(
    ring: readonly IntegerPoint[],
    requireClearDiagonal = true,
):
    | readonly {
          readonly vertices: readonly [
              IntegerPoint,
              IntegerPoint,
              IntegerPoint,
          ];
      }[]
    | undefined {
    const normalized = normalizeRing(ring);
    if (normalized.length < 3) {
        return undefined;
    }
    const vertices =
        signedRingAreaTwice(normalized) < 0n
            ? [...normalized].reverse()
            : [...normalized];
    const triangles: {
        readonly vertices: readonly [IntegerPoint, IntegerPoint, IntegerPoint];
    }[] = [];
    while (vertices.length > 3) {
        let earFound = false;
        for (let index = 0; index < vertices.length; index += 1) {
            const previousIndex =
                (index + vertices.length - 1) % vertices.length;
            const nextIndex = (index + 1) % vertices.length;
            const previous = vertices[previousIndex]!;
            const current = vertices[index]!;
            const next = vertices[nextIndex]!;
            if (cross(previous, current, next) <= 0n) {
                continue;
            }
            if (
                requireClearDiagonal &&
                !diagonalIsClear(vertices, previousIndex, nextIndex)
            ) {
                continue;
            }
            if (
                vertices.some(
                    (point, pointIndex) =>
                        pointIndex !== previousIndex &&
                        pointIndex !== index &&
                        pointIndex !== nextIndex &&
                        !samePoint(point, previous) &&
                        !samePoint(point, current) &&
                        !samePoint(point, next) &&
                        pointInTriangle(point, previous, current, next),
                )
            ) {
                continue;
            }
            triangles.push({ vertices: [previous, current, next] });
            vertices.splice(index, 1);
            earFound = true;
            break;
        }
        if (!earFound) {
            return undefined;
        }
    }
    const last = vertices as [IntegerPoint, IntegerPoint, IntegerPoint];
    if (cross(last[0]!, last[1]!, last[2]!) <= 0n) {
        return undefined;
    }
    triangles.push({ vertices: last });
    return triangles;
}

function triangulatePolygonWithHoles(
    component: IntegerRegion['components'][number],
): ReturnType<typeof triangulateSimplePolygon> {
    const outer = normalizeRing(component.outer);
    if (outer.length < 3) {
        return undefined;
    }
    let mergedRing = orientRing(outer, false);
    const holes = (component.holes ?? [])
        .map(normalizeRing)
        .filter((hole) => hole.length >= 3)
        .map((hole) => orientRing(hole, true))
        .sort(compareRingStart);
    if (holes.length === 0) {
        return triangulateSimplePolygon(outer);
    }
    for (const hole of holes) {
        const bridge = findVisibleBridge(mergedRing, hole, holes);
        if (bridge === undefined) {
            return undefined;
        }
        mergedRing = mergeHole(mergedRing, hole, bridge);
    }
    // A bridged ring is weakly simple at repeated bridge endpoints. The final
    // exact area and spatial validation guards the resulting ear-clipping set.
    return triangulateSimplePolygon(mergedRing, false);
}

function orientRing(
    ring: readonly IntegerPoint[],
    clockwise: boolean,
): IntegerPoint[] {
    const shouldReverse = signedRingAreaTwice(ring) < 0n !== clockwise;
    return shouldReverse ? [...ring].reverse() : [...ring];
}

function compareRingStart(
    first: readonly IntegerPoint[],
    second: readonly IntegerPoint[],
): number {
    const firstPoint = first.reduce(compareLeftmostPoint);
    const secondPoint = second.reduce(compareLeftmostPoint);
    return firstPoint.x - secondPoint.x || firstPoint.z - secondPoint.z;
}

function compareLeftmostPoint(
    first: IntegerPoint,
    second: IntegerPoint,
): IntegerPoint {
    return first.x < second.x || (first.x === second.x && first.z < second.z)
        ? first
        : second;
}

function findVisibleBridge(
    ring: readonly IntegerPoint[],
    hole: readonly IntegerPoint[],
    allHoles: readonly (readonly IntegerPoint[])[],
): { readonly ringIndex: number; readonly holeIndex: number } | undefined {
    const holeIndices = hole
        .map((point, index) => ({ point, index }))
        .sort(
            (first, second) =>
                first.point.x - second.point.x ||
                first.point.z - second.point.z,
        );
    const ringIndices = ring
        .map((point, index) => ({ point, index }))
        .sort(
            (first, second) =>
                squaredDistance(first.point, holeIndices[0]!.point) -
                    squaredDistance(second.point, holeIndices[0]!.point) ||
                first.point.x - second.point.x ||
                first.point.z - second.point.z,
        );
    for (const holeEntry of holeIndices) {
        for (const ringEntry of ringIndices) {
            if (
                bridgeIsVisible(
                    ring,
                    hole,
                    allHoles,
                    ringEntry.index,
                    holeEntry.index,
                )
            ) {
                return {
                    ringIndex: ringEntry.index,
                    holeIndex: holeEntry.index,
                };
            }
        }
    }
    return undefined;
}

function bridgeIsVisible(
    ring: readonly IntegerPoint[],
    hole: readonly IntegerPoint[],
    allHoles: readonly (readonly IntegerPoint[])[],
    ringIndex: number,
    holeIndex: number,
): boolean {
    const first = ring[ringIndex]!;
    const second = hole[holeIndex]!;
    for (let index = 0; index < ring.length; index += 1) {
        const nextIndex = (index + 1) % ring.length;
        if (
            index === ringIndex ||
            nextIndex === ringIndex ||
            samePoint(ring[index]!, first) ||
            samePoint(ring[nextIndex]!, first)
        ) {
            continue;
        }
        if (segmentsIntersect(first, second, ring[index]!, ring[nextIndex]!)) {
            return false;
        }
    }
    for (let index = 0; index < hole.length; index += 1) {
        const nextIndex = (index + 1) % hole.length;
        if (
            index === holeIndex ||
            nextIndex === holeIndex ||
            samePoint(hole[index]!, second) ||
            samePoint(hole[nextIndex]!, second)
        ) {
            continue;
        }
        if (segmentsIntersect(first, second, hole[index]!, hole[nextIndex]!)) {
            return false;
        }
    }
    for (const otherHole of allHoles) {
        if (otherHole === hole) {
            continue;
        }
        for (let index = 0; index < otherHole.length; index += 1) {
            if (
                segmentsIntersect(
                    first,
                    second,
                    otherHole[index]!,
                    otherHole[(index + 1) % otherHole.length]!,
                )
            ) {
                return false;
            }
        }
    }
    const midpoint = {
        x: (first.x + second.x) / 2,
        z: (first.z + second.z) / 2,
    };
    return pointInRing(midpoint, ring);
}

function mergeHole(
    ring: readonly IntegerPoint[],
    hole: readonly IntegerPoint[],
    bridge: { readonly ringIndex: number; readonly holeIndex: number },
): IntegerPoint[] {
    const holeCycle = [
        ...hole.slice(bridge.holeIndex),
        ...hole.slice(0, bridge.holeIndex),
    ];
    const ringPoint = ring[bridge.ringIndex]!;
    return [
        ...ring.slice(0, bridge.ringIndex + 1),
        ...holeCycle,
        holeCycle[0]!,
        ringPoint,
        ...ring.slice(bridge.ringIndex + 1),
    ];
}

function normalizeRing(ring: readonly IntegerPoint[]): IntegerPoint[] {
    const normalized: IntegerPoint[] = [];
    for (const point of ring) {
        const previous = normalized.at(-1);
        if (previous?.x !== point.x || previous.z !== point.z) {
            normalized.push(point);
        }
    }
    if (
        normalized.length > 1 &&
        normalized[0]!.x === normalized.at(-1)!.x &&
        normalized[0]!.z === normalized.at(-1)!.z
    ) {
        normalized.pop();
    }
    let changed = true;
    while (changed && normalized.length > 3) {
        changed = false;
        for (let index = 0; index < normalized.length; index += 1) {
            const previous =
                normalized[
                    (index + normalized.length - 1) % normalized.length
                ]!;
            const current = normalized[index]!;
            const next = normalized[(index + 1) % normalized.length]!;
            if (
                cross(previous, current, next) === 0n &&
                between(previous, current, next)
            ) {
                normalized.splice(index, 1);
                changed = true;
                break;
            }
        }
    }
    return normalized;
}

function diagonalIsClear(
    vertices: readonly IntegerPoint[],
    firstIndex: number,
    secondIndex: number,
): boolean {
    const first = vertices[firstIndex]!;
    const second = vertices[secondIndex]!;
    for (let index = 0; index < vertices.length; index += 1) {
        const nextIndex = (index + 1) % vertices.length;
        if (
            index === firstIndex ||
            index === secondIndex ||
            nextIndex === firstIndex ||
            nextIndex === secondIndex
        ) {
            continue;
        }
        if (
            segmentsIntersect(
                first,
                second,
                vertices[index]!,
                vertices[nextIndex]!,
            )
        ) {
            return false;
        }
    }
    return true;
}

function segmentsIntersect(
    firstStart: IntegerPoint,
    firstEnd: IntegerPoint,
    secondStart: IntegerPoint,
    secondEnd: IntegerPoint,
): boolean {
    const first = cross(firstStart, firstEnd, secondStart);
    const second = cross(firstStart, firstEnd, secondEnd);
    const third = cross(secondStart, secondEnd, firstStart);
    const fourth = cross(secondStart, secondEnd, firstEnd);
    if (first === 0n && onSegment(firstStart, firstEnd, secondStart)) {
        return true;
    }
    if (second === 0n && onSegment(firstStart, firstEnd, secondEnd)) {
        return true;
    }
    if (third === 0n && onSegment(secondStart, secondEnd, firstStart)) {
        return true;
    }
    if (fourth === 0n && onSegment(secondStart, secondEnd, firstEnd)) {
        return true;
    }
    return first > 0n !== second > 0n && third > 0n !== fourth > 0n;
}

function pointInTriangle(
    point: IntegerPoint,
    first: IntegerPoint,
    second: IntegerPoint,
    third: IntegerPoint,
): boolean {
    return (
        cross(first, second, point) >= 0n &&
        cross(second, third, point) >= 0n &&
        cross(third, first, point) >= 0n
    );
}

function between(
    first: IntegerPoint,
    point: IntegerPoint,
    second: IntegerPoint,
): boolean {
    return onSegment(first, second, point);
}

function onSegment(
    first: IntegerPoint,
    second: IntegerPoint,
    point: IntegerPoint,
): boolean {
    return (
        Math.min(first.x, second.x) <= point.x &&
        point.x <= Math.max(first.x, second.x) &&
        Math.min(first.z, second.z) <= point.z &&
        point.z <= Math.max(first.z, second.z)
    );
}

function samePoint(first: IntegerPoint, second: IntegerPoint): boolean {
    return first.x === second.x && first.z === second.z;
}

function squaredDistance(first: IntegerPoint, second: IntegerPoint): number {
    const x = first.x - second.x;
    const z = first.z - second.z;
    return x * x + z * z;
}

function pointInRing(
    point: { readonly x: number; readonly z: number },
    ring: readonly IntegerPoint[],
): boolean {
    let inside = false;
    for (let index = 0; index < ring.length; index += 1) {
        const first = ring[index]!;
        const second = ring[(index + 1) % ring.length]!;
        if (first.z > point.z !== second.z > point.z) {
            const intersectionX =
                first.x +
                ((second.x - first.x) * (point.z - first.z)) /
                    (second.z - first.z);
            if (point.x < intersectionX) {
                inside = !inside;
            }
        }
    }
    return inside;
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

function signedRingAreaTwice(ring: readonly IntegerPoint[]): bigint {
    let area = 0n;
    for (let index = 0; index < ring.length; index += 1) {
        area += cross(ring[index]!, ring[(index + 1) % ring.length]!, {
            x: 0,
            z: 0,
        });
    }
    return area;
}

function triangleAreaTwice(
    vertices: readonly [
        { x: number; z: number },
        { x: number; z: number },
        { x: number; z: number },
    ],
): bigint {
    const [first, second, third] = vertices;
    return (
        BigInt(second.x - first.x) * BigInt(third.z - first.z) -
        BigInt(second.z - first.z) * BigInt(third.x - first.x)
    );
}
