import type { BufferGeometry } from 'three';
import { block, box } from '#/scene/models/modelParts';
import {
    createReflections,
    createWindow,
} from '#/scene/scenery/buildingWindows';
import { createLettering } from '#/scene/scenery/signLettering';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Parts of the walls of the shopping center. Every part is built on a wall that
 * faces negative z at zero, with x along the wall, and `placeOnWall` moves it.
 */

type Parts = readonly BufferGeometry[];

/** Names the direction in which a wall looks. */
export type Facing = 'back' | 'front' | 'left' | 'right';

const {
    sceneryFrame: FRAME,
    sceneryConcrete: CONCRETE,
    sceneryGlass: GLASS,
    sceneryTrim: TRIM,
    serviceMetal: METAL,
    vehicleFront: LIGHT,
} = sceneColors;

const ROTATIONS: Readonly<Record<Facing, number>> = {
    back: Math.PI,
    front: 0,
    left: Math.PI / 2,
    right: -Math.PI / 2,
};
/** Top of the pavement on which the building stands. */
const PAVING_Y: number = 0.06;
const PANE_WIDTH: number = 0.2;

/** Moves parts to a wall; the point lies on the surface of the wall. */
export function placeOnWall(
    parts: Parts,
    facing: Facing,
    [x, z]: readonly [x: number, z: number],
): Parts {
    return parts.map((part) =>
        part.rotateY(ROTATIONS[facing]).translate(x, 0, z),
    );
}

/** Creates a shop window from the pavement up, divided by dark bars. */
export function createStorefront(
    x: number,
    width: number,
    height: number = 0.46,
): Parts {
    const y: number = PAVING_Y + 0.04 + height / 2;
    const paneCount: number = Math.max(Math.round(width / PANE_WIDTH), 1);
    const pane: number = width / paneCount;

    return [
        box(FRAME, [width + 0.06, height + 0.06, 0.05], [x, y, 0]),
        box(GLASS, [width, height, 0.065], [x, y, 0]),
        // Lamps behind the glass.
        box(LIGHT, [width - 0.04, 0.022, 0.069], [x, y + height * 0.4, 0]),
        ...Array.from({ length: paneCount }, (_, index) =>
            createReflections([pane, height * 0.72]).map((part) =>
                part
                    .scale(1, 1, 1.38)
                    .translate(
                        x - width / 2 + (index + 0.5) * pane,
                        y - height * 0.07,
                        0,
                    ),
            ),
        ).flat(),
        ...Array.from({ length: paneCount - 1 }, (_, index) =>
            box(
                FRAME,
                [0.018, height, 0.076],
                [x - width / 2 + (index + 1) * pane, y, 0],
            ),
        ),
        ...[0.3, -0.32].map((share) =>
            box(FRAME, [width, 0.018, 0.076], [x, y + share * height, 0]),
        ),
    ];
}

/** Creates a glazed door in a dark frame with a mat before it. */
export function createGlassDoor(x: number, width: number = 0.24): Parts {
    const height: number = 0.4;
    const y: number = PAVING_Y + height / 2;

    return [
        box(FRAME, [width + 0.07, height + 0.05, 0.05], [x, y + 0.02, 0]),
        box(GLASS, [width, height - 0.06, 0.065], [x, y + 0.02, 0]),
        ...createReflections([width, height - 0.08]).map((part) =>
            part.scale(1, 1, 1.38).translate(x, y + 0.02, 0),
        ),
        box(METAL, [0.014, 0.13, 0.095], [x + width / 2 - 0.04, y, 0]),
        box(FRAME, [width, 0.01, 0.14], [x, PAVING_Y + 0.006, -0.09]),
    ];
}

/** Creates an office window with dark bars and a light sill. */
export function createOfficeWindow(
    x: number,
    y: number,
    [width, height]: readonly [width: number, height: number],
): Parts {
    return [
        ...createWindow([x, y, 0], 'street', [width, height], FRAME),
        box(FRAME, [width, 0.018, 0.055], [x, y + height * 0.17, 0]),
        block(
            CONCRETE,
            [width + 0.09, 0.03, 0.07],
            [x, y - height / 2 - 0.035, 0],
        ),
    ];
}

/** Creates a dark board that stands out from the wall and carries a name. */
export function createSignBoard(
    texts: readonly string[],
    x: number,
    y: number,
    width: number,
): Parts {
    const depth: number = 0.07;
    const share: number = width / texts.length;

    return [
        block(FRAME, [width, 0.15, depth], [x, y, -depth / 2]),
        ...texts.flatMap((text, index) =>
            createLettering(
                text,
                [
                    // A viewer in front of the wall reads towards negative x.
                    x + width / 2 - (index + 0.5) * share,
                    y,
                    -depth,
                ],
                share - 0.14,
                TRIM,
            ),
        ),
    ];
}

/** Creates a flat canopy that hangs on two rods. */
export function createCanopy(
    x: number,
    y: number,
    width: number,
    depth: number = 0.26,
): Parts {
    return [
        block(FRAME, [width, 0.045, depth], [x, y, -depth / 2]),
        box(
            TRIM,
            [width - 0.05, 0.012, depth - 0.05],
            [x, y - 0.026, -depth / 2],
        ),
        ...[-1, 1].map((side) =>
            box(METAL, [0.012, 0.012, depth], [0, 0, 0])
                .rotateX(0.5)
                .translate(
                    x + side * (width / 2 - 0.06),
                    y + 0.085,
                    -depth / 2 + 0.02,
                ),
        ),
    ];
}

/** Creates a slim lamp that lights the wall above and below. */
export function createWallLamp(x: number, y: number = 0.46): Parts {
    return [
        box(FRAME, [0.035, 0.12, 0.05], [x, y, -0.025]),
        ...[-1, 1].map((side) =>
            box(LIGHT, [0.027, 0.012, 0.04], [x, y + side * 0.065, -0.025]),
        ),
    ];
}

/** Creates a steel door for the staff with a lamp under a small canopy. */
export function createServiceDoor(x: number): Parts {
    return [
        box(FRAME, [0.25, 0.42, 0.03], [x, PAVING_Y + 0.21, 0]),
        box(METAL, [0.2, 0.38, 0.045], [x, PAVING_Y + 0.19, 0]),
        box(FRAME, [0.03, 0.02, 0.06], [x + 0.07, PAVING_Y + 0.18, 0]),
        block(FRAME, [0.32, 0.03, 0.13], [x, 0.53, -0.065]),
        box(LIGHT, [0.08, 0.012, 0.04], [x, 0.509, -0.065]),
    ];
}

/** Creates a gate of horizontal slats for deliveries. */
export function createRollerGate(x: number, width: number): Parts {
    const height: number = 0.46;
    const slatCount: number = 6;

    return [
        box(FRAME, [width + 0.08, height + 0.04, 0.03], [x, 0.31, 0]),
        box(TRIM, [width, height, 0.045], [x, 0.29, 0]),
        ...Array.from({ length: slatCount }, (_, index) =>
            box(
                METAL,
                [width, 0.012, 0.055],
                [x, PAVING_Y + ((index + 1) * height) / (slatCount + 1), 0],
            ),
        ),
        // Rubber buffers protect the wall from trucks.
        ...[-1, 1].map((side) =>
            block(
                FRAME,
                [0.05, 0.12, 0.06],
                [x + side * (width / 2 + 0.08), 0.14, -0.03],
            ),
        ),
    ];
}
