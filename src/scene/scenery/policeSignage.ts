import {
    ExtrudeGeometry,
    Shape,
    ShapeGeometry,
    Vector2,
    type BufferGeometry,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LETTER_STROKES } from '#/scene/models/letterStrokes';
import {
    box,
    getModelDetail,
    paint,
    type Vector,
} from '#/scene/models/modelParts';
import { TOWN_NAME } from '#/scenery/townName';
import { sceneColors } from '#/shared/theme/colors';

const {
    foliageLight: HILL,
    policeBadge: GOLD,
    policeBodyBlack: FIELD,
    policeLettering: LETTERING,
    policePanelWhite: BORDER,
    sceneryGlassLight: SKY,
    sceneryWater: WATER,
} = sceneColors;

/** Creates the signs of the police station. All of them face negative z. */

type Parts = readonly BufferGeometry[];
/** A point on a sign: to the right of its reader, and up. */
type SignPoint = readonly [right: number, up: number];

/** Width at which the parts of the emblem are described. */
const EMBLEM_WIDTH: number = 0.38;
/** Outline of the emblem, which has the shape of a shoulder patch. */
const EMBLEM_OUTLINE: readonly SignPoint[] = [
    [-0.19, 0.19],
    [-0.12, 0.218],
    [0, 0.23],
    [0.12, 0.218],
    [0.19, 0.19],
    [0.18, 0.03],
    [0.158, -0.09],
    [0.1, -0.17],
    [0, -0.23],
    [-0.1, -0.17],
    [-0.158, -0.09],
    [-0.18, 0.03],
];
const PLATE_DEPTH: number = 0.012;
/** The picture in the circle: a creek between the hills. */
const PICTURE_UP: number = 0.015;
const PICTURE_RADIUS: number = 0.076;
const CREEK: readonly SignPoint[] = [
    [-0.004, 0.004],
    [0.006, 0.004],
    [-0.012, -0.022],
    [0.028, -0.045],
    [0.022, -0.072],
    [-0.024, -0.072],
    [-0.004, -0.047],
    [-0.034, -0.022],
];

/** Creates the emblem of the town police around a point on a surface. */
export function createPoliceEmblem([x, y, z]: Vector, width: number): Parts {
    // The plate keeps its depth, so that its layers stay apart.
    const scale: number = width / EMBLEM_WIDTH;
    const segments: number = getModelDetail() === 0 ? 20 : 8;
    const front: number = z - PLATE_DEPTH;
    const place = (geometry: BufferGeometry, color: string, depth: number) =>
        paint(
            geometry
                .scale(scale, scale, 1)
                .rotateY(Math.PI)
                .translate(x, y, depth),
            color,
        );
    const flatShape = (
        color: string,
        points: readonly SignPoint[],
        layer: number,
    ): BufferGeometry =>
        place(
            new ShapeGeometry(createShape(points)),
            color,
            front - layer * 0.0015,
        );
    const disc = (
        color: string,
        radius: number,
        [right, up]: SignPoint,
        layer: number,
    ): BufferGeometry =>
        flatShape(
            color,
            createArc([right, up], radius, 0, Math.PI * 2, segments),
            layer,
        );

    const plate = new ExtrudeGeometry(createShape(EMBLEM_OUTLINE), {
        bevelEnabled: false,
        depth: PLATE_DEPTH,
    });
    plate.deleteAttribute('uv');
    const border: BufferGeometry = place(mergeVertices(plate), BORDER, z);
    plate.dispose();

    return [
        border,
        flatShape(
            FIELD,
            EMBLEM_OUTLINE.map(([right, up]) => [right * 0.9, up * 0.9]),
            1,
        ),
        disc(GOLD, PICTURE_RADIUS + 0.012, [0, PICTURE_UP], 2),
        disc(SKY, PICTURE_RADIUS, [0, PICTURE_UP], 3),
        flatShape(
            HILL,
            [
                ...createArc(
                    [0, PICTURE_UP],
                    PICTURE_RADIUS,
                    Math.PI,
                    Math.PI * 2,
                    segments,
                ),
                [0.038, PICTURE_UP + 0.022],
                [0, PICTURE_UP + 0.004],
                [-0.035, PICTURE_UP + 0.02],
            ],
            4,
        ),
        flatShape(
            WATER,
            CREEK.map(([right, up]) => [right, up + PICTURE_UP]),
            5,
        ),
        disc(GOLD, 0.014, [0.032, PICTURE_UP + 0.04], 5),
        ...createLettering(
            TOWN_NAME.toUpperCase(),
            [x, y + 0.146 * scale, front - 0.0015],
            0.27 * scale,
        ),
        ...createLettering(
            'POLICE',
            [x, y - 0.11 * scale, front - 0.0015],
            0.2 * scale,
        ),
    ];
}

/**
 * Creates a text in a surface that faces negative z. It is readable from the
 * front and fits into a width.
 */
export function createLettering(
    text: string,
    [x, y, z]: Vector,
    maximumWidth: number,
): Parts {
    if (getModelDetail() === 2) return [];

    const widthInUnits: number = text.length * 3.5 - 1.5;
    const unit: number = Math.min(0.018, maximumWidth / widthInUnits);
    const advance: number = unit * 3.5;
    const width: number = widthInUnits * unit;
    // A thinner stroke would disappear in the distant model.
    const stroke: number = unit * (getModelDetail() === 0 ? 0.55 : 0.75);

    return [...text].flatMap((letter, index) =>
        LETTER_STROKES[letter].flatMap((line) =>
            line.slice(1).map(([toRight, toUp], item) => {
                const [fromRight, fromUp] = line[item];
                const right: number = (toRight - fromRight) * unit;
                const up: number = (toUp - fromUp) * unit;
                const middle: number =
                    index * advance + ((fromRight + toRight) / 2) * unit;

                // The reader looks along positive z, so right is negative x.
                return box(
                    LETTERING,
                    [Math.hypot(right, up) + stroke, stroke, 0.012],
                    [0, 0, 0],
                    Math.atan2(up, -right),
                ).translate(
                    x + width / 2 - middle,
                    y + ((fromUp + toUp) / 2 - 2) * unit,
                    // Only a thin edge stands out, so no shadow lifts it off.
                    z + 0.002,
                );
            }),
        ),
    );
}

function createShape(points: readonly SignPoint[]): Shape {
    return new Shape(points.map(([right, up]) => new Vector2(right, up)));
}

/** Returns the points of an arc; a full circle does not repeat its start. */
function createArc(
    [right, up]: SignPoint,
    radius: number,
    from: number,
    to: number,
    segments: number,
): readonly SignPoint[] {
    const isCircle: boolean = to - from >= Math.PI * 2;

    return Array.from(
        { length: isCircle ? segments : segments + 1 },
        (_, index): SignPoint => {
            const angle: number = from + ((to - from) * index) / segments;

            return [
                right + Math.cos(angle) * radius,
                up + Math.sin(angle) * radius,
            ];
        },
    );
}
