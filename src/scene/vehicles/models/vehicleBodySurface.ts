import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Matrix4,
    Vector3,
    type Vector3Tuple,
} from 'three';
import {
    mergeVertices,
    toCreasedNormals,
} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehicleFinish } from '#/scene/vehicles/models/vehicleBodyFinishes';

/** Faces that meet at a smaller angle look like one rounded surface. */
const BODY_CREASE_ANGLE: number = (55 * Math.PI) / 180;
/** Rounds small parts completely, which also needs the fewest vertices. */
export const ROUND_CREASE_ANGLE: number = Math.PI * 0.6;

const MINIMUM_AREA: number = 1e-9;
/** `toCreasedNormals` joins vertices closer than 0.01, so it needs scale. */
const SMOOTHING_SCALE: number = 1000;
/** Distance for the numerical normal of a surface. */
const NORMAL_STEP: number = 0.0004;
/** Border height of raised patches, slightly inside the body. */
const RAISED_BASE: number = -0.0008;
/** Longest straight piece of a line that follows a curved surface. */
const MAXIMUM_LINE_STEP: number = 0.012;

interface Face {
    readonly corners: readonly Vector3Tuple[];
    readonly finish: VehicleFinish;
}

/** Contains a position on a surface as two distances along it. */
export type SurfacePoint = readonly [a: number, b: number];

/** Describes a curved part of a body, onto which details are projected. */
export interface BodySurfaceMap {
    readonly at: (a: number, b: number) => Vector3Tuple;
    /** Rough outward direction, which orients the normals. */
    readonly outward: Vector3Tuple;
}

/** Collects coloured faces and turns them into one softly shaded geometry. */
export interface SurfaceBuilder {
    /** Adds a face on the right side and its mirror image on the left side. */
    readonly addMirrored: (
        finish: VehicleFinish,
        corners: readonly Vector3Tuple[],
    ) => void;
    readonly addQuad: (
        finish: VehicleFinish,
        corners: readonly Vector3Tuple[],
    ) => void;
    readonly build: () => BufferGeometry;
}

/** Describes a detail that lies on a surface, for example a lamp. */
export interface SurfacePatch {
    readonly finish: VehicleFinish;
    /** Position of the upper edge for a position along the patch. */
    readonly high: (a: number) => number;
    readonly isMirrored?: boolean;
    readonly low: (a: number) => number;
    /** Height above the surface. */
    readonly offset: number;
    /** Closes the edges of a raised patch, which rounds them. */
    readonly isRaised?: boolean;
    readonly rows?: number;
    /** Positions across the patch where the surface below it bends. */
    readonly folds?: (a: number) => readonly number[];
    /** Positions along the patch in ascending order. */
    readonly stations: readonly number[];
}

/** Describes a thin line on a surface, for example a panel seam. */
export interface SurfaceLine {
    readonly finish: VehicleFinish;
    readonly isClosed?: boolean;
    readonly isMirrored?: boolean;
    readonly isRaised?: boolean;
    readonly offset: number;
    readonly points: readonly SurfacePoint[];
    readonly width: number;
}

/**
 * Creates a builder for faces with three or four counter-clockwise corners.
 *
 * Neighbouring faces share their normals below the crease angle, so a few flat
 * faces read as a rounded body.
 */
export function createSurfaceBuilder(
    creaseAngle: number = BODY_CREASE_ANGLE,
): SurfaceBuilder {
    const faces: Face[] = [];
    const mirroredFaces: Face[] = [];

    return {
        addMirrored: (finish, corners) => {
            faces.push({ corners, finish });
            mirroredFaces.push({
                corners: corners.map(mirror).reverse(),
                finish,
            });
        },
        addQuad: (finish, corners) => {
            faces.push({ corners, finish });
        },
        // One side after the other keeps neighbouring faces together. The
        // graphics card then reuses vertices, which halves its work.
        build: () => buildFaces([...faces, ...mirroredFaces], creaseAngle),
    };
}

function buildFaces(
    faces: readonly Face[],
    creaseAngle: number,
): BufferGeometry {
    const positions: number[] = [];
    const colors: number[] = [];
    const finishes: number[] = [];

    for (const { corners, finish } of faces) {
        const { b, g, r }: Color = new Color(finish.color);
        for (let last: number = 2; last < corners.length; last += 1) {
            const triangle: readonly Vector3Tuple[] = [
                corners[0],
                corners[last - 1],
                corners[last],
            ];
            // Faces without an area in the arches have no normal.
            if (getArea(triangle) < MINIMUM_AREA) continue;

            for (const corner of triangle) {
                positions.push(...corner);
                colors.push(r, g, b);
                finishes.push(finish.isPainted === true ? 1 : 0, finish.gloss);
            }
        }
    }

    const flat: BufferGeometry = new BufferGeometry();
    flat.setAttribute('position', new Float32BufferAttribute(positions, 3));
    flat.setAttribute('color', new Float32BufferAttribute(colors, 3));
    flat.setAttribute('finish', new Float32BufferAttribute(finishes, 2));
    flat.scale(SMOOTHING_SCALE, SMOOTHING_SCALE, SMOOTHING_SCALE);
    const creased: BufferGeometry = toCreasedNormals(flat, creaseAngle);
    // A uniform scale keeps the normals.
    creased
        .getAttribute('position')
        .applyMatrix4(
            new Matrix4().makeScale(
                1 / SMOOTHING_SCALE,
                1 / SMOOTHING_SCALE,
                1 / SMOOTHING_SCALE,
            ),
        );
    const geometry: BufferGeometry = mergeVertices(creased);
    flat.dispose();
    creased.dispose();

    return geometry;
}

/** Adds a patch that follows a curved surface. */
export function addPatch(
    builder: SurfaceBuilder,
    surface: BodySurfaceMap,
    {
        finish,
        folds,
        high,
        isMirrored = true,
        isRaised = false,
        low,
        offset,
        rows = 1,
        stations,
    }: SurfacePatch,
): void {
    const grid: SurfacePoint[][] = stations.map((a) => {
        const from: number = low(a);
        const to: number = high(a);
        // Folds outside the patch collapse to its border.
        const inside: readonly number[] =
            folds?.(a).map((b) => Math.min(Math.max(b, from), to)) ??
            getSteps(from, to, rows).slice(1, -1);

        return [from, ...inside, to].map((b): SurfacePoint => [a, b]);
    });
    addGrid(builder, surface, grid, { finish, isMirrored, isRaised, offset });
}

/** Adds a line of constant width that follows a curved surface. */
export function addLine(
    builder: SurfaceBuilder,
    surface: BodySurfaceMap,
    {
        finish,
        isClosed = false,
        isMirrored = true,
        isRaised = false,
        offset,
        points,
        width,
    }: SurfaceLine,
): void {
    const path: readonly SurfacePoint[] = subdivide(
        isClosed ? [...points, points[0]] : points,
    );
    const grid: SurfacePoint[][] = path.map((point, index) => {
        const isEnd: boolean = index === path.length - 1;
        const previous: SurfacePoint =
            index > 0
                ? path[index - 1]
                : isClosed
                  ? path[path.length - 2]
                  : point;
        const next: SurfacePoint = !isEnd
            ? path[index + 1]
            : isClosed
              ? path[1]
              : point;
        const [normalA, normalB, stretch] = getMiter(previous, point, next);
        const half: number = (width / 2) * stretch;

        return [
            [point[0] - normalA * half, point[1] - normalB * half],
            [point[0] + normalA * half, point[1] + normalB * half],
        ];
    });
    addGrid(builder, surface, grid, { finish, isMirrored, isRaised, offset });
}

/** Adds a small elliptic detail, for example a lens. */
export function addDisc(
    builder: SurfaceBuilder,
    surface: BodySurfaceMap,
    [a, b]: SurfacePoint,
    [radiusA, radiusB]: SurfacePoint,
    {
        finish,
        isMirrored = true,
        offset,
        segments = 10,
    }: {
        readonly finish: VehicleFinish;
        readonly isMirrored?: boolean;
        readonly offset: number;
        readonly segments?: number;
    },
): void {
    const grid: SurfacePoint[][] = Array.from(
        { length: segments + 1 },
        (_, index): SurfacePoint[] => {
            const angle: number = (index / segments) * Math.PI * 2;

            return [
                [a, b],
                [a + Math.cos(angle) * radiusA, b + Math.sin(angle) * radiusB],
            ];
        },
    );
    addGrid(builder, surface, grid, {
        finish,
        isMirrored,
        isRaised: false,
        offset,
    });
}

/** Returns a point at a distance from a surface. */
export function getOffsetPoint(
    { at, outward }: BodySurfaceMap,
    [a, b]: SurfacePoint,
    offset: number,
): Vector3Tuple {
    const origin: Vector3 = new Vector3(...at(a, b));
    if (offset === 0) return origin.toArray();

    const normal: Vector3 = new Vector3(...at(a + NORMAL_STEP, b))
        .sub(new Vector3(...at(a - NORMAL_STEP, b)))
        .cross(
            new Vector3(...at(a, b + NORMAL_STEP)).sub(
                new Vector3(...at(a, b - NORMAL_STEP)),
            ),
        )
        .normalize();
    if (normal.dot(new Vector3(...outward)) < 0) normal.negate();

    return origin.addScaledVector(normal, offset).toArray();
}

/** Returns the same point on the other side of the body. */
export function mirror([x, y, z]: Vector3Tuple): Vector3Tuple {
    return [x, y, -z];
}

/** Returns evenly spaced values including both ends. */
export function getSteps(
    from: number,
    to: number,
    count: number,
): readonly number[] {
    return Array.from(
        { length: count + 1 },
        (_, index) => from + ((to - from) * index) / count,
    );
}

function addGrid(
    builder: SurfaceBuilder,
    surface: BodySurfaceMap,
    grid: readonly (readonly SurfacePoint[])[],
    {
        finish,
        isMirrored,
        isRaised,
        offset,
    }: {
        readonly finish: VehicleFinish;
        readonly isMirrored: boolean;
        readonly isRaised: boolean;
        readonly offset: number;
    },
): void {
    const place = (
        columns: readonly (readonly SurfacePoint[])[],
        height: number,
    ): Vector3Tuple[][] =>
        columns.map((column) =>
            column.map((point) => getOffsetPoint(surface, point, height)),
        );
    let points: Vector3Tuple[][] = place(grid, offset);

    if (isRaised) {
        // The border drops to the surface around the whole patch.
        const base: Vector3Tuple[][] = place(grid, RAISED_BASE);
        const wrap = (
            lower: readonly Vector3Tuple[],
            inner: readonly Vector3Tuple[],
        ): Vector3Tuple[] => [lower[0], ...inner, lower[lower.length - 1]];
        const last: number = base.length - 1;
        points = [
            wrap(base[0], base[0]),
            ...points.map((column, index) => wrap(base[index], column)),
            wrap(base[last], base[last]),
        ];
    }

    const outward: Vector3 = new Vector3(...surface.outward);
    const add = isMirrored ? builder.addMirrored : builder.addQuad;
    // All faces of a patch have the same winding. Some may have no area, so the
    // sum decides for all.
    const normal: Vector3 = new Vector3();
    points.slice(1).forEach((next, index) => {
        const column: readonly Vector3Tuple[] = points[index];
        for (let item: number = 1; item < column.length; item += 1) {
            normal.add(
                getNormal(
                    column[item - 1],
                    next[item - 1],
                    next[item],
                    column[item],
                ),
            );
        }
    });
    const isReversed: boolean = normal.dot(outward) < 0;

    points.slice(1).forEach((next, index) => {
        const column: readonly Vector3Tuple[] = points[index];
        for (let item: number = 1; item < column.length; item += 1) {
            const quad: Vector3Tuple[] = [
                column[item - 1],
                next[item - 1],
                next[item],
                column[item],
            ];
            add(finish, isReversed ? quad.reverse() : quad);
        }
    });
}

function getNormal(
    a: Vector3Tuple,
    b: Vector3Tuple,
    c: Vector3Tuple,
    d: Vector3Tuple,
): Vector3 {
    return new Vector3(...c)
        .sub(new Vector3(...a))
        .cross(new Vector3(...d).sub(new Vector3(...b)));
}

function subdivide(points: readonly SurfacePoint[]): readonly SurfacePoint[] {
    return points.flatMap((point, index): readonly SurfacePoint[] => {
        if (index === 0) return [point];

        const [fromA, fromB] = points[index - 1];
        const count: number = Math.max(
            Math.ceil(
                Math.hypot(point[0] - fromA, point[1] - fromB) /
                    MAXIMUM_LINE_STEP,
            ),
            1,
        );

        return Array.from({ length: count }, (_, step): SurfacePoint => {
            const share: number = (step + 1) / count;

            return [
                fromA + (point[0] - fromA) * share,
                fromB + (point[1] - fromB) * share,
            ];
        });
    });
}

/** Returns the sideways direction at a corner and the width correction. */
function getMiter(
    previous: SurfacePoint,
    point: SurfacePoint,
    next: SurfacePoint,
): readonly [a: number, b: number, stretch: number] {
    const before: SurfacePoint = getDirection(previous, point);
    const after: SurfacePoint = getDirection(point, next);
    const first: SurfacePoint = previous === point ? after : before;
    const second: SurfacePoint = next === point ? before : after;
    const sumA: number = first[0] + second[0];
    const sumB: number = first[1] + second[1];
    const length: number = Math.hypot(sumA, sumB) || 1;
    // A sharp corner would need an endless miter.
    const stretch: number = Math.min(2 / length, 1.6);

    return [-sumB / length, sumA / length, stretch];
}

function getDirection(from: SurfacePoint, to: SurfacePoint): SurfacePoint {
    const a: number = to[0] - from[0];
    const b: number = to[1] - from[1];
    const length: number = Math.hypot(a, b) || 1;

    return [a / length, b / length];
}

function getArea([a, b, c]: readonly Vector3Tuple[]): number {
    const origin: Vector3 = new Vector3(...a);

    return (
        new Vector3(...b)
            .sub(origin)
            .cross(new Vector3(...c).sub(origin))
            .length() / 2
    );
}
