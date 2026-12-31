import type { BufferGeometry } from 'three';
import { getModelDetail } from '#/scene/models/modelParts';
import { createPanel } from '#/scene/scenery/groundGeometry';
import { sceneColors } from '#/shared/theme/colors';

/** Bounds of an area on the ground. */
export interface Area {
    readonly back: number;
    readonly front: number;
    readonly left: number;
    readonly right: number;
}

const {
    roadCurbFace: JOINT,
    roadSidewalkTop: PAVING,
    sceneryBrickLight: BAND,
} = sceneColors;

/** The paving is almost as high as the sidewalk of a road. */
const PAVING_Y: number = 0.056;
const JOINT_Y: number = 0.06;
const BAND_Y: number = 0.064;
const TILE_SIZE: number = 0.25;
const JOINT_WIDTH: number = 0.012;
const BAND_WIDTH: number = 0.09;

/**
 * Creates light paving with joints and bands of brick across it.
 *
 * The bands lie half a unit beside every whole number of x, so the paving of
 * neighbouring areas fits together.
 */
export function createPlazaPaving({
    back,
    front,
    left,
    right,
}: Area): readonly BufferGeometry[] {
    const width: number = right - left;
    const depth: number = back - front;
    const x: number = (left + right) / 2;
    const z: number = (front + back) / 2;

    return [
        createPanel(PAVING, [width, depth], [x, PAVING_Y, z]),
        ...getSteps(left + 0.5, right + 0.5, 1).map((step) =>
            createPanel(BAND, [BAND_WIDTH, depth], [step - 0.5, BAND_Y, z]),
        ),
        // Joints are too thin to show from far away.
        ...(getModelDetail() > 0
            ? []
            : [
                  ...getSteps(left, right, TILE_SIZE).map((step) =>
                      createPanel(
                          JOINT,
                          [JOINT_WIDTH, depth],
                          [step, JOINT_Y, z],
                      ),
                  ),
                  ...getSteps(front, back, TILE_SIZE).map((step) =>
                      createPanel(
                          JOINT,
                          [width, JOINT_WIDTH],
                          [x, JOINT_Y, step],
                      ),
                  ),
              ]),
    ];
}

/** Lists the multiples of a size that lie inside a range. */
function getSteps(start: number, end: number, size: number): readonly number[] {
    const first: number = Math.floor(start / size) + 1;
    const last: number = Math.ceil(end / size) - 1;

    return Array.from(
        { length: Math.max(last - first + 1, 0) },
        (_, index) => (first + index) * size,
    );
}
