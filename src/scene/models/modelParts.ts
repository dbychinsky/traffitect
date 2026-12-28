import {
    BufferGeometry,
    CircleGeometry,
    Color,
    CylinderGeometry,
    Float32BufferAttribute,
    IcosahedronGeometry,
    MeshLambertMaterial,
    Vector3,
    BoxGeometry,
} from 'three';
import {
    mergeGeometries,
    mergeVertices,
} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Contains the x, y, and z components of a size or a position. */
export type Vector = readonly [x: number, y: number, z: number];

/** Describes a horizontal rectangle that closes a hull at one height. */
export interface HullLevel {
    readonly maxX: number;
    readonly minX: number;
    readonly width: number;
    readonly y: number;
}

/** Share of the smallest side that a block edge is rounded by. */
const BEVEL_SHARE: number = 0.28;
const MAXIMUM_BEVEL: number = 0.022;
/** Brightness of the lowest vertices, which imitates soft contact shading. */
const BASE_SHADE: number = 0.72;
/** Share of the model height over which the contact shading fades out. */
const BASE_SHADE_HEIGHT: number = 0.45;

const CORNER_SIGNS: readonly Vector[] = [-1, 1].flatMap((x) =>
    [-1, 1].flatMap((y) => [-1, 1].map((z): Vector => [x, y, z])),
);

/**
 * Matte material shared by all miniature models. Colours come from vertices.
 */
export const miniatureMaterial: MeshLambertMaterial = new MeshLambertMaterial({
    vertexColors: true,
});

/**
 * Merges coloured parts into one geometry and darkens its base softly.
 *
 * The parts are disposed. One geometry with `miniatureMaterial` is one draw
 * call.
 */
export function assembleModel(
    parts: readonly BufferGeometry[],
): BufferGeometry {
    const geometry: BufferGeometry = mergeGeometries([...parts]);
    parts.forEach((part) => part.dispose());
    shadeBase(geometry);
    geometry.computeBoundingSphere();

    return geometry;
}

/**
 * Creates a coloured block with softened edges; a positive pitch raises its
 * front.
 */
export function block(
    color: string,
    size: Vector,
    center: Vector,
    pitchRadians: number = 0,
    bevel: number = Math.min(...size) * BEVEL_SHARE,
): BufferGeometry {
    const [length, height, width] = size;

    return hull(
        color,
        { maxX: length / 2, minX: -length / 2, width, y: -height / 2 },
        { maxX: length / 2, minX: -length / 2, width, y: height / 2 },
        bevel,
    )
        .rotateZ(pitchRadians)
        .translate(...center);
}

/**
 * Creates a coloured box with sharp edges for details that are too small to
 * show a softened edge.
 */
export function box(
    color: string,
    size: Vector,
    center: Vector,
    pitchRadians: number = 0,
): BufferGeometry {
    return paint(
        new BoxGeometry(...size).rotateZ(pitchRadians).translate(...center),
        color,
    );
}

/**
 * Creates a coloured body between two rectangles, for example a cabin with a
 * sloped windscreen.
 *
 * Each corner has one vertex for every face, and the bevels blend their
 * normals. The body looks rounded with as many vertices as a plain box.
 */
export function hull(
    color: string,
    bottom: HullLevel,
    top: HullLevel,
    bevel: number = MAXIMUM_BEVEL,
): BufferGeometry {
    const corners: readonly Vector3[] = CORNER_SIGNS.map(([x, y, z]) => {
        const level: HullLevel = y < 0 ? bottom : top;

        return new Vector3(
            x < 0 ? level.minX : level.maxX,
            level.y,
            (z * level.width) / 2,
        );
    });
    const center: Vector3 = corners
        .reduce((sum, corner) => sum.add(corner), new Vector3())
        .divideScalar(corners.length);
    const limitedBevel: number = Math.min(bevel, MAXIMUM_BEVEL);
    // Vertex `corner * 3 + axis` lies on the face across this axis.
    const vertices: readonly Vector3[] = corners.flatMap((corner, index) => {
        const inset: readonly Vector3[] = [0, 1, 2].map((axis) => {
            const edge: Vector3 = corners[mirrorCorner(index, axis)]
                .clone()
                .sub(corner);

            return edge.setLength(Math.min(limitedBevel, edge.length() * 0.45));
        });

        return [0, 1, 2].map((axis) =>
            corner
                .clone()
                .add(inset[(axis + 1) % 3])
                .add(inset[(axis + 2) % 3]),
        );
    });
    const normals: Vector3[] = vertices.map(() => new Vector3());
    const indices: number[] = [];

    function addTriangle(a: number, b: number, c: number): Vector3 {
        const normal: Vector3 = vertices[b]
            .clone()
            .sub(vertices[a])
            .cross(vertices[c].clone().sub(vertices[a]));
        const isOutward: boolean =
            normal.dot(vertices[a].clone().sub(center)) > 0;
        indices.push(a, isOutward ? b : c, isOutward ? c : b);

        return isOutward ? normal : normal.negate();
    }

    function addQuad(a: number, b: number, c: number, d: number): Vector3 {
        addTriangle(a, c, d);

        return addTriangle(a, b, c);
    }

    for (let corner: number = 0; corner < corners.length; corner += 1) {
        addTriangle(corner * 3, corner * 3 + 1, corner * 3 + 2);
        for (const axis of [0, 1, 2]) {
            const first: number = (axis + 1) % 3;
            const second: number = (axis + 2) % 3;
            const next: number = mirrorCorner(corner, axis);
            if (next > corner) {
                addQuad(
                    corner * 3 + first,
                    next * 3 + first,
                    next * 3 + second,
                    corner * 3 + second,
                );
            }

            const beside: number = mirrorCorner(corner, first);
            const across: number = mirrorCorner(beside, second);
            const behind: number = mirrorCorner(corner, second);
            if (corner < Math.min(beside, across, behind)) {
                const face: readonly number[] = [
                    corner,
                    beside,
                    across,
                    behind,
                ].map((item) => item * 3 + axis);
                const normal: Vector3 = addQuad(
                    face[0],
                    face[1],
                    face[2],
                    face[3],
                ).normalize();
                face.forEach((vertex) => normals[vertex].copy(normal));
            }
        }
    }

    const geometry: BufferGeometry = new BufferGeometry();
    geometry.setAttribute('position', createAttribute(vertices));
    geometry.setAttribute('normal', createAttribute(normals));
    geometry.setIndex(indices);

    return paint(geometry, color);
}

/**
 * Creates a coloured cylinder along the wheel axis by default, or upright.
 */
export function cylinder(
    color: string,
    radius: number,
    length: number,
    center: Vector,
    segments: number,
    axis: 'y' | 'z' = 'z',
    topRadius: number = radius,
): BufferGeometry {
    const geometry: BufferGeometry = new CylinderGeometry(
        topRadius,
        radius,
        length,
        segments,
    );
    if (axis === 'z') geometry.rotateX(Math.PI / 2);

    return paint(geometry.translate(...center), color);
}

/**
 * Creates a smooth coloured ball that can be stretched, for example a shrub.
 */
export function blob(
    color: string,
    size: Vector,
    center: Vector,
): BufferGeometry {
    const sphere: BufferGeometry = new IcosahedronGeometry(0.5, 1);
    sphere.deleteAttribute('uv');
    sphere.deleteAttribute('normal');
    const geometry: BufferGeometry = mergeVertices(sphere);
    sphere.dispose();
    geometry.scale(...size).computeVertexNormals();

    return paint(geometry.translate(...center), color);
}

/** Creates tyres with light hubs on both sides of every axle. */
export function wheels(
    colors: { readonly hub: string; readonly tyre: string },
    axles: readonly number[],
    radius: number,
    width: number,
    groundY: number = 0,
): BufferGeometry[] {
    const thickness: number = 0.05;
    const y: number = groundY + radius;

    return axles.flatMap((x) =>
        [-1, 1].flatMap((side) => [
            cylinder(
                colors.tyre,
                radius,
                thickness,
                [x, y, (side * (width - thickness)) / 2],
                WHEEL_SEGMENTS,
            ),
            paint(
                new CircleGeometry(radius * 0.56, HUB_SEGMENTS)
                    .rotateY(side < 0 ? Math.PI : 0)
                    .translate(x, y, side * (width / 2 + 0.001)),
                colors.hub,
            ),
        ]),
    );
}

const WHEEL_SEGMENTS: number = 12;
const HUB_SEGMENTS: number = 8;

function paint(geometry: BufferGeometry, value: string): BufferGeometry {
    const { b, g, r }: Color = new Color(value);
    const vertexCount: number = geometry.getAttribute('position').count;

    geometry.deleteAttribute('uv');
    geometry.setAttribute(
        'color',
        new Float32BufferAttribute(
            Array.from({ length: vertexCount }, () => [r, g, b]).flat(),
            3,
        ),
    );

    return geometry;
}

function shadeBase(geometry: BufferGeometry): void {
    geometry.computeBoundingBox();
    const minimumY: number = geometry.boundingBox?.min.y ?? 0;
    const maximumY: number = geometry.boundingBox?.max.y ?? 0;
    const fadeHeight: number = (maximumY - minimumY) * BASE_SHADE_HEIGHT;
    if (fadeHeight <= 0) return;

    const positions = geometry.getAttribute('position');
    const colors = geometry.getAttribute('color');
    for (let index: number = 0; index < positions.count; index += 1) {
        const share: number = Math.min(
            (positions.getY(index) - minimumY) / fadeHeight,
            1,
        );
        const shade: number = BASE_SHADE + (1 - BASE_SHADE) * share;
        colors.setXYZ(
            index,
            colors.getX(index) * shade,
            colors.getY(index) * shade,
            colors.getZ(index) * shade,
        );
    }
}

/** Returns the corner at the other end of the edge along an axis. */
function mirrorCorner(corner: number, axis: number): number {
    return corner ^ (4 >> axis);
}

function createAttribute(vectors: readonly Vector3[]): Float32BufferAttribute {
    return new Float32BufferAttribute(
        vectors.flatMap(({ x, y, z }) => [x, y, z]),
        3,
    );
}
