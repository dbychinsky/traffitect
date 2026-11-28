import type { RoadPoint } from '#/roads/model';
import {
    markingFeetToScene,
    METRES_PER_FOOT,
    US_MARKING_DIMENSIONS,
} from '#/roads/markings/usMarkingReference';
import {
    centerMarkingDesign,
    mirrorMarkingDesign,
    placeMarkingDesign,
    type MarkingDesignPolygon,
    type MarkingPose,
    type MarkingScenePolygon,
} from '#/roads/markings/markingShapeGeometry';

/**
 * Lane-use arrows that have a design.
 * Combined arrows show every permitted movement of one lane.
 */
export type LaneUseArrowId =
    | 'through'
    | 'left'
    | 'right'
    | 'through-left'
    | 'through-right'
    | 'left-right'
    | 'through-left-right';

/**
 * How a design was obtained.
 * `shs-traced` follows the published SHS drawing outline.
 * `approximate` is built from traced proportions and must be replaced by the
 * SHS outline before it is presented as exact.
 */
export type PavementDesignSource = 'shs-traced' | 'approximate';

/**
 * A lane-use arrow design in metres, centred on its bounding box.
 */
export interface LaneUseArrowDesign {
    readonly id: LaneUseArrowId;
    readonly polygons: readonly MarkingDesignPolygon[];
    readonly source: PavementDesignSource;
}

/**
 * Through-arrow outline transcribed from SHS Pavement Markings, sheet 10-10.
 * Coordinates are PDF drawing points with `z` pointing down the sheet, not
 * physical dimensions.
 * Retaining the concave shoulders avoids replacing the design with a triangle.
 */
const THROUGH_ARROW_DRAWING: readonly RoadPoint[] = Object.freeze([
    { x: 106.0016, z: 368.263 },
    { x: 177.5339, z: 141.9874 },
    { x: 248.3362, z: 368.263 },
    { x: 197.9717, z: 325.9276 },
    { x: 197.2417, z: 566.8016 },
    { x: 155.6362, z: 566.8016 },
    { x: 155.6362, z: 325.9276 },
]);

const DRAWING_TIP: number = 141.9874;
const DRAWING_BOTTOM: number = 566.8016;
const DRAWING_BARB: number = 368.263;
const DRAWING_SHOULDER: number = 325.9276;

/** Physical through-arrow length on SHS 10-10. */
const THROUGH_ARROW_LENGTH_METRES: number =
    US_MARKING_DIMENSIONS.throughArrowLength * METRES_PER_FOOT;
const METRES_PER_DRAWING_POINT: number =
    THROUGH_ARROW_LENGTH_METRES / (DRAWING_BOTTOM - DRAWING_TIP);

/**
 * Head and shaft proportions of the traced through arrow, in metres.
 * Turn arrows reuse them so every arrow has the same head.
 */
const ARROW_HEAD_WIDTH: number =
    (248.3362 - 106.0016) * METRES_PER_DRAWING_POINT;
const ARROW_HEAD_LENGTH: number =
    (DRAWING_BARB - DRAWING_TIP) * METRES_PER_DRAWING_POINT;
/** Distance by which the barbs reach back past the shaft shoulders. */
const ARROW_BARB_SETBACK: number =
    (DRAWING_BARB - DRAWING_SHOULDER) * METRES_PER_DRAWING_POINT;
const ARROW_SHAFT_WIDTH: number =
    (197.9717 - 155.6362) * METRES_PER_DRAWING_POINT;

/**
 * Approximate turn geometry: centreline radius of the bend and the straight
 * run between the bend and the head.
 * These are application values, not SHS dimensions.
 */
const TURN_ARROW_BEND_RADIUS: number = 0.55;
const TURN_ARROW_RUN: number = 0.35;
const TURN_ARROW_BEND_SEGMENTS: number = 8;
/**
 * Approximate length of a combined arrow, so the turn arm branches below the
 * through head.
 */
const COMBINED_ARROW_LENGTH: number = 3.6;
const COMBINED_ARM_HEAD_CLEARANCE: number = 0.15;

/** Length selected from the 9.5-foot through-arrow dimension on SHS 10-10. */
export const THROUGH_ARROW_SCENE_LENGTH: number = markingFeetToScene(
    US_MARKING_DIMENSIONS.throughArrowLength,
);

const LANE_USE_ARROW_DESIGNS: Readonly<
    Record<LaneUseArrowId, LaneUseArrowDesign>
> = Object.freeze({
    through: createDesign('through', 'shs-traced', [
        createTracedThroughArrow(),
    ]),
    left: createDesign('left', 'approximate', [
        createLeftTurnArm(
            THROUGH_ARROW_LENGTH_METRES -
                TURN_ARROW_BEND_RADIUS -
                ARROW_HEAD_WIDTH / 2,
        ),
    ]),
    right: createDesign(
        'right',
        'approximate',
        mirrorMarkingDesign([
            createLeftTurnArm(
                THROUGH_ARROW_LENGTH_METRES -
                    TURN_ARROW_BEND_RADIUS -
                    ARROW_HEAD_WIDTH / 2,
            ),
        ]),
    ),
    'through-left': createDesign('through-left', 'approximate', [
        createStraightArrow(COMBINED_ARROW_LENGTH),
        createLeftTurnArm(getCombinedArmBendStart()),
    ]),
    'through-right': createDesign('through-right', 'approximate', [
        createStraightArrow(COMBINED_ARROW_LENGTH),
        ...mirrorMarkingDesign([createLeftTurnArm(getCombinedArmBendStart())]),
    ]),
    'left-right': createDesign('left-right', 'approximate', [
        createLeftTurnArm(
            THROUGH_ARROW_LENGTH_METRES -
                TURN_ARROW_BEND_RADIUS -
                ARROW_HEAD_WIDTH / 2,
        ),
        ...mirrorMarkingDesign([
            createLeftTurnArm(
                THROUGH_ARROW_LENGTH_METRES -
                    TURN_ARROW_BEND_RADIUS -
                    ARROW_HEAD_WIDTH / 2,
            ),
        ]),
    ]),
    'through-left-right': createDesign('through-left-right', 'approximate', [
        createStraightArrow(COMBINED_ARROW_LENGTH),
        createLeftTurnArm(getCombinedArmBendStart()),
        ...mirrorMarkingDesign([createLeftTurnArm(getCombinedArmBendStart())]),
    ]),
});

/**
 * Returns the design of a lane-use arrow.
 */
export function getLaneUseArrowDesign(id: LaneUseArrowId): LaneUseArrowDesign {
    return LANE_USE_ARROW_DESIGNS[id];
}

/**
 * Places a lane-use arrow on the road.
 * The arrow points along the pose direction.
 */
export function createLaneUseArrowPolygons(
    id: LaneUseArrowId,
    pose: MarkingPose,
): readonly MarkingScenePolygon[] {
    return placeMarkingDesign(LANE_USE_ARROW_DESIGNS[id].polygons, pose);
}

/**
 * Places the official through-arrow outline on the ground plane.
 * The direction must be a unit vector along traffic flow.
 * Undimensioned proportions retain the published drawing's aspect ratio.
 */
export function createThroughArrowOutline(
    center: RoadPoint,
    direction: RoadPoint,
): readonly RoadPoint[] {
    return createLaneUseArrowPolygons('through', { center, direction })[0];
}

function createDesign(
    id: LaneUseArrowId,
    source: PavementDesignSource,
    polygons: readonly MarkingDesignPolygon[],
): LaneUseArrowDesign {
    return Object.freeze({
        id,
        polygons: centerMarkingDesign(polygons),
        source,
    });
}

function createTracedThroughArrow(): MarkingDesignPolygon {
    return THROUGH_ARROW_DRAWING.map((point) => ({
        x: point.x * METRES_PER_DRAWING_POINT,
        z: (DRAWING_BOTTOM - point.z) * METRES_PER_DRAWING_POINT,
    }));
}

/**
 * A straight arrow with the traced head on a shaft that starts at `z = 0`.
 */
function createStraightArrow(length: number): MarkingDesignPolygon {
    const shoulder: number = length - ARROW_HEAD_LENGTH + ARROW_BARB_SETBACK;
    const barb: number = length - ARROW_HEAD_LENGTH;

    return [
        { x: -ARROW_HEAD_WIDTH / 2, z: barb },
        { x: 0, z: length },
        { x: ARROW_HEAD_WIDTH / 2, z: barb },
        { x: ARROW_SHAFT_WIDTH / 2, z: shoulder },
        { x: ARROW_SHAFT_WIDTH / 2, z: 0 },
        { x: -ARROW_SHAFT_WIDTH / 2, z: 0 },
        { x: -ARROW_SHAFT_WIDTH / 2, z: shoulder },
    ];
}

/**
 * A shaft from `z = 0` that bends left at `bendStart` and ends in the traced
 * head pointing left.
 */
function createLeftTurnArm(bendStart: number): MarkingDesignPolygon {
    const halfShaft: number = ARROW_SHAFT_WIDTH / 2;
    const radius: number = TURN_ARROW_BEND_RADIUS;
    const headAxis: number = bendStart + radius;
    const shoulderX: number = -radius - TURN_ARROW_RUN;
    const outer: RoadPoint[] = [{ x: halfShaft, z: 0 }];
    const inner: RoadPoint[] = [{ x: -halfShaft, z: 0 }];

    for (let index: number = 0; index <= TURN_ARROW_BEND_SEGMENTS; index += 1) {
        const angle: number =
            (index / TURN_ARROW_BEND_SEGMENTS) * (Math.PI / 2);

        outer.push({
            x: -radius + (radius + halfShaft) * Math.cos(angle),
            z: bendStart + (radius + halfShaft) * Math.sin(angle),
        });
        inner.push({
            x: -radius + (radius - halfShaft) * Math.cos(angle),
            z: bendStart + (radius - halfShaft) * Math.sin(angle),
        });
    }

    outer.push({ x: shoulderX, z: headAxis + halfShaft });
    inner.push({ x: shoulderX, z: headAxis - halfShaft });

    return [
        ...outer,
        {
            x: shoulderX + ARROW_BARB_SETBACK,
            z: headAxis + ARROW_HEAD_WIDTH / 2,
        },
        {
            x: shoulderX - ARROW_HEAD_LENGTH + ARROW_BARB_SETBACK,
            z: headAxis,
        },
        {
            x: shoulderX + ARROW_BARB_SETBACK,
            z: headAxis - ARROW_HEAD_WIDTH / 2,
        },
        ...inner.reverse(),
    ];
}

/**
 * Keeps the head of a combined arrow's turn arm clear of the through head.
 */
function getCombinedArmBendStart(): number {
    return (
        COMBINED_ARROW_LENGTH -
        ARROW_HEAD_LENGTH -
        COMBINED_ARM_HEAD_CLEARANCE -
        ARROW_HEAD_WIDTH / 2 -
        TURN_ARROW_BEND_RADIUS
    );
}
