import { TorusGeometry, type BufferGeometry } from 'three';
import {
    blob,
    block,
    box,
    cylinder,
    getModelDetail,
    paint,
    type Vector,
} from '#/scene/models/modelParts';
import { flat } from '#/scene/scenery/groundGeometry';
import { measure } from '#/scene/scenery/localBusinessParts';
import { createBeam } from '#/scene/scenery/pitchedRoofs';
import {
    BODY_LEVELS,
    paintBody,
} from '#/scene/vehicles/models/emergencyLivery';
import {
    createVehicleBodyGeometry,
    VEHICLE_GROUND_Y,
} from '#/scene/vehicles/models/vehicleBodyGeometry';
import { VEHICLE_BODY_STYLES } from '#/scene/vehicles/models/vehicleBodyStyles';
import type { SiteArea } from '#/scenery/siteArea';
import { sceneColors } from '#/shared/theme/colors';
import {
    VEHICLE_TYPES,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';

/*
 * Things in the yards of detached houses: pools, playgrounds, sheds, vegetable
 * beds, garden furniture, and the belongings in front of a house.
 */

type Parts = readonly BufferGeometry[];
type Place = readonly [x: number, z: number];

const {
    sceneryCanvasRed: RED,
    sceneryConcrete: CONCRETE,
    sceneryFrame: FRAME,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
} = sceneColors;

/** Creates a swimming pool in the ground with a light rim and a ladder. */
export function createPool(area: SiteArea): Parts {
    const { depth, width, x, z } = measure(area);
    const rim: number = 0.09;

    return [
        ...[area.front + rim / 2, area.back - rim / 2].map((edge) =>
            block(CONCRETE, [width, 0.05, rim], [x, 0.025, edge]),
        ),
        ...[area.left + rim / 2, area.right - rim / 2].map((edge) =>
            block(CONCRETE, [rim, 0.05, depth - rim * 2], [edge, 0.025, z]),
        ),
        flat(
            sceneColors.sceneryWater,
            [width - rim * 2, depth - rim * 2],
            [x, z],
            'detail',
        ),
        ...[-0.05, 0.05].map((offset) =>
            box(
                METAL,
                [0.012, 0.13, 0.012],
                [area.right - rim, 0.09, z + offset],
            ),
        ),
        box(METAL, [0.012, 0.012, 0.11], [area.right - rim, 0.15, z]),
    ];
}

/** Creates a swing and a slide on a square of sand. */
export function createPlayground(area: SiteArea): Parts {
    const { depth, width, x, z } = measure(area);
    const swingZ: number = z + depth / 4;
    const slideZ: number = z - depth / 4;
    const half: number = width * 0.38;

    return [
        flat(sceneColors.scenerySand, [width, depth], [x, z], 'detail'),
        // Two frames carry the bar of the swing.
        ...[-1, 1].flatMap((side) =>
            [-1, 1].map((leg) =>
                createBeam(
                    RED,
                    [x + side * half, 0, swingZ + leg * 0.14],
                    [x + side * half, 0.42, swingZ],
                    [0.022, 0.022],
                ),
            ),
        ),
        box(RED, [half * 2 + 0.06, 0.028, 0.028], [x, 0.42, swingZ]),
        ...[-half / 2, half / 2].flatMap((seat) => [
            ...[-0.045, 0.045].map((chain) =>
                box(
                    METAL,
                    [0.008, 0.28, 0.008],
                    [x + seat + chain, 0.27, swingZ],
                ),
            ),
            block(FRAME, [0.12, 0.018, 0.06], [x + seat, 0.13, swingZ]),
        ]),
        // The slide falls from a small platform with a ladder.
        block(WOOD, [0.16, 0.022, 0.16], [x - half + 0.08, 0.24, slideZ]),
        ...[-0.06, 0.06].flatMap((leg) => [
            box(
                WOOD_DARK,
                [0.02, 0.24, 0.02],
                [x - half + 0.02, 0.12, slideZ + leg],
            ),
            box(
                WOOD_DARK,
                [0.02, 0.24, 0.02],
                [x - half + 0.14, 0.12, slideZ + leg],
            ),
        ]),
        createBeam(
            sceneColors.sceneryCropGold,
            [x - half + 0.15, 0.25, slideZ],
            [x - half + 0.52, 0.03, slideZ],
            [0.11, 0.018],
        ),
    ];
}

/** Creates a garden shed with a gable roof and a door towards the house. */
export function createShed(area: SiteArea, wall: string, roof: string): Parts {
    const { depth, width, x, z } = measure(area);

    return [
        block(wall, [width, 0.36, depth], [x, 0.18, z]),
        ...[-1, 1].map((side) =>
            box(roof, [width / 2 + 0.07, 0.03, depth + 0.1], [0, 0, 0])
                .rotateZ(-side * 0.5)
                .translate(x + side * (width / 4), 0.43, z),
        ),
        box(wall, [width * 0.5, 0.09, depth - 0.01], [x, 0.39, z]),
        box(TRIM, [0.22, 0.28, 0.02], [x, 0.14, area.front - 0.005]),
        box(WOOD_DARK, [0.18, 0.25, 0.03], [x, 0.125, area.front - 0.008]),
        box(METAL, [0.015, 0.015, 0.03], [x + 0.05, 0.14, area.front - 0.025]),
    ];
}

/** Creates raised vegetable beds. */
export function createGarden(area: SiteArea): Parts {
    const { depth, width, x, z } = measure(area);
    const beds: readonly number[] = [-width / 4, width / 4];
    const plants: number = getModelDetail() === 0 ? 5 : 2;

    return beds.flatMap((offset) => [
        block(WOOD, [width * 0.38, 0.08, depth], [x + offset, 0.04, z]),
        flat(
            sceneColors.scenerySoil,
            [width * 0.38 - 0.05, depth - 0.05],
            [x + offset, z],
            'detail',
        ).translate(0, 0.05, 0),
        ...Array.from({ length: plants }, (_, index) =>
            blob(
                index % 2 === 0
                    ? sceneColors.leafShrub
                    : sceneColors.leafShrubLight,
                [0.09, 0.08, 0.09],
                [
                    x + offset,
                    0.11,
                    area.front + ((index + 0.5) * depth) / plants,
                ],
            ),
        ),
    ]);
}

/** Creates two loungers with a small table between them. */
export function createLoungers([x, z]: Place, canvas: string): Parts {
    return [
        ...[-0.2, 0.2].flatMap((offset) => [
            block(TRIM, [0.14, 0.035, 0.34], [x + offset, 0.075, z]),
            box(canvas, [0.12, 0.02, 0.2], [x + offset, 0.103, z - 0.04]),
            box(canvas, [0.12, 0.02, 0.15], [0, 0, 0])
                .rotateX(-0.7)
                .translate(x + offset, 0.14, z + 0.13),
        ]),
        cylinder(TRIM, 0.05, 0.09, [x, 0.045, z + 0.06], 10, 'y'),
    ];
}

/** Creates a covered grill on wheels. */
export function createGrill([x, z]: Place): Parts {
    return [
        block(FRAME, [0.18, 0.08, 0.11], [x, 0.19, z]),
        box(METAL, [0.14, 0.12, 0.08], [x, 0.09, z]),
        box(METAL, [0.07, 0.012, 0.1], [x + 0.12, 0.17, z]),
    ];
}

/** Creates a garden bench whose back faces the positive z side. */
export function createBench([x, z]: Place, turn: number = 0): Parts {
    return [
        block(WOOD, [0.34, 0.022, 0.1], [0, 0.11, 0]),
        block(WOOD, [0.34, 0.08, 0.018], [0, 0.18, 0.05]),
        ...[-0.14, 0.14].map((side) =>
            box(FRAME, [0.022, 0.11, 0.09], [side, 0.055, 0]),
        ),
    ].map((part) => part.rotateY(turn).translate(x, 0, z));
}

/** Creates a fire pit with low seats around it. */
export function createFirePit([x, z]: Place): Parts {
    return [
        cylinder(sceneColors.sceneryStone, 0.11, 0.07, [x, 0.035, z], 12, 'y'),
        cylinder(FRAME, 0.07, 0.08, [x, 0.04, z], 10, 'y'),
        ...[0, 1, 2, 3].map((index) => {
            const angle: number = (index + 0.5) * (Math.PI / 2);

            return block(
                WOOD_DARK,
                [0.09, 0.08, 0.09],
                [x + Math.cos(angle) * 0.24, 0.04, z + Math.sin(angle) * 0.24],
            );
        }),
    ];
}

/** Creates a clothes line between two posts along z. */
export function createClothesline([x, z]: Place, length: number): Parts {
    const cloths: readonly string[] = [TRIM, sceneColors.sceneryCanvasTan, RED];

    return [
        ...[-length / 2, length / 2].flatMap((end) => [
            box(METAL, [0.022, 0.42, 0.022], [x, 0.21, z + end]),
            box(METAL, [0.14, 0.018, 0.018], [x, 0.42, z + end]),
        ]),
        box(FRAME, [0.008, 0.008, length], [x, 0.41, z]),
        ...cloths.map((color, index) =>
            box(
                color,
                [0.012, 0.13, 0.15],
                [x, 0.34, z + (index - 1) * (length / 3.6)],
            ),
        ),
    ];
}

/** Creates two wheeled bins side by side along z. */
export function createBins([x, z]: Place): Parts {
    const colors: readonly string[] = [sceneColors.sceneryMarketGreen, FRAME];

    return colors.flatMap((color, index) => {
        const binZ: number = z + index * 0.16;

        return [
            block(color, [0.13, 0.2, 0.13], [x, 0.12, binZ]),
            block(color, [0.15, 0.025, 0.15], [x, 0.23, binZ]),
            box(METAL, [0.14, 0.03, 0.03], [x, 0.02, binZ + 0.05]),
        ];
    });
}

/** Creates a bicycle that stands along x. */
export function createBike([x, z]: Place, color: string): Parts {
    // The thin tubes do not show from far away.
    if (getModelDetail() > 0) return [];
    const wheel = (offset: number): BufferGeometry =>
        paint(
            new TorusGeometry(0.06, 0.009, 4, 12).translate(
                x + offset,
                0.07,
                z,
            ),
            FRAME,
        );
    const tube = (from: Vector, to: Vector): BufferGeometry =>
        createBeam(color, from, to, [0.012, 0.012]);

    return [
        wheel(-0.09),
        wheel(0.09),
        tube([x - 0.09, 0.07, z], [x - 0.01, 0.07, z]),
        tube([x - 0.01, 0.07, z], [x - 0.045, 0.16, z]),
        tube([x - 0.045, 0.16, z], [x + 0.06, 0.155, z]),
        tube([x - 0.01, 0.07, z], [x + 0.06, 0.155, z]),
        tube([x + 0.09, 0.07, z], [x + 0.055, 0.19, z]),
        box(FRAME, [0.05, 0.014, 0.025], [x - 0.048, 0.175, z]),
        box(FRAME, [0.014, 0.014, 0.08], [x + 0.052, 0.195, z]),
    ];
}

/** Creates a basketball hoop on a post; the board faces the positive x side. */
export function createHoop([x, z]: Place, facing: 1 | -1): Parts {
    const rim: BufferGeometry = paint(
        new TorusGeometry(0.05, 0.008, 4, 10)
            .rotateX(Math.PI / 2)
            .translate(x + facing * 0.085, 0.5, z),
        sceneColors.sceneryCanvasRed,
    );

    return [
        cylinder(METAL, 0.014, 0.58, [x, 0.29, z], 8, 'y'),
        block(FRAME, [0.1, 0.04, 0.14], [x, 0.02, z]),
        block(TRIM, [0.018, 0.16, 0.24], [x + facing * 0.025, 0.56, z]),
        box(RED, [0.022, 0.05, 0.07], [x + facing * 0.028, 0.53, z]),
        ...(getModelDetail() === 0 ? [rim] : []),
    ];
}

/**
 * Creates an American flag on a short pole that leans from a wall or a post
 * towards negative z.
 */
export function createFlag([x, y, z]: Vector): Parts {
    const stripes: number = 7;
    const height: number = 0.15;
    const width: number = 0.22;
    const top: number = y + 0.13;
    const flagZ: number = z - 0.1;

    return [
        createBeam(
            WOOD_DARK,
            [x, y, z],
            [x, top + 0.02, flagZ],
            [0.012, 0.012],
        ),
        ...Array.from({ length: stripes }, (_, index) =>
            box(
                index % 2 === 0 ? sceneColors.sceneryCanvasRed : TRIM,
                [width, height / stripes, 0.008],
                [
                    x + width / 2,
                    top - ((index + 0.5) * height) / stripes,
                    flagZ,
                ],
            ),
        ),
        box(
            sceneColors.sceneryFlagBlue,
            [width * 0.45, height * 0.56, 0.012],
            [x + width * 0.225, top - height * 0.28, flagZ],
        ),
    ];
}

/**
 * Creates a parked car of the models that drive on the roads, with its nose
 * towards positive z.
 */
export function createParkedCar(
    typeId: VehicleTypeId,
    styleIndex: number,
    color: string,
    [x, z]: Place,
): BufferGeometry {
    const body: BufferGeometry = paintBody(
        createVehicleBodyGeometry(
            VEHICLE_BODY_STYLES[typeId][styleIndex],
            VEHICLE_TYPES[typeId],
            BODY_LEVELS[getModelDetail()],
        ),
        () => color,
    );

    return (
        body
            .deleteAttribute('finish')
            .translate(0, -VEHICLE_GROUND_Y, 0)
            .rotateY(-Math.PI / 2)
            // The tyres stand on the concrete of the drive.
            .translate(x, 0.02, z)
    );
}
