import type { BufferGeometry } from 'three';
import { hull } from '#/scene/models/modelParts';

/*
 * All models use the coordinates of their footprint. The front faces negative
 * z, x runs along the width, and the ground is at zero.
 */

type Parts = readonly BufferGeometry[];

interface GableOptions {
    /** Direction of the ridge. */
    readonly axis: 'x' | 'z';
    readonly center: readonly [x: number, z: number];
    readonly eaves: number;
    readonly height: number;
    readonly length: number;
    readonly span: number;
}

/** Creates a pitched roof with wall-coloured triangles at both ends. */
export function createGable(
    roof: string,
    wall: string,
    { axis, center, eaves, height, length, span }: GableOptions,
): Parts {
    const createPrism = (
        color: string,
        prismLength: number,
        prismSpan: number,
        prismHeight: number,
    ): BufferGeometry => {
        const halfLength: number = prismLength / 2;
        const prism: BufferGeometry = hull(
            color,
            {
                maxX: halfLength,
                minX: -halfLength,
                width: prismSpan,
                y: eaves,
            },
            {
                maxX: halfLength,
                minX: -halfLength,
                width: 0.03,
                y: eaves + prismHeight,
            },
        );
        if (axis === 'z') prism.rotateY(Math.PI / 2);

        return prism.translate(center[0], 0, center[1]);
    };

    return [
        createPrism(roof, length, span, height),
        createPrism(wall, length + 0.012, span * 0.8, height * 0.8),
    ];
}

/** Creates a roof that rises from all four sides. */
export function createHipRoof(
    color: string,
    [x, z]: readonly [x: number, z: number],
    [width, depth]: readonly [width: number, depth: number],
    eaves: number,
    height: number,
): Parts {
    const ridge: number = Math.max(width - depth, 0.03) / 2;

    return [
        hull(
            color,
            { maxX: width / 2, minX: -width / 2, width: depth, y: eaves },
            { maxX: ridge, minX: -ridge, width: 0.03, y: eaves + height },
        ).translate(x, 0, z),
    ];
}

/** Creates a sloped awning that hangs on a facade. */
export function createAwning(
    color: string,
    [x, y, z]: readonly [x: number, y: number, z: number],
    width: number,
    depth: number,
): BufferGeometry {
    return hull(
        color,
        { maxX: depth, minX: 0, width, y: 0 },
        { maxX: 0.03, minX: 0, width, y: 0.11 },
    )
        .rotateY(Math.PI / 2)
        .translate(x, y - 0.03, z);
}
