import {
    BoxGeometry,
    CircleGeometry,
    Color,
    Float32BufferAttribute,
    type BufferGeometry,
    type Vector3Tuple,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LETTER_STROKES } from '#/scene/models/letterStrokes';
import type { VehicleFinish } from '#/scene/vehicles/models/vehicleBodyFinishes';
import { VEHICLE_GROUND_Y } from '#/scene/vehicles/models/vehicleBodyGeometry';
import type {
    SurfaceBuilder,
    SurfacePoint,
} from '#/scene/vehicles/models/vehicleBodySurface';

/*
 * Flat signs, words, and beacons that turn an ordinary body into an emergency
 * vehicle.
 */

/** Range of a rectangle along one axis. */
export type Range = readonly [from: number, to: number];

/**
 * Places a flat detail: `along` points to the right for a viewer who looks at
 * the panel, and `offset` is the height above it.
 */
export type Panel = (along: number, y: number, offset: number) => Vector3Tuple;

/** Heights of flat details above a panel. */
export const LAYER: number = 0.0022;
export const TOP_LAYER: number = 0.0034;
const SEAM_WIDTH: number = 0.0026;

const GLOW_OPACITY: number = 0.6;
const GLOW_SEGMENTS: number = 20;

/** Contains the lit beacons: two alternating sides and the white light. */
export interface BeaconGeometries {
    readonly left: BufferGeometry;
    readonly right: BufferGeometry;
    readonly white: BufferGeometry;
}

/** Lowers parts to the ground of the pooled vehicles. */
export function placeOnGround(parts: BufferGeometry[]): BufferGeometry {
    return mergeGeometries(parts).translate(0, VEHICLE_GROUND_Y, 0);
}

/** Creates a lit lens. */
export function createLens(
    color: string,
    size: Vector3Tuple,
    position: Vector3Tuple,
): BufferGeometry {
    const lens: BufferGeometry = new BoxGeometry(...size).translate(
        ...position,
    );

    return addLight(lens, color, () => 1);
}

/** Creates a flat disc that fades out toward its border. */
export function createGlow(
    color: string,
    position: Vector3Tuple,
    radius: number,
): BufferGeometry {
    const disc: BufferGeometry = new CircleGeometry(radius, GLOW_SEGMENTS)
        .rotateX(-Math.PI / 2)
        .translate(...position);

    // The first vertex of a circle is its middle.
    return addLight(disc, color, (index) => (index === 0 ? GLOW_OPACITY : 0));
}

/** The colour lies in the vertices, so all beacons share one material. */
function addLight(
    geometry: BufferGeometry,
    color: string,
    getOpacity: (index: number) => number,
): BufferGeometry {
    const { b, g, r }: Color = new Color(color);
    const { count } = geometry.getAttribute('position');
    geometry.setAttribute(
        'color',
        new Float32BufferAttribute(
            Array.from({ length: count }, (_, index) => [
                r,
                g,
                b,
                getOpacity(index),
            ]).flat(),
            4,
        ),
    );

    return geometry;
}

/** Describes the size of a word. */
export interface TextStyle {
    readonly offset?: number;
    readonly strokeWidth?: number;
    /** Quarter of the height of a letter. */
    readonly unit?: number;
}

/** Adds a word, centred on a position. */
export function addText(
    surface: SurfaceBuilder,
    finish: VehicleFinish,
    panel: Panel,
    text: string,
    [along, low]: SurfacePoint,
    { offset = LAYER, strokeWidth = 0.0036, unit = 0.0054 }: TextStyle = {},
): void {
    const advance: number = unit * 3.1;
    const start: number = along - (text.length * advance - unit * 1.1) / 2;
    [...text].forEach((letter, index) => {
        const place = ([a, b]: SurfacePoint): SurfacePoint => [
            start + index * advance + a * unit,
            low + b * unit,
        ];
        for (const line of LETTER_STROKES[letter]) {
            line.slice(1).forEach((end, item) =>
                addStroke(
                    surface,
                    finish,
                    panel,
                    place(line[item]),
                    place(end),
                    strokeWidth,
                    offset,
                ),
            );
        }
    });
}

/** Adds a thin rectangular outline. */
export function addFrame(
    surface: SurfaceBuilder,
    finish: VehicleFinish,
    panel: Panel,
    [left, right]: Range,
    [low, high]: Range,
): void {
    for (const y of [low, high]) {
        addRectangle(
            surface,
            finish,
            panel,
            [left, right],
            [y - SEAM_WIDTH / 2, y + SEAM_WIDTH / 2],
            TOP_LAYER - 0.0004,
        );
    }
    for (const along of [left, right]) {
        addRectangle(
            surface,
            finish,
            panel,
            [along - SEAM_WIDTH / 2, along + SEAM_WIDTH / 2],
            [low, high],
            TOP_LAYER - 0.0004,
        );
    }
}

export function addRectangle(
    surface: SurfaceBuilder,
    finish: VehicleFinish,
    panel: Panel,
    [left, right]: Range,
    [low, high]: Range,
    offset: number = LAYER - 0.0004,
): void {
    surface.addQuad(finish, [
        panel(left, low, offset),
        panel(right, low, offset),
        panel(right, high, offset),
        panel(left, high, offset),
    ]);
}

/** Adds a straight bar between two positions on a panel. */
export function addStroke(
    surface: SurfaceBuilder,
    finish: VehicleFinish,
    panel: Panel,
    [fromA, fromB]: SurfacePoint,
    [toA, toB]: SurfacePoint,
    width: number,
    offset: number,
): void {
    const scale: number = width / 2 / Math.hypot(toA - fromA, toB - fromB);
    const across: SurfacePoint = [(fromB - toB) * scale, (toA - fromA) * scale];
    surface.addQuad(finish, [
        panel(fromA - across[0], fromB - across[1], offset),
        panel(toA - across[0], toB - across[1], offset),
        panel(toA + across[0], toB + across[1], offset),
        panel(fromA + across[0], fromB + across[1], offset),
    ]);
}
