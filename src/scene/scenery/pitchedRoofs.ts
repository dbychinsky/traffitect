import { Color, type BufferGeometry } from 'three';
import {
    block,
    box,
    getModelDetail,
    hull,
    type Vector,
} from '#/scene/models/modelParts';
import { createPanel } from '#/scene/scenery/groundGeometry';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Pitched roofs of the small businesses: thick slopes that reach over the walls,
 * with courses of shingles or seams of metal, light boards, and a ridge.
 */

type Parts = readonly BufferGeometry[];

const { sceneryTrim: TRIM, serviceMetal: METAL } = sceneColors;

const THICKNESS: number = 0.032;
const SEAM_SPACING: number = 0.15;
const COURSE_DEPTH: number = 0.115;
/** A course lies flatter than the roof, so its lower edge casts a shade. */
const COURSE_TILT: number = 0.09;
const JOINT_SPACING: number = 0.21;
/** Brightness of a joint or a seam relative to its roof. */
const JOINT_SHADE: number = 0.78;
/** Brightness of the caps on the edges of a hipped roof. */
const CAP_SHADE: number = 0.92;
const SEAM_LIGHT: number = 1.22;

/** Describes a slope that falls from a ridge to an eave. */
interface Slope {
    readonly color: string;
    readonly finish: 'seams' | 'shingles';
    readonly length: number;
    /** Length of the slope from its ridge to its eave. */
    readonly run: number;
}

function shade(color: string, factor: number): string {
    return `#${new Color(color).multiplyScalar(factor).getHexString()}`;
}

/** Creates a straight beam between two points. */
export function createBeam(
    color: string,
    from: Vector,
    to: Vector,
    [width, height]: readonly [width: number, height: number],
): BufferGeometry {
    const [x, y, z] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const length: number = Math.hypot(x, y, z);

    return box(color, [length, height, width], [0, 0, 0])
        .rotateZ(Math.asin(y / length))
        .rotateY(-Math.atan2(z, x))
        .translate(
            (from[0] + to[0]) / 2,
            (from[1] + to[1]) / 2,
            (from[2] + to[2]) / 2,
        );
}

/**
 * Creates a slope that lies flat, with its middle at zero, its length along x,
 * and its eave at positive z.
 */
function createFlatSlope({ color, finish, length, run }: Slope): Parts {
    const level = getModelDetail();
    const slab: BufferGeometry = block(
        color,
        [length, THICKNESS, run],
        [0, THICKNESS / 2, 0],
    );
    if (level === 2) return [slab];

    if (finish === 'seams') {
        // A seam is too thin to show from far away.
        const count: number =
            level === 0 ? Math.round(length / SEAM_SPACING) : 0;
        const seam: string = shade(color, SEAM_LIGHT);

        return [
            slab,
            ...Array.from({ length: count }, (_, index) =>
                box(
                    seam,
                    [0.012, 0.016, run],
                    [
                        ((index + 0.5) / count - 0.5) * length,
                        THICKNESS + 0.006,
                        0,
                    ],
                ),
            ),
        ];
    }

    const rows: number = Math.max(
        Math.round(run / COURSE_DEPTH / (level === 0 ? 1 : 2)),
        1,
    );
    const step: number = run / rows;
    const joints: number = Math.round(length / JOINT_SPACING);
    const joint: string = shade(color, JOINT_SHADE);

    return [
        slab,
        ...Array.from({ length: rows }, (_, row) => {
            const z: number = ((row + 0.5) / rows - 0.5) * run;

            return [
                box(color, [length, 0.01, step + 0.004], [0, 0, 0])
                    .rotateX(-COURSE_TILT)
                    .translate(0, THICKNESS + 0.005, z),
                ...(level === 0
                    ? Array.from({ length: joints - (row % 2) }, (_, index) =>
                          createPanel(
                              joint,
                              [0.009, step * 0.86],
                              [0, 0.0062, 0],
                          )
                              .rotateX(-COURSE_TILT)
                              .translate(
                                  ((index + 0.5 + (row % 2) / 2) / joints -
                                      0.5) *
                                      length,
                                  THICKNESS + 0.005,
                                  z,
                              ),
                      )
                    : []),
            ];
        }).flat(),
    ];
}

/** Describes a roof with one ridge, or a part of it. */
export interface PitchedRoof {
    /** Direction of the ridge. */
    readonly axis: 'x' | 'z';
    readonly center: readonly [x: number, z: number];
    readonly color: string;
    readonly eaves: number;
    readonly finish: Slope['finish'];
    /** Length along the ridge, with both overhangs. */
    readonly length: number;
    readonly rise: number;
    /** Width across the ridge, with both overhangs. */
    readonly span: number;
    /** Colour of the boards along the edges. */
    readonly trim?: string;
}

/** Describes two equal slopes on both sides of a ridge along x. */
interface SlopePair extends Pick<PitchedRoof, 'color' | 'finish' | 'length'> {
    readonly hasGutter: boolean;
    /** Lower and upper edge as the distance from the ridge and the height. */
    readonly lower: readonly [distance: number, y: number];
    readonly trim: string;
    readonly upper: readonly [distance: number, y: number];
}

/** Creates two slopes with boards along their open edges. */
function createSlopePair({
    color,
    finish,
    hasGutter,
    length,
    lower: [lowerDistance, lowerY],
    trim,
    upper: [upperDistance, upperY],
}: SlopePair): Parts {
    const across: number = lowerDistance - upperDistance;
    const rise: number = upperY - lowerY;
    const run: number = Math.hypot(across, rise) + 0.012;
    const angle: number = Math.atan2(rise, across);

    return [0, Math.PI].flatMap((turn) =>
        [
            ...createFlatSlope({ color, finish, length, run }),
            ...[-1, 1].map((end) =>
                block(trim, [0.03, 0.06, run], [(end * length) / 2, 0.006, 0]),
            ),
            ...(hasGutter
                ? [
                      block(trim, [length, 0.05, 0.026], [0, 0.004, run / 2]),
                      box(
                          METAL,
                          [length, 0.022, 0.03],
                          [0, 0.012, run / 2 + 0.024],
                      ),
                  ]
                : []),
        ].map((part) =>
            part
                .rotateX(angle)
                .translate(
                    0,
                    (lowerY + upperY) / 2,
                    (lowerDistance + upperDistance) / 2,
                )
                .rotateY(turn),
        ),
    );
}

function createRidge(color: string, length: number, y: number): BufferGeometry {
    return block(
        shade(color, JOINT_SHADE),
        [length + 0.014, 0.03, 0.07],
        [0, y + THICKNESS, 0],
    );
}

/** Creates both slopes of a roof with boards, a ridge, and gutters. */
export function createPitchedRoof({
    axis,
    center: [x, z],
    color,
    eaves,
    finish,
    length,
    rise,
    span,
    trim = TRIM,
}: PitchedRoof): Parts {
    return [
        ...createSlopePair({
            color,
            finish,
            hasGutter: true,
            length,
            lower: [span / 2, eaves],
            trim,
            upper: [0, eaves + rise],
        }),
        createRidge(color, length, eaves + rise),
    ].map((part) =>
        part.rotateY(axis === 'x' ? 0 : Math.PI / 2).translate(x, 0, z),
    );
}

/** Describes the roof of a barn, which is steep below a knee and flat above. */
export interface BarnRoof extends PitchedRoof {
    /** Distance of the knee from the ridge, and its height above the eaves. */
    readonly knee: readonly [distance: number, height: number];
}

/** Creates the four slopes of a barn roof. */
export function createBarnRoof({
    axis,
    center: [x, z],
    color,
    eaves,
    finish,
    knee: [kneeDistance, kneeHeight],
    length,
    rise,
    span,
    trim = TRIM,
}: BarnRoof): Parts {
    const knee: readonly [number, number] = [kneeDistance, eaves + kneeHeight];

    return [
        ...createSlopePair({
            color,
            finish,
            hasGutter: true,
            length,
            lower: [span / 2, eaves],
            trim,
            upper: knee,
        }),
        ...createSlopePair({
            color,
            finish,
            hasGutter: false,
            length,
            lower: knee,
            trim,
            upper: [0, eaves + rise],
        }),
        createRidge(color, length, eaves + rise),
    ].map((part) =>
        part.rotateY(axis === 'x' ? 0 : Math.PI / 2).translate(x, 0, z),
    );
}

/** Creates the walls below a barn roof. */
export function createBarnWall(
    color: string,
    roof: BarnRoof,
    length: number,
): Parts {
    const [kneeDistance, kneeHeight] = roof.knee;
    const wall: BufferGeometry = hull(
        color,
        {
            maxX: length / 2,
            minX: -length / 2,
            width: roof.span - 0.1,
            y: roof.eaves - 0.01,
        },
        {
            maxX: length / 2,
            minX: -length / 2,
            width: kneeDistance * 2 - 0.02,
            y: roof.eaves + kneeHeight - 0.01,
        },
    );
    if (roof.axis === 'z') wall.rotateY(Math.PI / 2);

    return [
        wall.translate(roof.center[0], 0, roof.center[1]),
        createGableWall(
            color,
            {
                ...roof,
                eaves: roof.eaves + kneeHeight - 0.01,
                rise: roof.rise - kneeHeight + 0.01,
                span: kneeDistance * 2 + 0.06,
            },
            length,
        ),
    ];
}

/** Creates the wall that closes the triangle below a pitched roof. */
export function createGableWall(
    color: string,
    { axis, center: [x, z], eaves, rise, span }: PitchedRoof,
    length: number,
): BufferGeometry {
    const wall: BufferGeometry = hull(
        color,
        {
            maxX: length / 2,
            minX: -length / 2,
            width: span - 0.1,
            y: eaves - 0.01,
        },
        {
            maxX: length / 2,
            minX: -length / 2,
            width: 0.03,
            y: eaves + rise - 0.015,
        },
    );
    if (axis === 'z') wall.rotateY(Math.PI / 2);

    return wall.translate(x, 0, z);
}

/** Describes a roof that rises from all four sides. */
export interface HippedRoof {
    readonly center: readonly [x: number, z: number];
    readonly color: string;
    readonly eaves: number;
    readonly rise: number;
    readonly size: readonly [width: number, depth: number];
}

/**
 * Creates a roof with slopes on all sides. Each course reaches over the one
 * below it, and caps cover the edges where two slopes meet.
 */
export function createHippedRoof({
    center: [x, z],
    color,
    eaves,
    rise,
    size: [width, depth],
}: HippedRoof): Parts {
    const level = getModelDetail();
    const shortSide: number = Math.min(width, depth);
    const ridgeX: number = Math.max(width - depth, 0) / 2 + 0.012;
    const ridgeZ: number = Math.max(depth - width, 0) / 2 + 0.012;
    const fullRows: number = Math.round(
        Math.hypot(shortSide / 2, rise) / COURSE_DEPTH,
    );
    const rows: number = level === 0 ? fullRows : level === 1 ? 3 : 1;
    const lip: number = level === 0 ? 0.016 : 0;
    const halfX = (share: number): number =>
        width / 2 + (ridgeX - width / 2) * share;
    const halfZ = (share: number): number =>
        depth / 2 + (ridgeZ - depth / 2) * share;
    const cap: string = shade(color, CAP_SHADE);
    const top: number = eaves + rise;

    return [
        ...Array.from({ length: rows }, (_, row) => {
            const from: number = row / rows;
            const to: number = (row + 1) / rows;

            return hull(
                color,
                {
                    maxX: halfX(from) + lip,
                    minX: -halfX(from) - lip,
                    width: (halfZ(from) + lip) * 2,
                    y: eaves + from * rise,
                },
                {
                    maxX: halfX(to),
                    minX: -halfX(to),
                    width: halfZ(to) * 2,
                    y: eaves + to * rise,
                },
            );
        }),
        ...(level === 2
            ? []
            : [-1, 1].flatMap((sideX) =>
                  [-1, 1].map((sideZ) =>
                      createBeam(
                          cap,
                          [
                              (sideX * width) / 2,
                              eaves + 0.012,
                              (sideZ * depth) / 2,
                          ],
                          [sideX * ridgeX, top + 0.01, sideZ * ridgeZ],
                          [0.04, 0.018],
                      ),
                  ),
              )),
        box(
            cap,
            [ridgeX * 2 + 0.05, 0.026, ridgeZ * 2 + 0.05],
            [0, top + 0.008, 0],
        ),
        // A light board and a gutter close the eaves.
        block(TRIM, [width + 0.02, 0.05, depth + 0.02], [0, eaves - 0.022, 0]),
        ...[-1, 1].flatMap((side) => [
            box(
                METAL,
                [width + 0.07, 0.024, 0.028],
                [0, eaves - 0.006, side * (depth / 2 + 0.024)],
            ),
            box(
                METAL,
                [0.028, 0.024, depth + 0.02],
                [side * (width / 2 + 0.024), eaves - 0.006, 0],
            ),
        ]),
    ].map((part) => part.translate(x, 0, z));
}
