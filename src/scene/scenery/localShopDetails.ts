import { Color, type BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
} from '#/scene/models/modelParts';
import { createAwning } from '#/scene/scenery/buildingGeometry';
import { createPottedPlant } from '#/scene/scenery/plants/plantGeometry';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Details that give the small shops of the main street their character. They are
 * built on a wall that faces negative z at zero.
 */

type Parts = readonly BufferGeometry[];

const {
    blossomCream,
    blossomPink,
    leafShrub,
    sceneryConcrete: CONCRETE,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
} = sceneColors;

/** Height of an awning between its edge and the wall. */
const AWNING_RISE: number = 0.11;
/** Distance that the top of an awning keeps from the wall. */
const AWNING_TOP: number = 0.03;
const RIB_SPACING: number = 0.085;
/** Brightness of a seam relative to its awning. */
const SEAM_SHADE: number = 0.62;

/** Creates an awning of painted metal with standing seams and a low edge. */
export function createMetalAwning(
    color: string,
    [x, y]: readonly [x: number, y: number],
    width: number,
    depth: number = 0.26,
): Parts {
    const parts: BufferGeometry[] = [
        createAwning(color, [x, y, 0], width, depth),
        box(
            color,
            [width, 0.034, 0.014],
            [x, y - AWNING_TOP - 0.014, 0.007 - depth],
        ),
    ];
    // The seams are too thin to show from far away.
    if (getModelDetail() > 0) return parts;

    const seam: string = `#${new Color(color).multiplyScalar(SEAM_SHADE).getHexString()}`;
    const run: number = depth - AWNING_TOP;
    const count: number = Math.round(width / RIB_SPACING);
    for (let index: number = 0; index <= count; index += 1) {
        parts.push(
            box(
                seam,
                [0.01, 0.012, Math.hypot(run, AWNING_RISE)],
                [0, 0.004, 0],
            )
                .rotateX(-Math.atan2(AWNING_RISE, run))
                .translate(
                    x + (index / count - 0.5) * (width - 0.012),
                    y - AWNING_TOP + AWNING_RISE / 2,
                    -(depth + AWNING_TOP) / 2,
                ),
        );
    }

    return parts;
}

/** Creates horizontal boards on a front of a given width and height. */
export function createSiding(
    color: string,
    width: number,
    [bottom, top]: readonly [bottom: number, top: number],
): Parts {
    if (getModelDetail() > 0) return [];
    const count: number = Math.floor((top - bottom) / 0.06);

    return Array.from({ length: count }, (_, index) =>
        box(
            color,
            [width, 0.008, 0.012],
            [0, bottom + ((index + 0.5) * (top - bottom)) / count, 0],
        ),
    );
}

/** Creates a tall pot with a clipped round plant beside a door. */
export function createEntrancePlanter(x: number, z: number): Parts {
    return [
        cylinder(CONCRETE, 0.045, 0.12, [x, 0.12, z], 10, 'y', 0.062),
        cylinder(WOOD_DARK, 0.052, 0.012, [x, 0.179, z], 10, 'y'),
        ...createPottedPlant([x, 0.255, z], [0.15, 0.17, 0.15]),
    ];
}

/** Creates a wooden box with flowers below a window. */
export function createFlowerBox(x: number, z: number): Parts {
    return [
        block(WOOD, [0.3, 0.09, 0.12], [x, 0.105, z]),
        ...[-0.08, 0, 0.08].flatMap((offset, index) =>
            createPottedPlant(
                [x + offset, 0.175, z],
                [0.12, 0.09, 0.11],
                leafShrub,
                index === 1 ? blossomCream : blossomPink,
            ),
        ),
    ];
}
