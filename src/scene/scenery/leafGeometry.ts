import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Vector3,
    type BufferAttribute,
    type InterleavedBufferAttribute,
} from 'three';
import {
    foliage,
    getModelDetail,
    type Vector,
} from '#/scene/models/modelParts';
import { getNoise } from '#/scenery/landNoise';

type Parts = readonly BufferGeometry[];

/** Contains the colours between which the leaves of a plant vary. */
export interface LeafColors {
    /** Colour of single leaves between the others. */
    readonly accent?: string;
    /** Colour in the shade, at the bottom and inside. */
    readonly dark: string;
    /** Colour in the sun, at the top. */
    readonly light: string;
}

/** Describes one rounded mass of leaves. */
export interface LeafMass {
    readonly center: Vector;
    readonly size: Vector;
}

/** Describes one leaf, or a small bunch that is drawn as one leaf. */
export interface Leaf {
    /** Direction from the stem to the tip. */
    readonly direction: Vector3;
    /** Share of the light colour, from zero to one. */
    readonly light: number;
    /** Direction that the leaf faces. Its back is not visible. */
    readonly normal: Vector3;
    readonly size: number;
    readonly stem: Vector3;
    readonly width?: number;
}

interface LeafCrownOptions {
    readonly colors: LeafColors;
    /** How much the leaves hang down, from zero to one. */
    readonly droop?: number;
    readonly leafSize: number;
    /** Distance from the vertical axis that no leaf crosses. */
    readonly maximumRadius?: number;
    /** Separates the random shapes of different plants. */
    readonly name: string;
}

const UP: Vector3 = new Vector3(0, 1, 0);
const GOLDEN_ANGLE: number = Math.PI * (3 - Math.sqrt(5));
/** Number of leaves that would cover a surface once without any overlap. */
const LEAF_COVERAGE: number = 3.3;
const LEAF_WIDTH: number = 0.72;
/** Size of the closed shape under the leaves, relative to the mass. */
const CORE_SCALE: number = 0.74;
/** The core looks like the shade between the leaves. */
const CORE_BRIGHTNESS: number = 0.62;
/** Lowest point of a leaf, which keeps it above lawns and beds. */
const MINIMUM_LEAF_Y: number = 0.02;
const ACCENT_SHARE: number = 0.16;
/** Masses that show a plant from far away. The first ones are the largest. */
const DISTANT_MASS_COUNT: number = 2;

/** Returns a source of repeatable numbers from zero to one. */
export function createLeafRandom(name: string): () => number {
    let count: number = 0;

    return () => {
        count += 1;

        return getNoise(`${name}:${count}`);
    };
}

/**
 * Creates the leaves of a tree or a shrub from overlapping rounded masses.
 *
 * Near the camera, folded leaves cover a darker core. A distant plant is only
 * the uneven core with the same change from shade to sun.
 */
export function createLeafCrown(
    masses: readonly LeafMass[],
    {
        colors,
        droop = 0.35,
        leafSize,
        maximumRadius = Infinity,
        name,
    }: LeafCrownOptions,
): Parts {
    const random = createLeafRandom(name);
    const bottom: number = Math.min(
        ...masses.map(({ center, size }) => center[1] - size[1] / 2),
    );
    const top: number = Math.max(
        ...masses.map(({ center, size }) => center[1] + size[1] / 2),
    );
    const getLight = (y: number, normalY: number): number =>
        0.6 * ((y - bottom) / (top - bottom)) + 0.4 * (normalY * 0.5 + 0.5);

    if (getModelDetail() > 0) {
        return masses
            .slice(0, getModelDetail() === 2 ? DISTANT_MASS_COUNT : undefined)
            .map(({ center, size }) =>
                shadeCore(
                    roughen(foliage(colors.dark, size, center), center, random),
                    colors,
                    getLight,
                ),
            );
    }

    const leaves: Leaf[] = masses.flatMap((mass) => {
        const { center, size } = mass;
        const others = masses.filter((other) => other !== mass);
        const count: number = Math.round(
            (Math.PI *
                ((size[0] + size[1] + size[2]) / 3) ** 2 *
                LEAF_COVERAGE) /
                leafSize ** 2,
        );

        return Array.from({ length: count }, (_, index): Leaf | null => {
            const y: number = 1 - (2 * (index + 0.5)) / count;
            const ring: number = Math.sqrt(1 - y * y);
            const angle: number = index * GOLDEN_ANGLE + random() * 0.5;
            const outward = new Vector3(
                Math.cos(angle) * ring,
                y,
                Math.sin(angle) * ring,
            );
            const reach: number = 0.78 + random() * 0.12;
            const stem = new Vector3(...center).add(
                outward
                    .clone()
                    .multiply(new Vector3(...size))
                    .multiplyScalar(reach / 2),
            );
            const normal = outward.divide(new Vector3(...size)).normalize();
            const turn: number = (random() - 0.5) * 2.4;
            const wantedSize: number = leafSize * (0.75 + random() * 0.5);
            const shade: number = (random() - 0.5) * 0.4;
            const direction = createLeafDirection(normal, turn, droop);
            const leafLength: number = Math.min(
                wantedSize,
                getLengthInside(stem, direction, maximumRadius),
            );
            // Low leaves lie on the ground instead of reaching into it.
            direction.y = Math.max(
                direction.y,
                (MINIMUM_LEAF_Y - stem.y) / leafLength,
            );
            if (
                leafLength < leafSize / 2 ||
                stem.y < MINIMUM_LEAF_Y ||
                // Leaves inside another mass would never be visible.
                others.some((other) => isInside(stem, other))
            ) {
                return null;
            }

            return {
                direction,
                light: getLight(stem.y, normal.y) + shade,
                normal,
                size: leafLength,
                stem,
            };
        }).filter((leaf) => leaf !== null);
    });

    return [
        ...masses.map(({ center, size: [width, height, depth] }) =>
            shadeCore(
                foliage(
                    colors.dark,
                    [
                        width * CORE_SCALE,
                        height * CORE_SCALE,
                        depth * CORE_SCALE,
                    ],
                    center,
                ),
                colors,
                (y, normalY) => getLight(y, normalY) * 0.7,
                CORE_BRIGHTNESS,
            ),
        ),
        createLeaves(leaves, colors, name),
    ];
}

/**
 * Returns where a leaf on a surface points: along the surface, mostly down, and
 * a little outward.
 */
export function createLeafDirection(
    normal: Vector3,
    turnRadians: number,
    droop: number,
    lift: number = 0.45,
): Vector3 {
    const along = new Vector3(0, -1, 0).addScaledVector(normal, normal.y);
    if (along.lengthSq() < 0.01) along.set(1, 0, 0);
    // Leaves on the top cannot hang into the plant.
    const hang: number = droop * (1 - Math.max(normal.y, 0));

    return along
        .normalize()
        .applyAxisAngle(normal, turnRadians)
        .addScaledVector(normal, lift * (1 - hang))
        .addScaledVector(UP, -hang * 0.5)
        .normalize();
}

/** Creates folded leaves whose colour becomes lighter toward the tip. */
export function createLeaves(
    leaves: readonly Leaf[],
    { accent, dark, light }: LeafColors,
    name: string,
): BufferGeometry {
    const random = createLeafRandom(`${name}:colour`);
    const darkColor = new Color(dark);
    const lightColor = new Color(light);
    const accentColor = new Color(accent ?? light);
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    for (const leaf of leaves) {
        const { direction, normal, size, stem, width = LEAF_WIDTH } = leaf;
        const side = new Vector3().crossVectors(normal, direction).normalize();
        const face = new Vector3().crossVectors(direction, side);
        const color =
            accent !== undefined && random() < ACCENT_SHARE
                ? accentColor.clone()
                : mixColors(darkColor, lightColor, leaf.light);
        const halfWidth: number = (size * width) / 2;
        const middle = stem
            .clone()
            .addScaledVector(direction, size * 0.5)
            // The fold makes one half of the leaf lighter than the other.
            .addScaledVector(face, -size * 0.08);
        const first: number = positions.length / 3;

        for (const [point, slope, brightness] of [
            [stem, 0, 0.74],
            [middle.clone().addScaledVector(side, halfWidth), 0.35, 0.96],
            [stem.clone().addScaledVector(direction, size), 0, 1.1],
            [middle.clone().addScaledVector(side, -halfWidth), -0.35, 0.96],
        ] as const) {
            // Most of the light follows the plant and not the single leaf.
            const lit = normal
                .clone()
                .multiplyScalar(0.75)
                .addScaledVector(face, 0.35)
                .addScaledVector(side, slope)
                .normalize();
            positions.push(point.x, point.y, point.z);
            normals.push(lit.x, lit.y, lit.z);
            colors.push(
                color.r * brightness,
                color.g * brightness,
                color.b * brightness,
            );
        }
        indices.push(first, first + 2, first + 1, first, first + 3, first + 2);
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);

    return geometry;
}

/** Colours a closed shape from the shade at its bottom to the sun. */
export function shadeCore(
    geometry: BufferGeometry,
    { dark, light }: LeafColors,
    getLight: (y: number, normalY: number) => number,
    brightness: number = 1,
): BufferGeometry {
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const colors = geometry.getAttribute('color');
    const darkColor = new Color(dark);
    const lightColor = new Color(light);
    for (let index: number = 0; index < positions.count; index += 1) {
        const color = mixColors(
            darkColor,
            lightColor,
            getLight(positions.getY(index), normals.getY(index)),
        ).multiplyScalar(brightness);
        colors.setXYZ(index, color.r, color.g, color.b);
    }

    return geometry;
}

/** Moves the points of a distant crown, so its outline is not a plain ball. */
function roughen(
    geometry: BufferGeometry,
    center: Vector,
    random: () => number,
): BufferGeometry {
    const positions: BufferAttribute | InterleavedBufferAttribute =
        geometry.getAttribute('position');
    const middle = new Vector3(...center);
    for (let index: number = 0; index < positions.count; index += 1) {
        const point = new Vector3()
            .fromBufferAttribute(positions, index)
            .sub(middle)
            .multiplyScalar(0.92 + random() * 0.14)
            .add(middle);
        positions.setXYZ(index, point.x, point.y, point.z);
    }
    geometry.computeVertexNormals();

    return geometry;
}

/** A share below zero gives a colour that is darker than the dark one. */
function mixColors(dark: Color, light: Color, share: number): Color {
    return share < 0
        ? dark.clone().multiplyScalar(Math.max(1 + share, 0.4))
        : dark.clone().lerp(light, Math.min(share, 1));
}

/** Returns how long a leaf can be before its tip crosses a radius. */
function getLengthInside(
    stem: Vector3,
    direction: Vector3,
    radius: number,
): number {
    if (radius === Infinity) return Infinity;
    const slope: number = direction.x ** 2 + direction.z ** 2;
    const outward: number = stem.x * direction.x + stem.z * direction.z;
    const room: number = radius ** 2 - stem.x ** 2 - stem.z ** 2;
    if (room <= 0 || slope < 0.0001) return room <= 0 ? 0 : Infinity;

    return (-outward + Math.sqrt(outward ** 2 + slope * room)) / slope;
}

function isInside(point: Vector3, { center, size }: LeafMass): boolean {
    return (
        Math.hypot(
            (point.x - center[0]) / size[0],
            (point.y - center[1]) / size[1],
            (point.z - center[2]) / size[2],
        ) < 0.43
    );
}
