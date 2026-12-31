import type { BufferGeometry } from 'three';
import { block, getModelDetail } from '#/scene/models/modelParts';
import { createPanel } from '#/scene/scenery/groundGeometry';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The paving of pedestrian areas: light concrete slabs, and muted brick pavers
 * as local accents before doors, on terraces, and beside planting.
 */

/** Bounds of an area on the ground. */
export interface Area {
    readonly back: number;
    readonly front: number;
    readonly left: number;
    readonly right: number;
}

const {
    sceneryPaver: PAVER,
    sceneryPaverMortar: MORTAR,
    sceneryPaverShade: PAVER_SHADE,
    sceneryWalk: CONCRETE,
    sceneryWalkJoint: JOINT,
    sceneryWalkLight: CONCRETE_LIGHT,
    sceneryWalkShade: CONCRETE_SHADE,
} = sceneColors;

/** The paving is almost as high as the sidewalk of a road. */
const BASE_HEIGHT: number = 0.054;
const CONCRETE_Y: number = 0.056;
const JOINT_Y: number = 0.058;
/** Brick lies on top of the concrete where both cover a place. */
const MORTAR_Y: number = 0.061;
const BRICK_Y: number = 0.064;
const SLAB_SIZE: number = 0.55;
const JOINT_WIDTH: number = 0.007;
const BRICK_LENGTH: number = 0.11;
const BRICK_WIDTH: number = 0.055;
const BRICK_GAP: number = 0.008;

/**
 * Creates concrete paving in slabs of slightly different shades with thin
 * expansion joints.
 *
 * The slabs follow one grid, so the paving of neighbouring areas fits together.
 */
export function createPlazaPaving(area: Area): readonly BufferGeometry[] {
    // Joints and shades are too fine to show from far away.
    if (getModelDetail() > 0) {
        return [createSheet(CONCRETE, area, CONCRETE_Y)];
    }

    const columns = getCells(area.left, area.right, SLAB_SIZE, 0);
    const rows = getCells(area.front, area.back, SLAB_SIZE, 0);

    return [
        ...rows.flatMap(([front, back, row]) =>
            columns.map(([left, right, column]) =>
                createSheet(
                    getSlabColor(column, row),
                    { back, front, left, right },
                    CONCRETE_Y,
                ),
            ),
        ),
        ...columns.slice(1).map(([left]) =>
            createSheet(
                JOINT,
                {
                    ...area,
                    left: left - JOINT_WIDTH / 2,
                    right: left + JOINT_WIDTH / 2,
                },
                JOINT_Y,
            ),
        ),
        ...rows.slice(1).map(([front]) =>
            createSheet(
                JOINT,
                {
                    ...area,
                    front: front - JOINT_WIDTH / 2,
                    back: front + JOINT_WIDTH / 2,
                },
                JOINT_Y,
            ),
        ),
    ];
}

/** Creates a slab under paving, whose sides show beside the open ground. */
export function createPavingBase({
    back,
    front,
    left,
    right,
}: Area): BufferGeometry {
    return block(
        sceneColors.roadCurbTop,
        [right - left, BASE_HEIGHT, back - front],
        [(left + right) / 2, BASE_HEIGHT / 2, (front + back) / 2],
    );
}

/** Creates concrete paving on its own slab. */
export function createRaisedPaving(area: Area): readonly BufferGeometry[] {
    return [createPavingBase(area), ...createPlazaPaving(area)];
}

/** Creates muted brick pavers, each course shifted by half a brick. */
export function createBrickPaving(area: Area): readonly BufferGeometry[] {
    if (getModelDetail() > 0) return [createSheet(PAVER, area, BRICK_Y)];

    const courses = getCells(area.front, area.back, BRICK_WIDTH, 0);

    return [
        createSheet(MORTAR, area, MORTAR_Y),
        ...courses.flatMap(([front, back, course]) =>
            getCells(
                area.left,
                area.right,
                BRICK_LENGTH,
                Math.abs(course % 2) * (BRICK_LENGTH / 2),
            )
                .filter(([left, right]) => right - left > BRICK_GAP * 2)
                .map(([left, right, index]) =>
                    createSheet(
                        getNoise(index, course) < 0.3 ? PAVER_SHADE : PAVER,
                        {
                            back: back - BRICK_GAP / 2,
                            front: front + BRICK_GAP / 2,
                            left: left + BRICK_GAP / 2,
                            right: right - BRICK_GAP / 2,
                        },
                        BRICK_Y,
                    ),
                ),
        ),
    ];
}

function createSheet(
    color: string,
    { back, front, left, right }: Area,
    y: number,
): BufferGeometry {
    return createPanel(
        color,
        [right - left, back - front],
        [(left + right) / 2, y, (front + back) / 2],
    );
}

/**
 * Cuts a range along a grid. Returns the start, the end, and the grid index of
 * each part.
 */
function getCells(
    start: number,
    end: number,
    size: number,
    shift: number,
): readonly (readonly [start: number, end: number, index: number])[] {
    const first: number = Math.floor((start - shift) / size);
    const last: number = Math.ceil((end - shift) / size);

    return Array.from({ length: last - first }, (_, item) => {
        const index: number = first + item;

        return [
            Math.max(start, index * size + shift),
            Math.min(end, (index + 1) * size + shift),
            index,
        ] as const;
    }).filter(([from, to]) => to - from > 0.001);
}

function getSlabColor(column: number, row: number): string {
    const noise: number = getNoise(column, row);
    if (noise < 0.22) return CONCRETE_SHADE;

    return noise > 0.8 ? CONCRETE_LIGHT : CONCRETE;
}

/** Returns a number from zero to one that only depends on the grid cell. */
function getNoise(column: number, row: number): number {
    const value: number =
        Math.sin(column * 12.9898 + row * 78.233) * 43758.5453;

    return value - Math.floor(value);
}
