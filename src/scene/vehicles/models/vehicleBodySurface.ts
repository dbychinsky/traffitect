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

/** Faces that meet at a smaller angle look like one rounded surface. */
const BODY_CREASE_ANGLE: number = (55 * Math.PI) / 180;
/** Rounds small parts completely, which also needs the fewest vertices. */
export const ROUND_CREASE_ANGLE: number = Math.PI * 0.6;

const MINIMUM_AREA: number = 1e-9;
/** `toCreasedNormals` joins vertices closer than 0.01, so it needs scale. */
const SMOOTHING_SCALE: number = 100;

interface Face {
    readonly color: string;
    readonly corners: readonly Vector3Tuple[];
}

/** Collects coloured faces and turns them into one softly shaded geometry. */
export interface SurfaceBuilder {
    /** Adds a face on the right side and its mirror image on the left side. */
    readonly addMirrored: (
        color: string,
        corners: readonly Vector3Tuple[],
    ) => void;
    readonly addQuad: (color: string, corners: readonly Vector3Tuple[]) => void;
    readonly build: () => BufferGeometry;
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
        addMirrored: (color, corners) => {
            faces.push({ color, corners });
            mirroredFaces.push({
                color,
                corners: corners.map(mirror).reverse(),
            });
        },
        addQuad: (color, corners) => {
            faces.push({ color, corners });
        },
        build: () => {
            const positions: number[] = [];
            const colors: number[] = [];
            // One side after the other keeps neighbouring faces together. The
            // graphics card then reuses vertices, which halves its work.
            for (const { color, corners } of [...faces, ...mirroredFaces]) {
                const { b, g, r }: Color = new Color(color);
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
                    }
                }
            }

            const flat: BufferGeometry = new BufferGeometry();
            flat.setAttribute(
                'position',
                new Float32BufferAttribute(positions, 3),
            );
            flat.setAttribute('color', new Float32BufferAttribute(colors, 3));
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
        },
    };
}

/** Returns the same point on the other side of the body. */
export function mirror([x, y, z]: Vector3Tuple): Vector3Tuple {
    return [x, y, -z];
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
