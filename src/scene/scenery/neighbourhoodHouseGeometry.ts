import type { BufferGeometry } from 'three';
import {
    assembleModel,
    block,
    box,
    cylinder,
    getModelDetail,
    mergeModelParts,
    type Vector,
} from '#/scene/models/modelParts';
import { createWindow } from '#/scene/scenery/buildingWindows';
import {
    createHouseFence,
    createHousePaving,
    createMailbox,
    createPatioFurniture,
    type FenceKind,
} from '#/scene/scenery/detachedHouseYard';
import {
    createCrossGable,
    createFrontDoor,
    createGarage,
    createPorch,
    createSidedWalls,
    PORCH_FLOOR,
    type HouseStyle,
} from '#/scene/scenery/houseParts';
import {
    createBench,
    createBike,
    createBins,
    createClothesline,
    createFirePit,
    createFlag,
    createGarden,
    createGrill,
    createHoop,
    createLoungers,
    createParkedCar,
    createPlayground,
    createPool,
    createShed,
} from '#/scene/scenery/houseYardExtras';
import { createVent, measure } from '#/scene/scenery/localBusinessParts';
import {
    createBeam,
    createGableWall,
    createHippedRoof,
    createPitchedRoof,
    type PitchedRoof,
} from '#/scene/scenery/pitchedRoofs';
import {
    createWallLamp,
    placeOnWall,
    type Facing,
} from '#/scene/scenery/shoppingCenterFacade';
import { createSitePlanting } from '#/scene/scenery/sitePlantingGeometry';
import {
    getDetachedHouseSite,
    type DetachedHouseSite,
} from '#/scenery/detachedHouseLayout';
import type { SiteArea } from '#/scenery/siteArea';
import { sceneColors, vehiclePaintColors } from '#/shared/theme/colors';

/*
 * The houses of the newer street. Each has a shape of its own: its number of
 * storeys, roof, garage, and yard differ, so that a street of them reads as a
 * neighbourhood also from far away. All four sides of every house have windows.
 */

type Parts = readonly BufferGeometry[];

const {
    sceneryBrickLight,
    sceneryConcrete: CONCRETE,
    sceneryFrame: FRAME,
    sceneryGlass: GLASS,
    sceneryHouseBrickRed: BRICK,
    sceneryHouseCream: CREAM,
    sceneryHouseDustyBlue: DUSTY_BLUE,
    sceneryHouseMustard: MUSTARD,
    sceneryHouseSage: SAGE,
    sceneryHouseTaupe: TAUPE,
    sceneryHouseTerracotta: TERRACOTTA,
    sceneryHouseWarmWhite: WARM_WHITE,
    sceneryRoofBrown: ROOF_BROWN,
    sceneryRoofGraphite: ROOF_GRAPHITE,
    sceneryRoofGrey: ROOF_GREY,
    sceneryRoofTerracotta: ROOF_TERRACOTTA,
    sceneryStone: STONE,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
} = sceneColors;

/** Contains what a house builder needs besides its lot. */
interface Home {
    readonly create: (site: DetachedHouseSite) => Parts;
    readonly fence: FenceKind;
    /** Colour of the mailbox post. */
    readonly mailbox: string;
}

const HOMES: readonly Home[] = [
    { create: createFoursquare, fence: 'boards', mailbox: ROOF_BROWN },
    { create: createTudor, fence: 'boards', mailbox: FRAME },
    { create: createRanch, fence: 'none', mailbox: TERRACOTTA },
    { create: createVictorian, fence: 'pickets', mailbox: DUSTY_BLUE },
    { create: createBrickHouse, fence: 'pickets', mailbox: FRAME },
    { create: createContemporary, fence: 'boards', mailbox: ROOF_GRAPHITE },
    { create: createManufactured, fence: 'none', mailbox: SAGE },
    { create: createTraditional, fence: 'boards', mailbox: ROOF_GRAPHITE },
];

/** Index of the first of these houses among the variants. */
const FIRST_VARIANT: number = 4;

/** Creates one of the houses of the newer street with its lot. */
export function createNeighbourhoodHouse(variant: number): BufferGeometry {
    const { create, fence, mailbox } = HOMES[variant - FIRST_VARIANT];
    const site: DetachedHouseSite = getDetachedHouseSite(variant);

    return mergeModelParts([
        ...createHousePaving(site),
        assembleModel([
            ...create(site),
            ...createHouseFence(fence),
            ...createMailbox(site, mailbox),
            ...createSitePlanting(site.planting),
        ]),
    ]);
}

/** Moves parts made at the origin, facing negative z, onto a wall of an area. */
function onWall(
    area: SiteArea,
    side: Facing,
    along: number,
    parts: Parts,
): Parts {
    const position: readonly [number, number] =
        side === 'front' || side === 'back'
            ? [along, side === 'front' ? area.front : area.back]
            : [side === 'left' ? area.left : area.right, along];

    return placeOnWall(parts, side, position);
}

interface WindowLook {
    readonly frame?: string;
    readonly shutter?: string;
}

/** Creates equal windows on one wall, with a sill and optional shutters. */
function windows(
    area: SiteArea,
    side: Facing,
    y: number,
    positions: readonly number[],
    [width, height]: readonly [width: number, height: number],
    { frame = TRIM, shutter }: WindowLook = {},
): Parts {
    return positions.flatMap((along) =>
        onWall(area, side, along, [
            ...createWindow([0, y, 0], 'street', [width, height], frame),
            block(
                frame,
                [width + 0.09, 0.028, 0.07],
                [0, y - height / 2 - 0.03, -0.01],
            ),
            ...(shutter === undefined
                ? []
                : [-1, 1].map((edge) =>
                      box(
                          shutter,
                          [0.075, height + 0.05, 0.03],
                          [edge * (width / 2 + 0.068), y, 0],
                      ),
                  )),
        ]),
    );
}

function chimney(
    color: string,
    [x, z]: readonly [x: number, z: number],
    top: number,
): Parts {
    return [
        block(color, [0.2, top, 0.22], [x, top / 2, z]),
        block(CONCRETE, [0.25, 0.04, 0.27], [x, top, z]),
        block(FRAME, [0.08, 0.09, 0.08], [x, top + 0.06, z]),
    ];
}

/** A square of two storeys under a hipped roof with a deep front porch. */
function createFoursquare(site: DetachedHouseSite): Parts {
    const { building, garage, porch, patio, yard } = site;
    const { depth, width, x, z } = measure(building);
    const eaves: number = 1.12;
    const look: WindowLook = { shutter: ROOF_BROWN };
    const style: HouseStyle = {
        base: STONE,
        canvas: MUSTARD,
        door: ROOF_BROWN,
        fence: 'boards',
        roof: ROOF_BROWN,
        shutter: ROOF_BROWN,
        wall: MUSTARD,
    };
    const columns: readonly number[] = [
        porch.left + 0.07,
        x - 0.34,
        x + 0.34,
        porch.right - 0.07,
    ];

    return [
        ...createSidedWalls(building, eaves, style),
        // A light band divides the two storeys.
        block(TRIM, [width + 0.04, 0.045, depth + 0.04], [x, 0.61, z]),
        ...createHippedRoof({
            center: [x, z],
            color: ROOF_BROWN,
            eaves,
            rise: 0.48,
            size: [width + 0.28, depth + 0.28],
        }),
        // The dormer looks over the street.
        block(
            MUSTARD,
            [0.46, 0.24, 0.3],
            [x, eaves + 0.28, building.front + 0.3],
        ),
        ...createHippedRoof({
            center: [x, building.front + 0.32],
            color: ROOF_BROWN,
            eaves: eaves + 0.42,
            rise: 0.14,
            size: [0.6, 0.46],
        }),
        ...createWindow(
            [x, eaves + 0.3, building.front + 0.15],
            'street',
            [0.26, 0.13],
        ),
        ...windows(
            building,
            'front',
            0.86,
            [x - 0.52, x + 0.52],
            [0.3, 0.3],
            look,
        ),
        ...windows(building, 'front', 0.33, [x + 0.5], [0.42, 0.3], look),
        ...onWall(building, 'front', x - 0.22, createFrontDoor(0, style)),
        ...windows(
            building,
            'back',
            0.86,
            [x - 0.5, x + 0.5],
            [0.28, 0.3],
            look,
        ),
        ...windows(building, 'back', 0.33, [x - 0.5], [0.28, 0.3], look),
        ...onWall(
            building,
            'back',
            x + 0.3,
            createWindow([0, 0.28, 0], 'street', [0.32, 0.4]),
        ),
        ...(['left', 'right'] as const).flatMap((side) => [
            ...windows(building, side, 0.86, [-0.35, 0.4], [0.24, 0.28]),
            ...windows(building, side, 0.33, [0.05], [0.3, 0.3]),
        ]),
        // Porch floor, heavy columns on brick piers, and a hipped porch roof.
        block(
            CONCRETE,
            [width, PORCH_FLOOR, 0.42],
            [x, PORCH_FLOOR / 2, porch.front + 0.21],
        ),
        ...columns.flatMap((columnX) => [
            block(
                BRICK,
                [0.13, 0.17, 0.13],
                [columnX, 0.15, porch.front + 0.07],
            ),
            block(
                TRIM,
                [0.075, 0.32, 0.075],
                [columnX, 0.39, porch.front + 0.07],
            ),
        ]),
        ...createHippedRoof({
            center: [x, porch.front + 0.22],
            color: ROOF_BROWN,
            eaves: 0.6,
            rise: 0.14,
            size: [width + 0.06, 0.5],
        }),
        ...chimney(BRICK, [x + 0.55, z + 0.3], 1.78),
        ...createFlag([columns[0], 0.34, porch.front + 0.02]),
        ...createBench([x + 0.52, porch.front + 0.3]),
        ...(garage === undefined
            ? []
            : createGarage(garage, style, {
                  gateWidth: 0.66,
                  rise: 0.34,
                  windowSide: 'left',
              })),
        ...(yard?.garden === undefined ? [] : createGarden(yard.garden)),
        ...createPatioFurniture(site, MUSTARD),
        ...createBins([2.32, 0.12]),
        ...createBike(
            [patio.left - 0.25, building.back + 0.12],
            sceneColors.sceneryCanvasGreen,
        ),
    ];
}

/** Brick below, plaster with dark timber above, and steep roofs. */
function createTudor(site: DetachedHouseSite): Parts {
    const { building, garage, patio, wing } = site;
    const { depth, width, x, z } = measure(building);
    const eaves: number = 0.72;
    const roof: PitchedRoof = {
        axis: 'x',
        center: [x, z],
        color: ROOF_GRAPHITE,
        eaves,
        finish: 'shingles',
        length: width + 0.1,
        rise: 0.86,
        span: depth + 0.18,
    };
    const gable: SiteArea = wing ?? building;
    const front = measure(gable);
    const gableRoof: PitchedRoof = {
        axis: 'z',
        center: [front.x, gable.front + 0.6],
        color: ROOF_GRAPHITE,
        eaves,
        finish: 'shingles',
        length: 1.32,
        rise: 0.8,
        span: front.width + 0.16,
    };
    const timberZ: number = gable.front - 0.012;
    const timber = (from: Vector, to: Vector): BufferGeometry =>
        createBeam(WOOD_DARK, from, to, [0.022, 0.045]);
    const left: number = gable.left + 0.04;
    const right: number = gable.right - 0.04;
    const look: WindowLook = { frame: WOOD_DARK };
    const plaster: HouseStyle = {
        base: BRICK,
        canvas: CREAM,
        door: WOOD_DARK,
        fence: 'boards',
        roof: ROOF_GRAPHITE,
        shutter: WOOD_DARK,
        wall: CREAM,
    };

    return [
        // Brick storey under a plaster storey.
        block(BRICK, [width, eaves, depth], [x, eaves / 2, z]),
        block(
            BRICK,
            [front.width, 0.58, front.depth],
            [front.x, 0.29, front.z],
        ),
        block(
            CREAM,
            [front.width - 0.01, eaves - 0.55, front.depth],
            [front.x, (eaves + 0.56) / 2, front.z],
        ),
        ...createPitchedRoof(roof),
        createGableWall(CREAM, roof, width),
        ...createPitchedRoof(gableRoof),
        createGableWall(CREAM, gableRoof, gableRoof.length - 0.12),
        // Half-timbering of the gable that faces the street.
        timber([left, 0.6, timberZ], [right, 0.6, timberZ]),
        timber([left, 0.94, timberZ], [right, 0.94, timberZ]),
        ...[left, front.x - 0.24, front.x + 0.24, right].map((postX) =>
            box(WOOD_DARK, [0.045, 0.35, 0.022], [postX, 0.77, timberZ]),
        ),
        box(WOOD_DARK, [0.045, 0.46, 0.022], [front.x, 1.17, timberZ]),
        timber([left, 0.61, timberZ], [front.x - 0.24, 0.93, timberZ]),
        timber([right, 0.61, timberZ], [front.x + 0.24, 0.93, timberZ]),
        timber([front.x - 0.36, 0.95, timberZ], [front.x, 1.24, timberZ]),
        timber([front.x + 0.36, 0.95, timberZ], [front.x, 1.24, timberZ]),
        ...windows(gable, 'front', 0.33, [front.x], [0.46, 0.3], look),
        ...windows(gable, 'front', 0.77, [front.x], [0.34, 0.22], look),
        // A small gable and an arched door mark the entrance.
        ...createCrossGable(
            { ...plaster, wall: BRICK },
            {
                center: [-0.2, building.front],
                eaves: 0.52,
                length: 0.4,
                rise: 0.32,
                span: 0.56,
            },
        ),
        cylinder(STONE, 0.14, 0.03, [-0.2, 0.42, building.front - 0.01], 16),
        box(STONE, [0.28, 0.42, 0.03], [-0.2, 0.21, building.front - 0.01]),
        cylinder(WOOD_DARK, 0.1, 0.05, [-0.2, 0.4, building.front - 0.015], 16),
        box(WOOD_DARK, [0.2, 0.4, 0.05], [-0.2, 0.2, building.front - 0.015]),
        box(
            sceneColors.sceneryCropGold,
            [0.018, 0.018, 0.07],
            [-0.135, 0.24, building.front - 0.02],
        ),
        block(
            CONCRETE,
            [0.6, 0.05, 0.25],
            [-0.2, 0.025, building.front - 0.12],
        ),
        ...onWall(building, 'front', 0, createWallLamp(-0.4, 0.38)),
        ...windows(building, 'front', 0.35, [-0.75], [0.26, 0.28], look),
        // The back has a timbered gable of its own above the door.
        ...createCrossGable(
            { ...plaster, wall: CREAM },
            {
                center: [0.25, building.back - 0.24],
                eaves,
                length: 0.62,
                rise: 0.46,
                span: 0.86,
            },
        ),
        ...[-0.14, 0.14].map((offset) =>
            box(
                WOOD_DARK,
                [0.04, 0.26, 0.022],
                [0.25 + offset, eaves + 0.12, building.back + 0.02],
            ),
        ),
        box(
            WOOD_DARK,
            [0.62, 0.045, 0.022],
            [0.25, eaves, building.back + 0.02],
        ),
        ...onWall(
            building,
            'back',
            0.25,
            createWindow([0, 0.28, 0], 'street', [0.34, 0.4], WOOD_DARK),
        ),
        ...windows(building, 'back', 0.36, [-0.6, 0.95], [0.28, 0.3], look),
        ...windows(building, 'left', 0.36, [-0.4, 0.3], [0.24, 0.3], look),
        ...windows(building, 'right', 0.36, [0.15, -0.35], [0.24, 0.3], look),
        ...windows(building, 'right', 0.96, [z], [0.22, 0.24], look),
        ...windows(building, 'left', 0.96, [z], [0.22, 0.24], look),
        // A tall chimney stands on the outer side.
        ...chimney(BRICK, [building.right - 0.16, z - 0.12], 1.86),
        ...(garage === undefined
            ? []
            : createGarage(garage, plaster, {
                  gateWidth: 0.96,
                  rise: 0.52,
                  windowSide: 'left',
              })),
        ...createPatioFurniture(site, sceneColors.sceneryCanvasGreen),
        ...createBench([patio.left - 0.55, 1.9]),
        ...createBins([garage?.left ?? 0, 0.75]),
    ];
}

/** A long house of one storey under a flat gable, with a pool behind it. */
function createRanch(site: DetachedHouseSite): Parts {
    const { building, garage, patio, yard, driveway } = site;
    const { depth, width, x, z } = measure(building);
    const eaves: number = 0.5;
    const roof: PitchedRoof = {
        axis: 'x',
        center: [x, z],
        color: ROOF_GREY,
        eaves,
        finish: 'shingles',
        length: width + 0.22,
        rise: 0.24,
        span: depth + 0.4,
    };
    const look: WindowLook = { frame: WOOD_DARK };
    const drive = measure(driveway);

    return [
        block(TAUPE, [width, eaves, depth], [x, eaves / 2, z]),
        block(STONE, [width + 0.02, 0.12, depth + 0.02], [x, 0.06, z]),
        ...createPitchedRoof(roof),
        createGableWall(TAUPE, roof, width),
        // A panel of wood frames the entrance.
        box(
            WOOD,
            [0.62, eaves - 0.02, 0.02],
            [0.2, eaves / 2, building.front - 0.008],
        ),
        box(TERRACOTTA, [0.22, 0.4, 0.04], [0.16, 0.2, building.front - 0.015]),
        box(GLASS, [0.07, 0.4, 0.04], [0.36, 0.2, building.front - 0.015]),
        box(METAL, [0.014, 0.09, 0.07], [0.23, 0.22, building.front - 0.02]),
        ...onWall(building, 'front', 0, createWallLamp(-0.06, 0.34)),
        block(ROOF_GREY, [0.8, 0.035, 0.36], [0.2, 0.5, building.front - 0.14]),
        // Wide windows and a strip of high ones.
        ...windows(building, 'front', 0.29, [1.15], [0.86, 0.26], look),
        ...windows(building, 'front', 0.37, [1.9], [0.3, 0.12], look),
        ...windows(building, 'front', 0.37, [-0.52], [0.34, 0.12], look),
        ...windows(building, 'back', 0.28, [-0.4, 0.15], [0.5, 0.36], look),
        ...windows(building, 'back', 0.32, [0.95, 1.65], [0.38, 0.22], look),
        ...windows(building, 'right', 0.32, [z], [0.5, 0.2], look),
        ...chimney(STONE, [1.5, z + 0.12], 0.98),
        ...(garage === undefined
            ? []
            : createGarage(
                  garage,
                  {
                      base: STONE,
                      canvas: TAUPE,
                      door: TERRACOTTA,
                      fence: 'none',
                      roof: ROOF_GREY,
                      shutter: WOOD_DARK,
                      wall: TAUPE,
                  },
                  { eaves, gateWidth: 1.06, rise: 0.26, windowSide: 'left' },
              )),
        ...(yard?.pool === undefined ? [] : createPool(yard.pool)),
        ...createLoungers(
            [patio.left + 0.42, (patio.front + patio.back) / 2],
            sceneColors.sceneryCanvasTan,
        ),
        ...createGrill([patio.right - 0.16, patio.front + 0.14]),
        createParkedCar('sedan', 0, vehiclePaintColors[2], [
            drive.x - 0.22,
            driveway.back - 0.55,
        ]),
        ...createBins([building.right + 0.12, 0.2]),
    ];
}

/** A tall house with a round bay under a cone, and a veranda. */
function createVictorian(site: DetachedHouseSite): Parts {
    const { building, porch, wing, yard } = site;
    const { depth, width, x, z } = measure(building);
    const eaves: number = 1.16;
    const roof: PitchedRoof = {
        axis: 'x',
        center: [x, z],
        color: ROOF_TERRACOTTA,
        eaves,
        finish: 'shingles',
        length: width + 0.16,
        rise: 0.72,
        span: depth + 0.2,
    };
    const frontGable: PitchedRoof = {
        axis: 'z',
        center: [0.25, building.front + 0.4],
        color: ROOF_TERRACOTTA,
        eaves,
        finish: 'shingles',
        length: 0.94,
        rise: 0.7,
        span: 0.96,
    };
    const style: HouseStyle = {
        base: sceneryBrickLight,
        canvas: CREAM,
        door: ROOF_TERRACOTTA,
        fence: 'pickets',
        roof: ROOF_TERRACOTTA,
        shutter: TRIM,
        wall: DUSTY_BLUE,
    };
    const bayX: number = building.left + 0.3;
    const bayZ: number = building.front - 0.05;
    const radius: number = 0.33;
    const bayTop: number = 1.4;
    /** Turns a flat side of the octagon towards the street. */
    const octagon = (part: BufferGeometry): BufferGeometry =>
        part.rotateY(Math.PI / 8).translate(bayX, 0, bayZ);
    const side: number = radius * Math.cos(Math.PI / 8);
    const veranda: SiteArea = wing ?? porch;

    return [
        ...createSidedWalls(building, eaves, style),
        ...createPitchedRoof(roof),
        createGableWall(DUSTY_BLUE, roof, width),
        ...createPitchedRoof(frontGable),
        createGableWall(DUSTY_BLUE, frontGable, frontGable.length - 0.1),
        // Round window and boards in the front gable.
        cylinder(
            TRIM,
            0.11,
            0.03,
            [0.25, eaves + 0.28, building.front - 0.065],
            12,
        ),
        cylinder(
            GLASS,
            0.075,
            0.045,
            [0.25, eaves + 0.28, building.front - 0.065],
            12,
        ),
        box(
            TRIM,
            [0.78, 0.035, 0.03],
            [0.25, eaves + 0.06, building.front - 0.06],
        ),
        octagon(
            cylinder(DUSTY_BLUE, radius, bayTop, [0, bayTop / 2, 0], 8, 'y'),
        ),
        ...[0.13, 0.64, bayTop].map((y) =>
            octagon(cylinder(TRIM, radius + 0.022, 0.045, [0, y, 0], 8, 'y')),
        ),
        octagon(
            cylinder(
                ROOF_TERRACOTTA,
                radius + 0.09,
                0.56,
                [0, bayTop + 0.29, 0],
                8,
                'y',
                0.015,
            ),
        ),
        cylinder(METAL, 0.012, 0.16, [bayX, bayTop + 0.62, bayZ], 6, 'y'),
        ...[0.38, 0.96].flatMap((y) =>
            [-Math.PI / 4, 0, Math.PI / 4].flatMap((turn) =>
                createWindow([0, y, 0], 'street', [0.14, 0.3]).map((part) =>
                    part
                        .translate(0, 0, -side - 0.004)
                        .rotateY(turn)
                        .translate(bayX, 0, bayZ),
                ),
            ),
        ),
        ...windows(building, 'front', 0.92, [0.06, 0.45], [0.2, 0.32]),
        ...windows(building, 'front', 0.34, [0.52], [0.24, 0.32]),
        ...onWall(building, 'front', 0.14, createFrontDoor(0, style)),
        ...windows(building, 'back', 0.94, [-0.55, 0.25], [0.24, 0.32], {
            shutter: TRIM,
        }),
        ...windows(building, 'back', 0.34, [-0.55], [0.24, 0.3], {
            shutter: TRIM,
        }),
        ...onWall(
            building,
            'back',
            0.22,
            createWindow([0, 0.3, 0], 'street', [0.34, 0.42]),
        ),
        ...(['left', 'right'] as const).flatMap((wall) => [
            ...windows(building, wall, 0.92, [0.05, 0.55], [0.2, 0.32]),
            ...windows(building, wall, 0.34, [0.45], [0.24, 0.32]),
        ]),
        ...windows(building, 'left', 1.44, [z], [0.18, 0.2]),
        ...windows(building, 'right', 1.44, [z], [0.18, 0.2]),
        // The veranda runs along the front and around the corner.
        ...createPorch(porch, style, 0.14, [0.62, 0.52], 5),
        block(
            CONCRETE,
            [
                veranda.right - veranda.left,
                PORCH_FLOOR,
                veranda.back - veranda.front,
            ],
            [
                (veranda.left + veranda.right) / 2,
                PORCH_FLOOR / 2,
                (veranda.front + veranda.back) / 2,
            ],
        ),
        box(
            ROOF_TERRACOTTA,
            [
                veranda.right - veranda.left + 0.08,
                0.032,
                veranda.back - veranda.front + 0.1,
            ],
            [0, 0, 0],
        )
            .rotateZ(-0.2)
            .translate(
                (veranda.left + veranda.right) / 2,
                0.57,
                (veranda.front + veranda.back) / 2,
            ),
        ...[veranda.front + 0.3, veranda.back - 0.06].flatMap((postZ) => [
            block(
                TRIM,
                [0.045, 0.45, 0.045],
                [veranda.right - 0.05, 0.29, postZ],
            ),
            box(
                TRIM,
                [0.02, 0.07, 0.09],
                [veranda.right - 0.05, 0.48, postZ - 0.06],
            ),
        ]),
        box(
            TRIM,
            [0.022, 0.022, veranda.back - veranda.front],
            [veranda.right - 0.05, 0.22, (veranda.front + veranda.back) / 2],
        ),
        ...chimney(BRICK, [0.5, z + 0.25], 2.02),
        ...createBench([0.62, porch.front + 0.22]),
        ...(yard?.shed === undefined
            ? []
            : createShed(yard.shed, CREAM, ROOF_TERRACOTTA)),
        ...createPatioFurniture(site, sceneColors.sceneryCanvasRed),
        ...createFlag([porch.right - 0.06, 0.4, porch.front + 0.03]),
    ];
}

/** A small house of red brick with its gable to the street. */
function createBrickHouse(site: DetachedHouseSite): Parts {
    const { building, porch, yard, driveway, patio } = site;
    const { depth, width, x, z } = measure(building);
    const eaves: number = 0.64;
    const roof: PitchedRoof = {
        axis: 'z',
        center: [x, z],
        color: ROOF_BROWN,
        eaves,
        finish: 'shingles',
        length: depth + 0.16,
        rise: 0.52,
        span: width + 0.18,
    };
    const look: WindowLook = { shutter: WARM_WHITE };

    return [
        block(BRICK, [width, eaves, depth], [x, eaves / 2, z]),
        block(STONE, [width + 0.025, 0.1, depth + 0.025], [x, 0.05, z]),
        ...createPitchedRoof(roof),
        createGableWall(BRICK, roof, depth),
        box(TRIM, [0.2, 0.14, 0.03], [x, eaves + 0.2, building.front - 0.006]),
        box(
            FRAME,
            [0.14, 0.09, 0.04],
            [x, eaves + 0.2, building.front - 0.006],
        ),
        // Stone lintels over the windows of the front.
        box(
            STONE,
            [0.42, 0.04, 0.02],
            [x - 0.35, 0.54, building.front - 0.008],
        ),
        ...windows(building, 'front', 0.35, [x - 0.35], [0.3, 0.3], look),
        box(TRIM, [0.28, 0.46, 0.03], [0.16, 0.23, building.front - 0.006]),
        box(
            sceneColors.sceneryCanvasGreen,
            [0.2, 0.4, 0.045],
            [0.16, 0.2, building.front - 0.008],
        ),
        box(GLASS, [0.09, 0.07, 0.055], [0.16, 0.34, building.front - 0.008]),
        ...onWall(building, 'front', 0, createWallLamp(0.38, 0.36)),
        block(
            CONCRETE,
            [porch.right - porch.left, 0.06, porch.back - porch.front],
            [0.16, 0.03, (porch.front + porch.back) / 2],
        ),
        box(ROOF_BROWN, [0.46, 0.028, 0.3], [0, 0, 0])
            .rotateX(0.35)
            .translate(0.16, 0.52, building.front - 0.13),
        ...windows(building, 'back', 0.36, [x - 0.4], [0.28, 0.28]),
        ...onWall(
            building,
            'back',
            x + 0.3,
            createWindow([0, 0.26, 0], 'street', [0.24, 0.38]),
        ),
        ...windows(building, 'left', 0.36, [-0.3, 0.35], [0.24, 0.28], look),
        ...windows(building, 'right', 0.36, [0.1], [0.34, 0.28], look),
        ...chimney(BRICK, [building.left + 0.16, z + 0.2], 1.28),
        ...(yard?.playground === undefined
            ? []
            : createPlayground(yard.playground)),
        ...(yard?.shed === undefined
            ? []
            : createShed(yard.shed, WOOD, ROOF_BROWN)),
        ...createGrill([patio.right - 0.18, patio.front + 0.2]),
        ...createBench([patio.left + 0.28, patio.front + 0.35]),
        createParkedCar('hatchback', 0, vehiclePaintColors[9], [
            (driveway.left + driveway.right) / 2,
            driveway.front + 1.25,
        ]),
        ...createBike(
            [building.left - 0.18, -0.4],
            sceneColors.sceneryCanvasRed,
        ),
        ...createBins([building.right + 0.16, -0.25]),
    ];
}

/** Two boxes with flat roofs, dark frames, and boards of wood. */
function createContemporary(site: DetachedHouseSite): Parts {
    const { building, garage, patio, yard, driveway } = site;
    const split: number = -0.35;
    const tall: SiteArea = { ...building, right: split };
    const low: SiteArea = { ...building, left: split };
    const look: WindowLook = { frame: FRAME };
    const flatRoof = (area: SiteArea, height: number, wall: string): Parts => {
        const { depth, width, x, z } = measure(area);

        return [
            block(wall, [width, height, depth], [x, height / 2, z]),
            block(
                ROOF_GRAPHITE,
                [width + 0.12, 0.07, depth + 0.12],
                [x, height + 0.035, z],
            ),
            box(
                CONCRETE,
                [width - 0.06, 0.02, depth - 0.06],
                [x, height + 0.07, z],
            ),
        ];
    };
    const deck = measure(patio);
    const boards: number = getModelDetail() === 0 ? 7 : 0;

    return [
        ...flatRoof(tall, 1.14, WARM_WHITE),
        ...flatRoof(low, 0.66, TAUPE),
        // Boards of wood beside the entrance.
        box(
            WOOD,
            [0.34, 1.1, 0.03],
            [split - 0.2, 0.55, building.front - 0.012],
        ),
        ...[-0.09, 0, 0.09].map((offset) =>
            box(
                WOOD_DARK,
                [0.012, 1.1, 0.04],
                [split - 0.2 + offset, 0.55, building.front - 0.014],
            ),
        ),
        ...windows(tall, 'front', 0.84, [-1.22], [0.72, 0.34], look),
        ...windows(tall, 'front', 0.3, [-1.22], [0.72, 0.34], look),
        box(FRAME, [0.26, 0.46, 0.035], [0.12, 0.23, building.front - 0.01]),
        box(WOOD, [0.2, 0.42, 0.05], [0.12, 0.21, building.front - 0.012]),
        box(METAL, [0.014, 0.12, 0.07], [0.18, 0.22, building.front - 0.02]),
        block(
            ROOF_GRAPHITE,
            [0.7, 0.04, 0.3],
            [0.12, 0.52, building.front - 0.14],
        ),
        ...windows(low, 'front', 0.36, [0.52], [0.24, 0.38], look),
        ...windows(tall, 'back', 0.84, [-1.25, -0.75], [0.36, 0.34], look),
        ...windows(tall, 'back', 0.3, [-1.05], [0.9, 0.4], look),
        ...windows(low, 'back', 0.3, [0.2], [0.76, 0.4], look),
        ...windows(tall, 'left', 0.84, [-0.2, 0.35], [0.18, 0.34], look),
        ...windows(tall, 'left', 0.3, [0.05], [0.5, 0.3], look),
        ...windows(tall, 'right', 0.9, [0.05], [0.6, 0.22], look),
        ...(garage === undefined
            ? []
            : [
                  ...flatRoof(garage, 0.58, WARM_WHITE),
                  ...onWall(garage, 'front', (garage.left + garage.right) / 2, [
                      box(FRAME, [1.14, 0.47, 0.03], [0, 0.23, 0]),
                      box(WOOD, [1.06, 0.43, 0.045], [0, 0.215, 0]),
                      ...[1, 2, 3].map((slat) =>
                          box(
                              WOOD_DARK,
                              [1.06, 0.01, 0.052],
                              [0, slat * 0.108, 0],
                          ),
                      ),
                  ]),
                  ...windows(garage, 'right', 0.36, [-0.25], [0.4, 0.14], look),
              ]),
        // A wooden deck covers the slab behind the house.
        block(WOOD, [deck.width, 0.06, deck.depth], [deck.x, 0.03, deck.z]),
        ...Array.from({ length: boards }, (_, index) =>
            box(
                WOOD_DARK,
                [deck.width, 0.004, 0.008],
                [deck.x, 0.062, patio.front + ((index + 1) * deck.depth) / 8],
            ),
        ),
        ...createLoungers([patio.left + 0.42, deck.z], WARM_WHITE),
        ...createFirePit([patio.right - 0.35, deck.z + 0.05]),
        ...(yard?.garden === undefined ? [] : createGarden(yard.garden)),
        createParkedCar('hatchback', 1, vehiclePaintColors[10], [
            (driveway.left + driveway.right) / 2 + 0.24,
            driveway.back - 0.55,
        ]),
    ];
}

/** A narrow home on a skirted base that shows its gable end to the street. */
function createManufactured(site: DetachedHouseSite): Parts {
    const { building, porch, yard, driveway, patio } = site;
    const { depth, width, x, z } = measure(building);
    const floor: number = 0.12;
    const eaves: number = 0.52;
    const roof: PitchedRoof = {
        axis: 'z',
        center: [x, z],
        color: ROOF_GREY,
        eaves,
        finish: 'seams',
        length: depth + 0.1,
        rise: 0.2,
        span: width + 0.12,
    };
    const look: WindowLook = { frame: TRIM, shutter: SAGE };
    const steps: number = (porch.front + porch.back) / 2;

    return [
        block(CONCRETE, [width - 0.04, floor, depth - 0.04], [x, floor / 2, z]),
        block(
            CREAM,
            [width, eaves - floor, depth],
            [x, (eaves + floor) / 2, z],
        ),
        block(SAGE, [width + 0.02, 0.09, depth + 0.02], [x, floor + 0.045, z]),
        ...createPitchedRoof(roof),
        createGableWall(CREAM, roof, depth),
        ...windows(building, 'front', 0.34, [x], [0.44, 0.22], look),
        ...windows(building, 'back', 0.34, [x], [0.3, 0.2], look),
        ...windows(
            building,
            'right',
            0.34,
            [-0.95, 0.5, 1.05],
            [0.26, 0.2],
            look,
        ),
        ...windows(
            building,
            'left',
            0.34,
            [-0.9, -0.25, 0.45, 1.05],
            [0.24, 0.2],
            look,
        ),
        // The door is on the long side, with a small deck and steps.
        ...onWall(building, 'right', -0.2, [
            box(TRIM, [0.26, 0.36, 0.03], [0, floor + 0.18, 0]),
            box(SAGE, [0.19, 0.32, 0.045], [0, floor + 0.16, 0]),
            box(GLASS, [0.09, 0.07, 0.055], [0, floor + 0.25, 0]),
        ]),
        block(
            WOOD,
            [porch.right - porch.left, floor, porch.back - porch.front],
            [(porch.left + porch.right) / 2, floor / 2, steps],
        ),
        block(
            WOOD_DARK,
            [0.3, floor / 2, 0.1],
            [0.5, floor / 4, porch.front - 0.05],
        ),
        ...[porch.front + 0.04, porch.back - 0.04].map((postZ) =>
            box(
                WOOD_DARK,
                [0.025, 0.2, 0.025],
                [porch.right - 0.03, floor + 0.1, postZ],
            ),
        ),
        box(
            WOOD_DARK,
            [0.025, 0.025, porch.back - porch.front],
            [porch.right - 0.03, floor + 0.2, steps],
        ),
        box(ROOF_GREY, [0.5, 0.025, 0.5], [0, 0, 0])
            .rotateZ(-0.22)
            .translate(building.right + 0.22, 0.54, -0.2),
        ...createVent(x, eaves + 0.14, 0.8),
        ...(yard?.shed === undefined
            ? []
            : createShed(yard.shed, SAGE, ROOF_GREY)),
        ...createClothesline([(patio.left + patio.right) / 2 - 0.35, 1.3], 1.1),
        ...createGrill([patio.right - 0.2, patio.front + 0.2]),
        ...createBench([patio.right - 0.45, patio.back - 0.12]),
        createParkedCar('minivan', 1, vehiclePaintColors[5], [
            (driveway.left + driveway.right) / 2,
            driveway.front + 1.5,
        ]),
        ...createBins([driveway.right + 0.2, 0]),
    ];
}

/** A family house with shutters, a portico, and its garage on the right. */
function createTraditional(site: DetachedHouseSite): Parts {
    const { building, garage, porch, yard } = site;
    const { depth, width, x, z } = measure(building);
    const eaves: number = 1.1;
    const roof: PitchedRoof = {
        axis: 'x',
        center: [x, z],
        color: ROOF_GRAPHITE,
        eaves,
        finish: 'shingles',
        length: width + 0.16,
        rise: 0.46,
        span: depth + 0.24,
    };
    const style: HouseStyle = {
        base: STONE,
        canvas: CREAM,
        door: ROOF_GRAPHITE,
        fence: 'boards',
        roof: ROOF_GRAPHITE,
        shutter: ROOF_GRAPHITE,
        wall: TERRACOTTA,
    };
    const look: WindowLook = { shutter: ROOF_GRAPHITE };
    const door: number = 0.35;

    return [
        ...createSidedWalls(building, eaves, style),
        ...createPitchedRoof(roof),
        createGableWall(TERRACOTTA, roof, width),
        ...windows(
            building,
            'front',
            0.86,
            [-0.4, door, 1.1],
            [0.24, 0.28],
            look,
        ),
        ...windows(building, 'front', 0.33, [-0.35, 1.1], [0.28, 0.3], look),
        ...onWall(building, 'front', door, createFrontDoor(0, style)),
        // The portico has two columns under a small gable.
        block(
            CONCRETE,
            [porch.right - porch.left, PORCH_FLOOR, porch.back - porch.front],
            [door, PORCH_FLOOR / 2, (porch.front + porch.back) / 2],
        ),
        ...[-0.27, 0.27].map((offset) =>
            cylinder(
                TRIM,
                0.028,
                0.48,
                [door + offset, 0.31, porch.front + 0.05],
                10,
                'y',
            ),
        ),
        ...createCrossGable(
            { ...style, wall: TRIM },
            {
                center: [door, building.front - 0.08],
                eaves: 0.55,
                length: 0.46,
                rise: 0.22,
                span: 0.72,
            },
        ),
        ...windows(
            building,
            'back',
            0.86,
            [-0.4, 0.35, 1.1],
            [0.24, 0.28],
            look,
        ),
        ...windows(building, 'back', 0.33, [-0.4, 1.1], [0.28, 0.3], look),
        ...onWall(
            building,
            'back',
            0.35,
            createWindow([0, 0.29, 0], 'street', [0.34, 0.42]),
        ),
        ...windows(building, 'right', 0.86, [-0.3, 0.35], [0.22, 0.28], look),
        ...windows(building, 'right', 0.33, [0.05], [0.28, 0.3], look),
        ...windows(building, 'left', 0.94, [0.3], [0.22, 0.24]),
        ...chimney(STONE, [building.right - 0.2, z + 0.1], 1.74),
        ...(garage === undefined
            ? []
            : createGarage(garage, style, {
                  gateWidth: 1.08,
                  rise: 0.5,
                  windowSide: 'left',
              })),
        ...(yard?.playground === undefined
            ? []
            : createPlayground(yard.playground)),
        ...createPatioFurniture(site, CREAM),
        ...createHoop([-0.94, -1.95], -1),
        createParkedCar('sedan', 1, vehiclePaintColors[7], [-1.84, -1.65]),
        ...createBike(
            [0.95, building.front - 0.16],
            sceneColors.sceneryMarketGreen,
        ),
        ...createBins([building.right + 0.17, 0.05]),
        ...createFlag([door + 0.3, 0.4, porch.front + 0.02]),
    ];
}
