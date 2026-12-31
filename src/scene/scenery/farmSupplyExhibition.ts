import type { BufferGeometry } from 'three';
import { block, box, getModelDetail, hull } from '#/scene/models/modelParts';
import {
    getAgriculturalModel,
    type AgriculturalEquipment,
} from '#/scene/scenery/agriculturalEquipment';
import {
    FARM_DISPLAY_AREA,
    FARM_DISPLAY_TURN_RADIANS,
    FARM_DISPLAY_X,
    FARM_DISPLAY_Z,
    FARM_YARD_BACK,
} from '#/scenery/farmSupplyLayout';
import { sceneColors } from '#/shared/theme/colors';

type Parts = readonly BufferGeometry[];

const {
    roadSignRed: RED,
    sceneryConcrete: CURB,
    sceneryTrim: TRIM,
    sceneryWoodDark: WOOD,
    serviceMetal: METAL,
    serviceVehiclePaint: YELLOW,
} = sceneColors;

const EQUIPMENT: readonly AgriculturalEquipment[] = [
    'tractor',
    'seeder',
    'trailer',
    'cultivator',
];
const GROUND: number = 0.01;
/** The way from the front parking to the yard stays open left of it. */
const FRONT_CURB_LEFT: number = 3.3;
const PENNANT_COLORS: readonly string[] = [RED, TRIM, YELLOW];
const POLE_HEIGHT: number = 0.72;

/** Creates the machines on sale with their price tags and pennants. */
export function createFarmExhibition(): Parts {
    const { back, front, left, right } = FARM_DISPLAY_AREA;

    return [
        // A curb along the outer edge of the yard and before the front lawn.
        block(
            CURB,
            [0.05, 0.085, FARM_YARD_BACK - front],
            [right, 0.043, (FARM_YARD_BACK + front) / 2],
        ),
        block(
            CURB,
            [right - FRONT_CURB_LEFT, 0.085, 0.05],
            [(right + FRONT_CURB_LEFT) / 2, 0.043, front],
        ),
        ...EQUIPMENT.flatMap((kind, index) => [
            getAgriculturalModel(kind)
                .levels[getModelDetail()].clone()
                .rotateY(FARM_DISPLAY_TURN_RADIANS)
                .translate(FARM_DISPLAY_X, GROUND, FARM_DISPLAY_Z[index]),
        ]),
        ...FARM_DISPLAY_Z.flatMap((slot) => createPriceTag(left + 0.13, slot)),
        ...createPennants(right - 0.08, front + 0.1, back - 0.1),
    ];
}

/** A small board on a post before a machine, facing the parking. */
function createPriceTag(x: number, slot: number): Parts {
    const z: number = slot - 0.4;

    return [
        box(WOOD, [0.022, 0.17, 0.022], [x, GROUND + 0.085, z]),
        box(TRIM, [0.025, 0.09, 0.14], [x, GROUND + 0.2, z]),
        box(RED, [0.03, 0.022, 0.1], [x, GROUND + 0.215, z]),
    ];
}

/** A line of small flags on poles behind the machines. */
function createPennants(x: number, front: number, back: number): Parts {
    const poles: readonly number[] = [front, (front + back) / 2, back];
    const flags: number = 24;

    return [
        ...poles.flatMap((z) => [
            box(METAL, [0.025, POLE_HEIGHT, 0.025], [x, POLE_HEIGHT / 2, z]),
            box(YELLOW, [0.045, 0.035, 0.045], [x, POLE_HEIGHT + 0.015, z]),
        ]),
        box(
            WOOD,
            [0.008, 0.008, back - front],
            [x, POLE_HEIGHT - 0.02, (front + back) / 2],
        ),
        ...(getModelDetail() === 2 ? [] : Array.from({ length: flags })).map(
            (_, index) =>
                hull(
                    PENNANT_COLORS[index % PENNANT_COLORS.length],
                    {
                        maxX: 0.005,
                        minX: -0.005,
                        width: 0.012,
                        y: -0.09,
                    },
                    { maxX: 0.005, minX: -0.005, width: 0.09, y: 0 },
                    0,
                ).translate(
                    x,
                    POLE_HEIGHT - 0.022,
                    front + ((index + 0.5) * (back - front)) / flags,
                ),
        ),
    ];
}
