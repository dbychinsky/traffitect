import type { BufferGeometry } from 'three';
import { box, type Vector } from '#/scene/models/modelParts';
import { sceneColors } from '#/shared/theme/colors';

const {
    sceneryGlass: GLASS,
    sceneryGlassLight: GLASS_LIGHT,
    sceneryTrim: TRIM,
} = sceneColors;

/** A narrower pane has room for one reflection only. */
const DOUBLE_REFLECTION_WIDTH: number = 0.4;

/**
 * Creates slanted reflections around the middle of a pane that faces z. They
 * make it look like glass.
 */
export function createReflections([width, height]: readonly [
    width: number,
    height: number,
]): readonly BufferGeometry[] {
    const centres: readonly number[] =
        width < DOUBLE_REFLECTION_WIDTH ? [0] : [-width / 4, width / 4];
    // A long stripe would leave a narrow pane at the side.
    const length: number = Math.min(height * 0.86, width * 1.2);

    return centres.flatMap((centre) =>
        [0.05, 0.022].map((size, index) =>
            box(
                GLASS_LIGHT,
                [size, length, 0.049],
                [centre + index * 0.055 - 0.02, 0, 0],
                -0.4,
            ),
        ),
    );
}

/** Creates a window with a frame, light by default, and a bar in its middle. */
export function createWindow(
    [x, y, z]: Vector,
    wall: 'side' | 'street',
    [width, height]: readonly [width: number, height: number],
    frame: string = TRIM,
): readonly BufferGeometry[] {
    return [
        box(frame, [width + 0.05, height + 0.05, 0.03], [0, 0, 0]),
        box(GLASS, [width, height, 0.045], [0, 0, 0]),
        box(frame, [0.02, height, 0.055], [0, 0, 0]),
        ...createReflections([width, height]),
    ].map((part) =>
        part.rotateY(wall === 'side' ? Math.PI / 2 : 0).translate(x, y, z),
    );
}
