import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    QuadraticBezierCurve3,
    Vector3,
} from 'three';
import { getModelDetail, type Vector } from '#/scene/models/modelParts';
import { sceneColors } from '#/shared/theme/colors';

/** Describes a branch that leaves the trunk and bends toward its leaves. */
export interface TreeBranch {
    readonly end: Vector;
    /** Height on the trunk where the branch begins. */
    readonly forkY: number;
    readonly radius: number;
}

/** Describes the wood of a tree. */
export interface TreeWood {
    readonly branches: readonly TreeBranch[];
    /** Sideways shift of the top, which makes the trunk slightly uneven. */
    readonly lean: number;
    readonly trunkHeight: number;
    readonly trunkRadius: number;
}

const ROOT_COUNT: number = 5;

/** Creates a trunk that widens into its roots and curved main branches. */
export function createTreeWood({
    branches,
    lean,
    trunkHeight,
    trunkRadius,
}: TreeWood): readonly BufferGeometry[] {
    const getTrunkPoint = (y: number): Vector3 =>
        new Vector3(
            lean * Math.sin((y / trunkHeight) * 2.2),
            y,
            -lean * 0.6 * Math.sin((y / trunkHeight) * 3),
        );
    const detail = getModelDetail();
    const heights: readonly number[] =
        detail === 0
            ? [-0.03, 0.025, 0.07, 0.15, 0.3, 0.55, 0.8, 1]
            : [0, 0.12, 1];
    const trunk = createTube(
        heights.map((share) => getTrunkPoint(share * trunkHeight)),
        heights.map((share) => {
            const flare: number = 1.1 * Math.exp(-Math.max(share, 0) * 16);

            return trunkRadius * (1 - 0.45 * share + flare);
        }),
        detail === 0 ? 10 : 5,
        (index, angle) =>
            1 +
            0.3 *
                Math.exp(-heights[index] * 14) *
                Math.sin(angle * ROOT_COUNT + 0.6),
    );
    if (detail === 2) return [trunk];

    return [
        trunk,
        ...branches.map(({ end, forkY, radius }) => {
            const start = getTrunkPoint(forkY);
            const tip = new Vector3(...end);
            const curve = new QuadraticBezierCurve3(
                start,
                // A branch first grows outward and then up to the light.
                start
                    .clone()
                    .lerp(tip, 0.55)
                    .setY(start.y + (tip.y - start.y) * 0.3),
                tip,
            );
            const count: number = detail === 0 ? 5 : 2;
            const points = curve.getPoints(count);

            return createTube(
                points,
                points.map((_, index) => radius * (1 - (0.7 * index) / count)),
                detail === 0 ? 6 : 4,
            );
        }),
    ];
}

/** Creates a smooth open tube with streaks of bark along it. */
function createTube(
    points: readonly Vector3[],
    radii: readonly number[],
    sides: number,
    getBulge: (index: number, angle: number) => number = () => 1,
): BufferGeometry {
    const dark = new Color(sceneColors.treeBark);
    const light = new Color(sceneColors.treeBarkLight);
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    points.forEach((point, index) => {
        const course = points[Math.min(index + 1, points.length - 1)]
            .clone()
            .sub(points[Math.max(index - 1, 0)])
            .normalize();
        const side = new Vector3(0, 0, 1).cross(course).normalize();
        const front = new Vector3().crossVectors(course, side);
        for (let corner: number = 0; corner < sides; corner += 1) {
            const angle: number = (corner / sides) * 2 * Math.PI;
            const normal = side
                .clone()
                .multiplyScalar(Math.cos(angle))
                .addScaledVector(front, Math.sin(angle));
            const vertex = point
                .clone()
                .addScaledVector(normal, radii[index] * getBulge(index, angle));
            const streak: number =
                0.35 + 0.35 * Math.sin(corner * 2.6 + index * 0.5);
            const color = dark.clone().lerp(light, streak);
            positions.push(vertex.x, vertex.y, vertex.z);
            normals.push(normal.x, normal.y, normal.z);
            colors.push(color.r, color.g, color.b);
            if (index === points.length - 1) continue;

            const next: number = (corner + 1) % sides;
            const row: number = index * sides;
            indices.push(
                row + corner,
                row + next,
                row + sides + corner,
                row + next,
                row + sides + next,
                row + sides + corner,
            );
        }
    });

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);

    return geometry;
}
