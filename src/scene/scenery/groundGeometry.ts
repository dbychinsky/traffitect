import { STATION_APRON_WIDTHS } from '#/scenery/siteGround';
import { BufferGeometry, PlaneGeometry } from 'three';
import {
    box,
    getModelDetail,
    paint,
    type Vector,
    mergeModelParts,
} from '#/scene/models/modelParts';
import { sceneColors } from '#/shared/theme/colors';

type Parts = readonly BufferGeometry[];

const { sceneryLot, sceneryWalk, sceneryWalkJoint } = sceneColors;

/**
 * Tops of the flat layers. Roads and depot lots lie above them, so a road that
 * crosses scenery always stays visible.
 */
const LAYERS = Object.freeze({
    access: 0.016,
    detail: 0.034,
    surface: 0.024,
    water: 0.03,
});

/** Creates a paved strip between a road and a parking or loading area. */
export function createDriveway(variant: number): BufferGeometry {
    // The other variants are the concrete drives of detached houses, one for
    // two cars side by side and one for a single lane.
    return variant === 0
        ? flat(sceneryLot, [1.1, 2], [0, 0], 'access')
        : mergeModelParts([
              ...createWalk(
                  variant === 1 ? 1.1 : 0.68,
                  2,
                  [0, 0],
                  [-0.5, 0, 0.5],
              ),
          ]);
}

/**
 * Creates the paved exit of a police, fire, or ambulance station.
 *
 * The second variant is as narrow as one driveway.
 */
export function createStationApron(variant: number): BufferGeometry {
    return flat(
        sceneryLot,
        [STATION_APRON_WIDTHS[variant], 1.48],
        [0, 0.16],
        'access',
    );
}

/** Creates a path from the sidewalk to the door of a building. */
export function createFootpath(variant: number): BufferGeometry {
    // The second variant continues the narrow walk of a detached house.
    return mergeModelParts(
        variant === 1
            ? createWalk(0.3, 1.8, [0, 0], [-0.45, 0, 0.45])
            : createWalk(0.56, 1.5, [0, 0.15], [-0.1, 0.4]),
    );
}

/** Creates a concrete walk along z, in the material of all paths of a town. */
function createWalk(
    width: number,
    length: number,
    [x, z]: readonly [x: number, z: number],
    joints: readonly number[],
): Parts {
    return [
        flat(sceneryWalk, [width, length], [x, z], 'detail'),
        // Expansion joints of the concrete.
        ...joints.map((jointZ) =>
            createPanel(
                sceneryWalkJoint,
                [width, 0.007],
                [x, LAYERS.detail + 0.001, jointZ],
            ),
        ),
    ];
}

/** Creates a thin sheet; only its top is visible. */
export function flat(
    color: string,
    [width, depth]: readonly [width: number, depth: number],
    [x, z]: readonly [x: number, z: number],
    layer: keyof typeof LAYERS = 'surface',
): BufferGeometry {
    const top: number = LAYERS[layer];
    if (getModelDetail() > 0) {
        return createPanel(color, [width, depth], [x, top, z]);
    }

    return box(color, [width, 0.02, depth], [x, top - 0.01, z]);
}

/** Creates a rectangle on the ground. */
export function createPanel(
    color: string,
    [width, depth]: readonly [width: number, depth: number],
    center: Vector,
): BufferGeometry {
    return paint(
        new PlaneGeometry(width, depth)
            .rotateX(-Math.PI / 2)
            .translate(...center),
        color,
    );
}
