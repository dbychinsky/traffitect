import type { BufferGeometry, Vector3Tuple } from 'three';
import {
    createSurfaceBuilder,
    type SurfaceBuilder,
} from '#/scene/vehicles/models/vehicleBodySurface';
import type {
    BodySection,
    VehicleBodyStyle,
} from '#/scene/vehicles/models/vehicleBodyStyles';

/** Describes a patch that follows the rounded nose or tail of a body. */
export interface LightPatch {
    readonly color: string;
    /** Whether the patch continues over the shoulder and is seen from above. */
    readonly coversShoulder?: boolean;
    readonly end: 'front' | 'rear';
    /** Sideways range as shares of half the body width; right is positive. */
    readonly from: number;
    readonly to: number;
    readonly lowerY: number;
    /** Distance from the body surface. */
    readonly offset: number;
    readonly upperY: number;
}

/** Steps by which a lamp continues over the shoulder. */
const SHOULDER_STEPS: readonly (readonly [depth: number, width: number])[] = [
    [0.01, 0.95],
    [0.022, 0.88],
];

/**
 * Creates one patch on the surface of a body, for example a headlight.
 *
 * Heights are measured from the road, as in the body style.
 */
export function createLightPatch(
    { sections }: VehicleBodyStyle,
    length: number,
    halfWidth: number,
    patch: LightPatch,
): BufferGeometry {
    const { color, coversShoulder, end, from, lowerY, offset, to, upperY } =
        patch;
    const direction: number = end === 'front' ? 1 : -1;
    const outline: readonly BodySection[] = (
        end === 'front' ? sections : [...sections].reverse()
    ).slice(0, 4);
    const corners: readonly number[] = outline
        .flatMap(({ width }) => [-width, width])
        .filter((share) => share > from && share < to);
    const columns: readonly (readonly Vector3Tuple[])[] = [from, ...corners, to]
        .sort((a, b) => a - b)
        .map((share) => {
            const section: BodySection = findSection(outline, Math.abs(share));
            const x: number = section.x * length + direction * offset;
            const z: number = share * halfWidth + Math.sign(share) * offset;
            if (coversShoulder !== true) {
                return [
                    [x, lowerY, z],
                    [x, upperY, z],
                ];
            }

            return [
                [x, lowerY, z],
                [x, section.belt, z],
                ...SHOULDER_STEPS.map(([depth, width]): Vector3Tuple => {
                    const innerX: number =
                        section.x * length - direction * depth;

                    return [
                        innerX,
                        getTop(outline, innerX / length) + offset,
                        z * width,
                    ];
                }),
            ];
        });
    const surface: SurfaceBuilder = createSurfaceBuilder();

    columns.slice(1).forEach((right, index) => {
        const left: readonly Vector3Tuple[] = columns[index];
        for (let row: number = 0; row < left.length - 1; row += 1) {
            const quad: readonly Vector3Tuple[] = [
                right[row],
                left[row],
                left[row + 1],
                right[row + 1],
            ];
            surface.addQuad(
                color,
                end === 'front' ? quad : [...quad].reverse(),
            );
        }
    });

    return surface.build();
}

/** Returns the section where the outline reaches a given width. */
function findSection(
    outline: readonly BodySection[],
    width: number,
): BodySection {
    const index: number = outline.findIndex((item) => item.width >= width);
    if (index <= 0) return outline[index === 0 ? 0 : outline.length - 1];

    const outer: BodySection = outline[index - 1];
    const inner: BodySection = outline[index];
    const share: number = (width - outer.width) / (inner.width - outer.width);
    const mix = (a: number, b: number): number => a + (b - a) * share;

    return {
        belt: mix(outer.belt, inner.belt),
        top: mix(outer.top, inner.top),
        upperWidth: mix(outer.upperWidth, inner.upperWidth),
        width,
        x: mix(outer.x, inner.x),
    };
}

/** Returns the height of the upper face at a lengthwise position. */
function getTop(outline: readonly BodySection[], x: number): number {
    const index: number = Math.max(
        outline.findIndex((item) => Math.abs(item.x) <= Math.abs(x)),
        1,
    );
    const outer: BodySection = outline[index - 1];
    const inner: BodySection = outline[index];
    const share: number = Math.min(
        Math.max((outer.x - x) / (outer.x - inner.x), 0),
        1,
    );

    return outer.top + (inner.top - outer.top) * share;
}
