import {
    booleanOpWithPolyTree,
    ClipType,
    FillRule,
    type Path64,
    type Paths64,
    PolyPath64,
    PolyTree64,
    triangulate as triangulatePaths,
    TriangulateResult,
} from 'clipper2-ts';

/** World distance represented by one experiment lattice step. */
export const SNAP_GRID = 1e-5;

/** An integer point passed to Clipper2 without a floating-point conversion. */
export interface IntegerPoint {
    readonly x: number;
    readonly z: number;
}

/** A polygon with an outer ring and optional holes on the same integer lattice. */
export interface IntegerPolygon {
    readonly outer: readonly IntegerPoint[];
    readonly holes?: readonly (readonly IntegerPoint[])[];
}

/** A disconnected polygon region preserving holes. */
export interface IntegerRegion {
    readonly components: readonly IntegerPolygon[];
}

/** One positive-area triangle returned by the Clipper2 constrained triangulator. */
export interface IntegerTriangle {
    readonly vertices: readonly [IntegerPoint, IntegerPoint, IntegerPoint];
}

/** A typed adapter failure returned instead of an empty successful geometry. */
export interface Clipper2Error {
    readonly code:
        'INVALID_COORDINATE' | 'CLIPPER_FAILURE' | 'POSITIVE_AREA_LOST';
    readonly message: string;
}

/** The result contract shared by all adapter operations. */
export type Clipper2Result<T> =
    | { readonly ok: true; readonly value: T }
    | { readonly ok: false; readonly error: Clipper2Error };

/** One owner input used by deterministic priority partitioning. */
export interface OwnershipInput {
    readonly ownerId: string;
    readonly polygons: readonly IntegerPolygon[];
}

/** One owner result after subtracting all earlier owners. */
export interface OwnershipResult {
    readonly ownerId: string;
    readonly region: IntegerRegion;
}

class InvalidCoordinateError extends Error {}

/** Unions integer polygon operands and preserves holes and components. */
export function union(
    polygons: readonly IntegerPolygon[],
): Clipper2Result<IntegerRegion> {
    return executeBoolean(ClipType.Union, polygons, []);
}

/** Intersects two integer polygon sets. */
export function intersection(
    first: readonly IntegerPolygon[],
    second: readonly IntegerPolygon[],
): Clipper2Result<IntegerRegion> {
    return executeBoolean(ClipType.Intersection, first, second);
}

/** Subtracts the second integer polygon set from the first one. */
export function difference(
    first: readonly IntegerPolygon[],
    second: readonly IntegerPolygon[],
): Clipper2Result<IntegerRegion> {
    return executeBoolean(ClipType.Difference, first, second);
}

/** Computes the symmetric difference of two integer polygon sets. */
export function symmetricDifference(
    first: readonly IntegerPolygon[],
    second: readonly IntegerPolygon[],
): Clipper2Result<IntegerRegion> {
    return executeBoolean(ClipType.Xor, first, second);
}

/** Triangulates one canonical polygon while preserving its holes. */
export function triangulatePolygon(
    polygon: IntegerPolygon,
): Clipper2Result<readonly IntegerTriangle[]> {
    try {
        const paths: Paths64 = [
            toClipperPath(canonicalizeRing(polygon.outer, false)),
            ...(polygon.holes ?? []).map((hole) =>
                toClipperPath(canonicalizeRing(hole, true)),
            ),
        ];
        const result = triangulatePaths(paths, false);
        if (result.result !== TriangulateResult.success) {
            return {
                ok: false,
                error: {
                    code: 'CLIPPER_FAILURE',
                    message: `Clipper2 triangulation failed with result ${result.result}.`,
                },
            };
        }
        const triangles: IntegerTriangle[] = [];
        for (const path of result.solution) {
            if (path.length !== 3) {
                return {
                    ok: false,
                    error: {
                        code: 'CLIPPER_FAILURE',
                        message: 'Clipper2 returned a non-triangular path.',
                    },
                };
            }
            const vertices: [IntegerPoint, IntegerPoint, IntegerPoint] = [
                { x: path[0]!.x, z: path[0]!.y },
                { x: path[1]!.x, z: path[1]!.y },
                { x: path[2]!.x, z: path[2]!.y },
            ];
            if (signedAreaTwice(vertices) <= 0n) {
                return {
                    ok: false,
                    error: {
                        code: 'CLIPPER_FAILURE',
                        message:
                            'Clipper2 returned a degenerate or incorrectly wound triangle.',
                    },
                };
            }
            triangles.push({ vertices });
        }
        return { ok: true, value: triangles };
    } catch (error: unknown) {
        return {
            ok: false,
            error: {
                code: 'CLIPPER_FAILURE',
                message:
                    error instanceof Error
                        ? error.message
                        : 'Clipper2 triangulation failed with an unknown error.',
            },
        };
    }
}

/**
 * Partitions overlapping owners by stable owner ID.
 *
 * The lexicographically earlier owner wins every positive-area overlap. Each
 * result is canonicalized, so input record order cannot change the output.
 */
export function partitionOwnership(
    owners: readonly OwnershipInput[],
): Clipper2Result<readonly OwnershipResult[]> {
    const orderedOwners: OwnershipInput[] = [...owners].sort((first, second) =>
        compareStrings(first.ownerId, second.ownerId),
    );
    let claimed: IntegerRegion = { components: [] };
    const results: OwnershipResult[] = [];
    for (const owner of orderedOwners) {
        const ownerUnion: Clipper2Result<IntegerRegion> = union(owner.polygons);
        if (!ownerUnion.ok) {
            return ownerUnion;
        }
        const owned: Clipper2Result<IntegerRegion> = difference(
            ownerUnion.value.components,
            claimed.components,
        );
        if (!owned.ok) {
            return owned;
        }
        const updatedClaimed: Clipper2Result<IntegerRegion> = union([
            ...claimed.components,
            ...ownerUnion.value.components,
        ]);
        if (!updatedClaimed.ok) {
            return updatedClaimed;
        }
        results.push({ ownerId: owner.ownerId, region: owned.value });
        claimed = updatedClaimed.value;
    }
    return { ok: true, value: results };
}

/** Returns exact doubled area in lattice-coordinate units. */
export function areaTwice(region: IntegerRegion): bigint {
    return region.components.reduce(
        (total, component) =>
            total +
            absRingAreaTwice(component.outer) -
            (component.holes ?? []).reduce(
                (holesTotal, hole) => holesTotal + absRingAreaTwice(hole),
                0n,
            ),
        0n,
    );
}

function executeBoolean(
    operation: ClipType,
    first: readonly IntegerPolygon[],
    second: readonly IntegerPolygon[],
): Clipper2Result<IntegerRegion> {
    try {
        const subjectPaths: Paths64 = polygonsToPaths(first);
        const clipPaths: Paths64 = polygonsToPaths(second);
        const tree: PolyTree64 = new PolyTree64();
        booleanOpWithPolyTree(
            operation,
            subjectPaths,
            clipPaths.length === 0 ? null : clipPaths,
            tree,
            FillRule.NonZero,
        );
        const value: IntegerRegion = canonicalizeTree(tree);
        if (
            operation === ClipType.Union &&
            first.length === 1 &&
            second.length === 0 &&
            areaTwice({ components: first }) > 0n &&
            areaTwice(value) === 0n
        ) {
            return {
                ok: false,
                error: {
                    code: 'POSITIVE_AREA_LOST',
                    message:
                        'Clipper2 dropped a positive-area input polygon during union.',
                },
            };
        }
        return { ok: true, value };
    } catch (error: unknown) {
        return {
            ok: false,
            error: {
                code:
                    error instanceof InvalidCoordinateError
                        ? 'INVALID_COORDINATE'
                        : 'CLIPPER_FAILURE',
                message:
                    error instanceof Error
                        ? error.message
                        : 'Clipper2 failed with an unknown error.',
            },
        };
    }
}

function polygonsToPaths(polygons: readonly IntegerPolygon[]): Paths64 {
    const paths: Paths64 = [];
    for (const polygon of polygons) {
        paths.push(toClipperPath(canonicalizeRing(polygon.outer, false)));
        for (const hole of polygon.holes ?? []) {
            paths.push(toClipperPath(canonicalizeRing(hole, true)));
        }
    }
    return paths;
}

function canonicalizeTree(tree: PolyTree64): IntegerRegion {
    const components: IntegerPolygon[] = [];
    collectOuterComponents(tree, components);
    components.sort(comparePolygons);
    return { components };
}

function collectOuterComponents(
    parent: PolyPath64,
    components: IntegerPolygon[],
): void {
    for (let index = 0; index < parent.count; index += 1) {
        const child: PolyPath64 = parent.child(index);
        if (child.isHole) {
            collectOuterComponents(child, components);
            continue;
        }
        const outerPath: Path64 | null = child.poly;
        if (outerPath === null) {
            continue;
        }
        const outer: IntegerPoint[] = fromClipperPath(outerPath);
        const holes: IntegerPoint[][] = [];
        for (let holeIndex = 0; holeIndex < child.count; holeIndex += 1) {
            const holeNode: PolyPath64 = child.child(holeIndex);
            const hole: Path64 | null = holeNode.poly;
            if (hole !== null && holeNode.isHole) {
                holes.push(canonicalizeRing(fromClipperPath(hole), true));
            }
        }
        components.push({
            outer: canonicalizeRing(outer, false),
            holes: holes.sort(compareRings),
        });
        for (let holeIndex = 0; holeIndex < child.count; holeIndex += 1) {
            const holeNode: PolyPath64 = child.child(holeIndex);
            if (holeNode.isHole) {
                collectOuterComponents(holeNode, components);
            }
        }
    }
}

function toClipperPath(ring: readonly IntegerPoint[]): Path64 {
    return ring.map((point) => ({ x: point.x, y: point.z }));
}

function fromClipperPath(path: Path64): IntegerPoint[] {
    return path.map((point) => ({ x: point.x, z: point.y }));
}

function canonicalizeRing(
    ring: readonly IntegerPoint[],
    shouldBeClockwise: boolean,
): IntegerPoint[] {
    const unique: IntegerPoint[] = [];
    for (const point of ring) {
        assertSafePoint(point);
        if (unique.at(-1)?.x !== point.x || unique.at(-1)?.z !== point.z) {
            unique.push({ x: point.x, z: point.z });
        }
    }
    if (
        unique.length > 1 &&
        unique[0]!.x === unique.at(-1)!.x &&
        unique[0]!.z === unique.at(-1)!.z
    ) {
        unique.pop();
    }
    if (unique.length < 3) {
        throw new Error('A ring must contain at least three unique points.');
    }
    const clockwise: boolean = signedAreaTwice(unique) < 0n;
    const oriented: IntegerPoint[] =
        clockwise === shouldBeClockwise ? unique : [...unique].reverse();
    const start: number = oriented.reduce(
        (best, point, index, points) =>
            comparePoints(point, points[best]!) < 0 ? index : best,
        0,
    );
    return [...oriented.slice(start), ...oriented.slice(0, start)];
}

function assertSafePoint(point: IntegerPoint): void {
    if (
        !Number.isSafeInteger(point.x) ||
        !Number.isSafeInteger(point.z) ||
        Math.abs(point.x) > Number.MAX_SAFE_INTEGER ||
        Math.abs(point.z) > Number.MAX_SAFE_INTEGER
    ) {
        throw new InvalidCoordinateError(
            'All Clipper2 coordinates must be safe integers.',
        );
    }
}

function signedAreaTwice(ring: readonly IntegerPoint[]): bigint {
    let total: bigint = 0n;
    for (let index = 0; index < ring.length; index += 1) {
        const first: IntegerPoint = ring[index]!;
        const second: IntegerPoint = ring[(index + 1) % ring.length]!;
        total += BigInt(first.x) * BigInt(second.z);
        total -= BigInt(second.x) * BigInt(first.z);
    }
    return total;
}

function absRingAreaTwice(ring: readonly IntegerPoint[]): bigint {
    const area: bigint = signedAreaTwice(ring);
    return area < 0n ? -area : area;
}

function comparePoints(first: IntegerPoint, second: IntegerPoint): number {
    if (first.x !== second.x) {
        return first.x < second.x ? -1 : 1;
    }
    if (first.z !== second.z) {
        return first.z < second.z ? -1 : 1;
    }
    return 0;
}

function compareRings(
    first: readonly IntegerPoint[],
    second: readonly IntegerPoint[],
): number {
    const length: number = Math.min(first.length, second.length);
    for (let index = 0; index < length; index += 1) {
        const comparison: number = comparePoints(first[index]!, second[index]!);
        if (comparison !== 0) {
            return comparison;
        }
    }
    return compareCounts(first.length, second.length);
}

function comparePolygons(
    first: IntegerPolygon,
    second: IntegerPolygon,
): number {
    return (
        compareRings(first.outer, second.outer) ||
        compareRingLists(first.holes ?? [], second.holes ?? [])
    );
}

function compareRingLists(
    first: readonly (readonly IntegerPoint[])[],
    second: readonly (readonly IntegerPoint[])[],
): number {
    const length: number = Math.min(first.length, second.length);
    for (let index = 0; index < length; index += 1) {
        const comparison: number = compareRings(first[index]!, second[index]!);
        if (comparison !== 0) {
            return comparison;
        }
    }
    return compareCounts(first.length, second.length);
}

function compareCounts(first: number, second: number): number {
    return first < second ? -1 : first > second ? 1 : 0;
}

function compareStrings(first: string, second: string): number {
    return first < second ? -1 : first > second ? 1 : 0;
}
