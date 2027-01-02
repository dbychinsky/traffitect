import {
    CircleGeometry,
    PlaneGeometry,
    Shape,
    ShapeGeometry,
    Vector2,
    type BufferGeometry,
} from 'three';
import { paint } from '#/scene/models/modelParts';

/*
 * Flat figures on a wall that faces negative z, for signs and for goods behind
 * glass. A figure has no sides, so it needs far fewer triangles than a box.
 *
 * Figures use the coordinates of a viewer: right and up. Right is negative x,
 * because the viewer looks along positive z.
 */

/** A point from the middle of a figure: to the right and up. */
export type FlatPoint = readonly [right: number, up: number];

/** Creates a rectangle, turned counterclockwise for the viewer. */
export function flatBox(
    color: string,
    [width, height]: readonly [width: number, height: number],
    [right, up]: FlatPoint = [0, 0],
    turnRadians: number = 0,
): BufferGeometry {
    return paint(
        new PlaneGeometry(width, height)
            .rotateZ(turnRadians)
            .translate(right, up, 0)
            .rotateY(Math.PI),
        color,
    );
}

/** Creates a disc, or an ellipse if its height differs. */
export function flatDisc(
    color: string,
    radius: number,
    [right, up]: FlatPoint = [0, 0],
    {
        segments = 12,
        stretch = 1,
        turnRadians = 0,
    }: {
        readonly segments?: number;
        /** Height relative to the width. */
        readonly stretch?: number;
        readonly turnRadians?: number;
    } = {},
): BufferGeometry {
    return paint(
        new CircleGeometry(radius, segments)
            .scale(1, stretch, 1)
            .rotateZ(turnRadians)
            .translate(right, up, 0)
            .rotateY(Math.PI),
        color,
    );
}

/** Creates a figure from its outline. */
export function flatShape(
    color: string,
    outline: readonly FlatPoint[],
): BufferGeometry {
    return paint(
        new ShapeGeometry(
            new Shape(outline.map(([right, up]) => new Vector2(right, up))),
        ).rotateY(Math.PI),
        color,
    );
}
