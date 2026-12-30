import {
    type BufferGeometry,
    CircleGeometry,
    CylinderGeometry,
    MathUtils,
    PlaneGeometry,
    RingGeometry,
} from 'three';
import { LETTER_STROKES } from '#/scene/models/letterStrokes';
import { getModelDetail, paint } from '#/scene/models/modelParts';
import { flat } from '#/scene/scenery/groundGeometry';
import { sceneColors } from '#/shared/theme/colors';

/* Painted signs on the parking of a public building. */

type Parts = readonly BufferGeometry[];

const LINE: string = sceneColors.roadMarking;
const HATCH: string = sceneColors.serviceVehiclePaint;
/** Lies above the coloured spaces. */
const SYMBOL_Y: number = 0.036;

/**
 * Creates a small road arrow in a direction along x or z.
 *
 * The head starts where the shaft ends, because sheets at one height flicker.
 */
export function createArrow(
    [x, z]: readonly [x: number, z: number],
    [directionX, directionZ]: readonly [x: number, z: number],
): Parts {
    const length: number = 0.18;
    const headRadius: number = 0.08;
    const headOffset: number = (length + headRadius) / 2;

    return [
        flat(
            LINE,
            directionX === 0 ? [0.04, length] : [length, 0.04],
            [x, z],
            'detail',
        ),
        paint(
            new CylinderGeometry(headRadius, headRadius, 0.012, 3)
                .rotateY(Math.atan2(directionX, directionZ))
                .translate(
                    x + directionX * headOffset,
                    0.028,
                    z + directionZ * headOffset,
                ),
            LINE,
        ),
    ];
}

/** Creates the white star of the ambulance spaces. */
export function createAmbulanceSymbol(x: number, z: number): Parts {
    return [0, 1, 2].map((index) =>
        createSymbolBar([0, 0], [0.24, 0.06], (index * Math.PI) / 3).translate(
            x,
            0,
            z,
        ),
    );
}

/** Creates a yellow frame with diagonal stripes where nobody may park. */
export function createNoParkingZone(
    [x, z]: readonly [x: number, z: number],
    [width, depth]: readonly [width: number, depth: number],
    stripeCount: number,
): Parts {
    const lineWidth: number = 0.04;
    const halfWidth: number = width / 2;
    const halfDepth: number = depth / 2;
    const reach: number = halfWidth + halfDepth;
    const stripes: Parts = Array.from({ length: stripeCount }, (_, index) => {
        // Every stripe follows the line x + z = sum.
        const sum: number = -reach + ((index + 0.5) * 2 * reach) / stripeCount;
        const start: number = Math.max(-halfWidth, sum - halfDepth);
        const end: number = Math.min(halfWidth, sum + halfDepth);
        const middle: number = (start + end) / 2;

        return flat(
            HATCH,
            [(end - start) * Math.SQRT2, lineWidth],
            [0, 0],
            'detail',
        )
            .rotateY(Math.PI / 4)
            .translate(x + middle, 0, z + sum - middle);
    });

    return [
        ...stripes,
        ...[-1, 1].flatMap((side) => [
            flat(
                HATCH,
                [width + lineWidth, lineWidth],
                [x, z + side * halfDepth],
                'detail',
            ),
            flat(
                HATCH,
                [lineWidth, depth + lineWidth],
                [x + side * halfWidth, z],
                'detail',
            ),
        ]),
    ];
}

/** Lines of the wheelchair user; the second coordinate points up. */
const WHEELCHAIR_LINES: readonly {
    readonly from: readonly [right: number, up: number];
    readonly to: readonly [right: number, up: number];
    readonly width: number;
}[] = [
    // Back, arm, seat, leg, and foot.
    { from: [-0.075, 0.12], to: [-0.06, -0.02], width: 0.045 },
    { from: [-0.065, 0.055], to: [0.04, 0.055], width: 0.03 },
    { from: [-0.06, -0.02], to: [0.07, -0.02], width: 0.04 },
    { from: [0.07, -0.02], to: [0.125, -0.155], width: 0.04 },
    { from: [0.125, -0.155], to: [0.165, -0.14], width: 0.032 },
];

/** Creates a white wheelchair symbol that drivers in the aisle can read. */
export function createWheelchairSymbol(x: number, z: number): Parts {
    const segments: number = getModelDetail() === 0 ? 24 : 10;
    const place = (shape: BufferGeometry, right: number, up: number) =>
        paint(
            shape.rotateX(-Math.PI / 2).translate(right, SYMBOL_Y, -up),
            LINE,
        );

    return [
        place(new CircleGeometry(0.042, segments / 2), -0.08, 0.185),
        // The wheel is open behind the leg.
        place(
            new RingGeometry(
                0.095,
                0.13,
                segments,
                1,
                MathUtils.degToRad(125),
                MathUtils.degToRad(205),
            ),
            -0.03,
            -0.08,
        ),
        ...WHEELCHAIR_LINES.map(({ from, to, width }) => {
            const right: number = to[0] - from[0];
            const up: number = to[1] - from[1];

            return createSymbolBar(
                [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2],
                [Math.hypot(right, up) + width, width],
                Math.atan2(up, right),
            );
        }),
    ].map((part) => part.rotateY(Math.PI / 2).translate(x, 0, z));
}

/** Creates a flat bar; the second coordinate points up in the symbol. */
function createSymbolBar(
    [right, up]: readonly [right: number, up: number],
    [width, height]: readonly [width: number, height: number],
    turnRadians: number,
): BufferGeometry {
    return paint(
        new PlaneGeometry(width, height)
            .rotateX(-Math.PI / 2)
            .rotateY(turnRadians)
            .translate(right, SYMBOL_Y, -up),
        LINE,
    );
}

/** Creates a painted word that drivers in the aisle can read. */
export function createGroundText(
    text: string,
    [x, z]: readonly [x: number, z: number],
    unit: number,
): Parts {
    if (getModelDetail() > 0) return [];

    const advance: number = unit * 3.1;
    const start: number = -(text.length * advance - unit * 1.1) / 2;

    return [...text].flatMap((letter, index) =>
        LETTER_STROKES[letter].flatMap((line) =>
            line.slice(1).map(([toRight, toUp], item) => {
                const [fromRight, fromUp] = line[item];
                const right: number = (toRight - fromRight) * unit;
                const up: number = (toUp - fromUp) * unit;

                return createSymbolBar(
                    [
                        start +
                            index * advance +
                            ((fromRight + toRight) / 2) * unit,
                        ((fromUp + toUp) / 2 - 2) * unit,
                    ],
                    [Math.hypot(right, up) + unit * 0.6, unit * 0.7],
                    Math.atan2(up, right),
                )
                    .rotateY(Math.PI / 2)
                    .translate(x, 0, z);
            }),
        ),
    );
}
