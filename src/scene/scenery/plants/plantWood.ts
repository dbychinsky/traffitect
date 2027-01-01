import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    QuadraticBezierCurve3,
    Vector3,
} from 'three';
import { getModelDetail, type Vector } from '#/scene/models/modelParts';
import { LEAF_PART, WOOD_PART } from '#/scene/models/plantParts';
import {
    getPlantUv,
    type PlantPicture,
} from '#/scene/scenery/plants/plantTexture';

/** Describes a branch that leaves the trunk and bends toward its leaves. */
export interface TreeBranch {
    readonly end: Vector;
    /** Height on the trunk where the branch begins. */
    readonly forkY: number;
    readonly radius: number;
}

/** Describes the wood of a tree. */
export interface TreeWood {
    readonly bark: Extract<PlantPicture, 'bark' | 'birch-bark'>;
    readonly branches: readonly TreeBranch[];
    readonly color: string;
    /** Sideways shift of the top, which makes the trunk slightly uneven. */
    readonly lean: number;
    /** How far the roots spread, relative to the radius of the trunk. */
    readonly rootSpread: number;
    readonly trunkHeight: number;
    readonly trunkRadius: number;
}

interface TubeOptions {
    readonly bark: TreeWood['bark'];
    readonly color: string;
    readonly getBulge?: (index: number, angle: number) => number;
    readonly points: readonly Vector3[];
    readonly radii: readonly number[];
    readonly sides: number;
}

const ROOT_COUNT: number = 5;
/** The wood is darker below this height, where it meets the ground. */
const CONTACT_HEIGHT: number = 0.09;
const CONTACT_SHADE: number = 0.5;

/** Creates a trunk that grows out of its roots and curved main branches. */
export function createTreeWood({
    bark,
    branches,
    color,
    lean,
    rootSpread,
    trunkHeight,
    trunkRadius,
}: TreeWood): readonly BufferGeometry[] {
    const detail = getModelDetail();
    const getTrunkPoint = (y: number): Vector3 =>
        new Vector3(
            lean * Math.sin((y / trunkHeight) * 2.2),
            y,
            -lean * 0.6 * Math.sin((y / trunkHeight) * 3),
        );
    // The roots need several rings near the ground.
    const ys: readonly number[] = {
        0: [0, 0.02, 0.045, 0.085, 0.15, trunkHeight * 0.55, trunkHeight],
        1: [0, 0.06, trunkHeight],
        2: [0, trunkHeight],
    }[detail];
    const getFlare = (y: number): number =>
        detail === 2 ? 0 : rootSpread * Math.exp(-Math.max(y, 0) * 30);
    const trunk = createTube({
        bark,
        color,
        getBulge: (index, angle) =>
            1 +
            getFlare(ys[index]) *
                0.45 *
                (Math.sin(angle * ROOT_COUNT + 0.6) +
                    0.4 * Math.sin(angle * 2 + 1)),
        points: ys.map(getTrunkPoint),
        radii: ys.map(
            (y) =>
                trunkRadius *
                (1 - 0.45 * Math.max(y / trunkHeight, 0) + getFlare(y)),
        ),
        sides: ([12, 5, 4] as const)[detail],
    });
    if (detail === 2) {
        // The shadow of a distant trunk is thinner than a pixel.
        trunk.name = LEAF_PART;

        return [trunk];
    }

    return [
        trunk,
        ...branches.map(({ end, forkY, radius }) => {
            const start = getTrunkPoint(forkY);
            const tip = new Vector3(...end);
            const points = new QuadraticBezierCurve3(
                start,
                // A branch first grows outward and then up to the light.
                start
                    .clone()
                    .lerp(tip, 0.55)
                    .setY(start.y + (tip.y - start.y) * 0.3),
                tip,
            ).getPoints(detail === 0 ? 3 : 1);

            const branch = createTube({
                bark,
                color,
                points,
                radii: points.map(
                    (_, index) =>
                        radius * (1 - (0.7 * index) / (points.length - 1)),
                ),
                sides: detail === 0 ? 4 : 3,
            });
            // The leaves hide the shadow of a branch.
            branch.name = LEAF_PART;

            return branch;
        }),
    ];
}

/** Creates a smooth open tube with a picture of bark around it. */
function createTube({
    bark,
    color,
    getBulge = () => 1,
    points,
    radii,
    sides,
}: TubeOptions): BufferGeometry {
    const { b, g, r } = new Color(color);
    const positions: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const columns: number = sides + 1;
    const distances: number[] = [0];
    for (let index: number = 1; index < points.length; index += 1) {
        distances.push(
            distances[index - 1] + points[index].distanceTo(points[index - 1]),
        );
    }
    points.forEach((point, index) => {
        const course = points[Math.min(index + 1, points.length - 1)]
            .clone()
            .sub(points[Math.max(index - 1, 0)])
            .normalize();
        const side = new Vector3(0, 0, 1).cross(course).normalize();
        const front = new Vector3().crossVectors(course, side);
        for (let corner: number = 0; corner < columns; corner += 1) {
            const angle: number = (corner / sides) * 2 * Math.PI;
            const reach: number = radii[index] * getBulge(index, angle);
            const vertex = point
                .clone()
                .addScaledVector(side, Math.cos(angle) * reach)
                .addScaledVector(front, Math.sin(angle) * reach);
            const shade: number =
                CONTACT_SHADE +
                (1 - CONTACT_SHADE) *
                    Math.min(Math.max(vertex.y / CONTACT_HEIGHT, 0), 1);
            // The lowest ring of a leaning trunk would dip into the ground.
            positions.push(vertex.x, Math.max(vertex.y, 0), vertex.z);
            colors.push(r * shade, g * shade, b * shade);
            uvs.push(
                ...getPlantUv(
                    bark,
                    corner / sides,
                    distances[index] / distances[points.length - 1],
                ),
            );
            if (index === points.length - 1 || corner === sides) continue;

            const first: number = index * columns + corner;
            indices.push(
                first,
                first + 1,
                first + columns,
                first + 1,
                first + columns + 1,
                first + columns,
            );
        }
    });

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    closeSeam(geometry, points.length, columns);
    geometry.name = WOOD_PART;

    return geometry;
}

/** Gives both edges of the bark picture the same light. */
function closeSeam(
    geometry: BufferGeometry,
    rows: number,
    columns: number,
): void {
    const normals = geometry.getAttribute('normal');
    for (let row: number = 0; row < rows; row += 1) {
        const first: number = row * columns;
        const last: number = first + columns - 1;
        const normal = new Vector3()
            .fromBufferAttribute(normals, first)
            .add(new Vector3().fromBufferAttribute(normals, last))
            .normalize();
        normals.setXYZ(first, normal.x, normal.y, normal.z);
        normals.setXYZ(last, normal.x, normal.y, normal.z);
    }
}
