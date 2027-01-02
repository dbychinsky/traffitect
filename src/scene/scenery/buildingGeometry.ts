import type { BufferGeometry } from 'three';
import { hull } from '#/scene/models/modelParts';

/*
 * All models use the coordinates of their footprint. The front faces negative
 * z, x runs along the width, and the ground is at zero.
 */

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
