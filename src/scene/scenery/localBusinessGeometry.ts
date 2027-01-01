import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assembleModel, block, box, cylinder } from '#/scene/models/modelParts';
import { createGable, createHipRoof } from '#/scene/scenery/buildingGeometry';
import {
    createRestaurantEntranceDetails,
    createRestaurantGableDetails,
    createRestaurantPorchDetails,
    createRestaurantPorchRoof,
    type RestaurantGable,
    createRestaurantRoofDetails,
    createRestaurantSign,
} from '#/scene/scenery/familyRestaurantDetails';
import {
    createGroceryCartShelter,
    createGroceryLoadingDock,
    createGrocerySign,
} from '#/scene/scenery/groceryStoreDetails';
import {
    createFarmRoofDetails,
    createFarmSupplySign,
} from '#/scene/scenery/farmSupplyDetails';
import { createFarmSupplySite } from '#/scene/scenery/farmSupplySiteGeometry';
import {
    FARM_BUILDING_SHIFT_X,
    FARM_BUILDING_SHIFT_Z,
} from '#/scenery/farmSupplyLayout';
import {
    createClothAwning,
    createRibs,
    createRoofUnit,
    createShopSign,
    createVent,
    createWalls,
    measure,
} from '#/scene/scenery/localBusinessParts';
import {
    createBarberPole,
    createEntrancePlanter,
    createFlowerBox,
    createMetalAwning,
    createSiding,
    createWindowGoods,
    type ShopWindowGoods,
} from '#/scene/scenery/localShopDetails';
import { createLettering } from '#/scene/scenery/signLettering';
import {
    createBusinessGround,
    createBusinessSurroundings,
    createGroceryGround,
    createGrocerySurroundings,
    createPharmacyGround,
    createPharmacySurroundings,
    createLitterBin,
} from '#/scene/scenery/localBusinessSite';
import {
    createAirConditioner,
    createRoof,
} from '#/scene/scenery/shoppingCenterBuilding';
import {
    createCanopy,
    createGlassDoor,
    createOfficeWindow,
    createRollerGate,
    createServiceDoor,
    createStorefront,
    createWallLamp,
    placeOnWall,
} from '#/scene/scenery/shoppingCenterFacade';
import { createBench } from '#/scene/scenery/streetFurniture';
import {
    BUSINESS_WALKWAY_DEPTH,
    DINER_PORCH_DEPTH,
    TIMBER_YARD,
} from '#/scenery/localBusinessGround';
import {
    BUSINESS_SITES,
    type BusinessArea,
    type LocalBusinessKind,
    GROCERY_DOCK_X,
    GROCERY_REAR_DOOR_X,
} from '#/scenery/localBusinessLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Five small single-storey businesses. They share materials, doors, windows,
 * and signs, and differ in their proportions, roofs, and fronts. The second
 * appearance of each one has the same shape with other colours and names.
 */

type Parts = readonly BufferGeometry[];

const {
    sceneryFrame: DARK,
    sceneryBrick: BRICK,
    sceneryBrickBrown: BRICK_BROWN,
    sceneryBrickPale: BRICK_PALE,
    sceneryCanvasGreen: CANVAS_GREEN,
    sceneryCanvasRed: CANVAS_RED,
    sceneryCanvasTan: CANVAS_TAN,
    sceneryConcrete: CONCRETE,
    sceneryPanelGreen: PANEL_GREEN,
    sceneryPanelSlate: PANEL_SLATE,
    sceneryPlaster: PLASTER,
    sceneryRoofBrown: ROOF_BROWN,
    sceneryRoofSeam: ROOF_SEAM,
    sceneryRoofSlate: ROOF_SLATE,
    scenerySoil: GOODS,
    sceneryStone: STONE,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
} = sceneColors;

/** Height of the flat roof surface below the top of its low wall. */
const ROOF_DROP: number = 0.085;
/** Places of the seams along a metal roof. */
const FARM_SEAMS: readonly number[] = [-0.9, -0.3, 0.3, 0.9];
const METAL_ROOF_SEAMS: readonly number[] = [
    -1.05, -0.75, -0.45, -0.15, 0.15, 0.45, 0.75, 1.05,
];
const DINER_TABLE_ROW_OFFSET: number = 0.22;
const DINER_TABLE_COLUMNS: readonly number[] = [1.55, 2.18];
const RESTAURANT_TABLE_COLUMNS: readonly number[] = [1.7, 2.42];
const RESTAURANT_TABLE_ROW_OFFSET: number = 0.06;

function createBusiness(
    kind: LocalBusinessKind,
    building: Parts,
    isDiner: boolean = false,
): BufferGeometry {
    const site = isDiner
        ? { ...BUSINESS_SITES[kind], isDeadEnd: true }
        : BUSINESS_SITES[kind];
    const ground =
        kind === 'grocery-store'
            ? createGroceryGround(site)
            : kind === 'pharmacy'
              ? createPharmacyGround(site)
              : createBusinessGround(site, isDiner);
    const surroundings =
        kind === 'grocery-store'
            ? createGrocerySurroundings(site)
            : kind === 'pharmacy'
              ? createPharmacySurroundings(site)
              : createBusinessSurroundings(site, isDiner);

    return mergeGeometries([
        ...ground,
        assembleModel([...surroundings, ...building]),
    ]);
}

/** Creates glass doors under a small roof at a position along a wall. */
function createRearEntrance(x: number): Parts {
    return [
        ...createStorefront(x, 0.84, 0.42),
        ...[-0.13, 0.13].flatMap((offset) => createGlassDoor(x + offset, 0.22)),
        ...createCanopy(x, 0.6, 0.96, 0.3),
        ...[-0.52, 0.52].flatMap((offset) => createWallLamp(x + offset, 0.54)),
    ];
}

/**
 * Creates a long, low grocery store. A higher entrance of wood breaks the flat
 * roof, and deliveries arrive at a gate behind the building.
 */
export function createGroceryStore(variant: number): BufferGeometry {
    const { canvas, name, wall } = [
        { canvas: CANVAS_GREEN, name: 'GROCERY', wall: BRICK },
        { canvas: CANVAS_RED, name: 'MARKET', wall: BRICK_PALE },
    ][variant];
    const { building: area, pathX } = BUSINESS_SITES['grocery-store'];
    const { depth, width, x, z } = measure(area);
    const height: number = 0.86;
    const roofY: number = height - ROOF_DROP;
    const entrance: BusinessArea = {
        back: area.front + 0.7,
        front: area.front - 0.06,
        left: pathX - 0.62,
        right: pathX + 0.62,
    };
    const windowXs: readonly number[] = [-3.35, -2.5, -1.65 - 0.17];

    return createBusiness(
        'grocery-store',
        [
            ...createWalls(area, height - 0.1, PLASTER, {
                color: wall,
                height: 0.6,
            }),
            ...createRoof(area, height, PLASTER),
            // Entrance with a gate-like frame of wood.
            ...createWalls(entrance, 1.06, WOOD),
            ...createRoof(entrance, 1.16, WOOD),
            ...placeOnWall(
                [
                    ...createRibs(WOOD_DARK, 1.12, [0.62, 1.03], 0.14),
                    ...createStorefront(0, 0.98, 0.42),
                    ...[-0.13, 0.13].flatMap((doorX) =>
                        createGlassDoor(doorX, 0.22),
                    ),
                    ...createCanopy(0, 0.6, 1.2, 0.34),
                    ...createGrocerySign(name),
                    ...[-0.52, 0.52].flatMap((lampX) =>
                        createWallLamp(lampX, 0.54),
                    ),
                ],
                'front',
                [pathX, entrance.front],
            ),
            ...placeOnWall(
                [
                    ...windowXs.flatMap((windowX) => [
                        ...createStorefront(windowX - x, 0.62, 0.38),
                        ...createClothAwning(canvas, [windowX - x, 0.6], 0.74),
                    ]),
                    // Piers of brick between the windows.
                    ...[-3.8, -2.93, -2.16].map((pierX) =>
                        block(
                            wall,
                            [0.12, 0.68, 0.06],
                            [pierX - x, 0.34, -0.02],
                        ),
                    ),
                    ...createStorefront(0.12 - x, 0.3, 0.38),
                    ...createWallLamp(-2.16 - x, 0.5),
                ],
                'front',
                [x, area.front],
            ),
            // The side at the parking has a window and carts under a roof.
            ...placeOnWall(
                [
                    ...createStorefront(-0.75, 0.7, 0.38),
                    ...createClothAwning(canvas, [-0.75, 0.6], 0.8, 0.2),
                    ...createOfficeWindow(0.85, 0.42, [0.36, 0.2]),
                    ...[0.1, 0.4].map((lampX) => createWallLamp(lampX)).flat(),
                    ...createGroceryCartShelter(0.26),
                ],
                'right',
                [area.right, z],
            ),
            ...placeOnWall(
                [
                    ...createOfficeWindow(-0.7, 0.42, [0.36, 0.2]),
                    ...createOfficeWindow(0.5, 0.42, [0.36, 0.2]),
                ],
                'left',
                [area.left, z],
            ),
            ...placeOnWall(
                [
                    // Deliveries arrive at the left end, seen on a map.
                    ...createRollerGate(x - GROCERY_DOCK_X, 0.66),
                    block(
                        METAL,
                        [0.86, 0.03, 0.24],
                        [x - GROCERY_DOCK_X, 0.62, -0.12],
                    ),
                    ...createServiceDoor(x - GROCERY_DOCK_X - 1),
                    ...createOfficeWindow(
                        x - GROCERY_DOCK_X - 1.8,
                        0.44,
                        [0.3, 0.16],
                    ),
                    // Customers from the parking enter at the right end.
                    ...createRearEntrance(x - GROCERY_REAR_DOOR_X),
                ],
                'back',
                [x, area.back],
            ),
            ...createGroceryLoadingDock(GROCERY_DOCK_X, area.back),
            ...createAirConditioner(-2.9, 0.1, roofY),
            ...createAirConditioner(-1.5, 0.45, roofY),
            block(METAL, [0.8, 0.08, 0.1], [-2.2, roofY + 0.05, 0.15]),
            // Condensers of the cold shelves.
            ...[-0.4, -0.05].flatMap((unitX) =>
                createRoofUnit(unitX, roofY, 0.65),
            ),
            ...[-3.4, -2.3].map((lightX) =>
                block(TRIM, [0.36, 0.05, 0.24], [lightX, roofY + 0.03, -0.8]),
            ),
            ...createVent(-0.6, roofY, 0.15),
            // Boxes with vegetables under the awnings.
            ...[-3.35, -2.5].flatMap((boxX, index) =>
                createDisplay(boxX, area.front - 0.14, index),
            ),
            createLitterBin(0.12, area.front - 0.12),
            // Edge of the plaster along the whole building.
            box(
                CONCRETE,
                [width + 0.035, 0.02, depth + 0.035],
                [x, height - 0.13, z],
            ),
        ],
        true,
    );
}

/**
 * Creates a small pharmacy with a hipped roof, a tower at the corner of the
 * parking, and a covered window for picking up medicine.
 */
export function createPharmacy(variant: number): BufferGeometry {
    const { name, roof, wall } = [
        { name: 'PHARMACY', roof: ROOF_SLATE, wall: BRICK_PALE },
        { name: 'DRUG STORE', roof: ROOF_BROWN, wall: BRICK_BROWN },
    ][variant];
    const { building: area } = BUSINESS_SITES.pharmacy;
    const { depth, width, x, z } = measure(area);
    const eaves: number = 0.68;
    const tower: BusinessArea = {
        back: area.front + 0.94,
        front: area.front - 0.05,
        left: area.right - 1.04,
        right: area.right + 0.05,
    };
    const towerX: number = (tower.left + tower.right) / 2;
    const towerZ: number = (tower.front + tower.back) / 2;
    const bay: BusinessArea = {
        back: area.back + 0.72,
        front: area.back,
        left: -2.3,
        right: -1.2,
    };

    return createBusiness('pharmacy', [
        ...createWalls(area, eaves, wall),
        block(TRIM, [width + 0.2, 0.05, depth + 0.2], [x, eaves, z]),
        ...createHipRoof(
            roof,
            [x, z],
            [width + 0.22, depth + 0.22],
            eaves + 0.02,
            0.44,
        ),
        ...createWalls(tower, 1.02, PLASTER, { color: wall, height: 0.58 }),
        ...createRoof(tower, 1.12, PLASTER),
        ...placeOnWall(
            [
                ...createStorefront(0.24, 0.42, 0.4),
                ...createGlassDoor(-0.17, 0.26),
                ...createCanopy(0, 0.58, 0.98, 0.24),
                ...createShopSign(name, [0, 0.76], 1.22, 1.3),
                ...createLettering(
                    'RX',
                    [-0.43, 0.96, -0.07],
                    0.25,
                    CANVAS_RED,
                ),
                ...createCross(0.43, 0.96, 0.16),
            ],
            'front',
            [towerX, tower.front],
        ),
        ...placeOnWall(
            [
                ...createStorefront(0, 0.68, 0.4),
                ...createCanopy(0, 0.58, 0.86, 0.18),
                ...createShopSign(name, [0, 0.76], 1.06, 1.2),
                ...createLettering(
                    'RX',
                    [-0.38, 0.96, -0.07],
                    0.22,
                    CANVAS_RED,
                ),
                ...createCross(0.38, 0.96, 0.15),
            ],
            'right',
            [tower.right, towerZ],
        ),
        ...placeOnWall(
            [
                ...[-0.72, -0.12].flatMap((windowX) =>
                    createOfficeWindow(windowX, 0.38, [0.38, 0.32]),
                ),
                ...createWallLamp(-0.42),
            ],
            'front',
            [x, area.front],
        ),
        ...[-0.45, 0.45].flatMap((windowZ) =>
            placeOnWall(createOfficeWindow(0, 0.4, [0.36, 0.26]), 'left', [
                area.left,
                z + windowZ,
            ]),
        ),
        ...placeOnWall(
            [
                ...createServiceDoor(-0.55),
                ...createOfficeWindow(0.1, 0.4, [0.3, 0.2]),
            ],
            'right',
            [area.right, 0.3],
        ),
        // Window for picking up medicine under a light roof.
        ...placeOnWall(
            [
                ...createOfficeWindow(0, 0.36, [0.4, 0.24]),
                block(METAL, [0.3, 0.03, 0.12], [0, 0.22, -0.06]),
            ],
            'back',
            [(bay.left + bay.right) / 2, area.back],
        ),
        block(
            TRIM,
            [bay.right - bay.left, 0.07, bay.back - bay.front + 0.02],
            [(bay.left + bay.right) / 2, 0.62, (bay.back + bay.front) / 2],
        ),
        block(
            roof,
            [bay.right - bay.left + 0.05, 0.04, bay.back - bay.front + 0.03],
            [(bay.left + bay.right) / 2, 0.67, (bay.back + bay.front) / 2],
        ),
        ...[bay.left + 0.07, bay.right - 0.07].map((postX) =>
            block(wall, [0.09, 0.56, 0.09], [postX, 0.3, bay.back - 0.07]),
        ),
        ...createRoofUnit(towerX, 1.12 - ROOF_DROP, towerZ),
        ...createVent(-2.1, 0.9, 0.2),
        ...createBench(-2.2, area.front - 0.26),
        createLitterBin(-1.85, area.front - 0.24),
        ...createEntrancePlanter(tower.left - 0.14, area.front - 0.12),
        ...createFlowerBox(-0.95, area.front - 0.14),
    ]);
}

/**
 * Creates a restaurant with a steep roof, a stone chimney, and tables under a
 * porch of wood.
 */
export function createFamilyRestaurant(variant: number): BufferGeometry {
    const isDiner: boolean = variant === 0;
    const { name, roof, wall } = [
        { name: 'FAMILY DINER', roof: ROOF_BROWN, wall: PLASTER },
        { name: 'GRILL HOUSE', roof: ROOF_SLATE, wall: PANEL_GREEN },
    ][variant];
    const { building: area, pathX } = BUSINESS_SITES['family-restaurant'];
    const { depth, width, x, z } = measure(area);
    const eaves: number = 0.64;
    const porchDepth: number = isDiner
        ? DINER_PORCH_DEPTH
        : BUSINESS_WALKWAY_DEPTH - 0.04;
    const porchZ: number = area.front - porchDepth / 2;
    const postXs: readonly number[] = [0.36, 1.05 - 0.27, 1.32, 2.06, 2.79];
    const tableXs: readonly number[] = isDiner
        ? DINER_TABLE_COLUMNS
        : RESTAURANT_TABLE_COLUMNS;
    const tableRows: readonly number[] = isDiner
        ? [porchZ + DINER_TABLE_ROW_OFFSET, porchZ - DINER_TABLE_ROW_OFFSET]
        : [porchZ + RESTAURANT_TABLE_ROW_OFFSET];

    const gable: RestaurantGable = {
        center: [pathX, area.front - 0.02],
        eaves: 0.62,
        height: 0.42,
        length: 0.78,
        span: 1.16,
    };

    return createBusiness(
        'family-restaurant',
        [
            ...createWalls(area, eaves, wall, { color: STONE, height: 0.24 }),
            ...createGable(roof, wall, {
                axis: 'x',
                center: [x, z],
                eaves: eaves - 0.02,
                height: 0.62,
                length: width + 0.16,
                span: depth + 0.24,
            }),
            ...(isDiner
                ? createRestaurantRoofDetails(area)
                : [
                      block(
                          ROOF_BROWN,
                          [width + 0.18, 0.03, 0.07],
                          [x, eaves + 0.6, z],
                      ),
                  ]),
            // Gable above the door with the name of the restaurant.
            ...createGable(roof, WOOD, { axis: 'z', ...gable }),
            ...(isDiner ? createRestaurantGableDetails(gable) : []),
            block(
                WOOD,
                [1.06, 0.13, 0.05],
                [pathX, 0.68, area.front - porchDepth - 0.01],
            ),
            ...placeOnWall(
                isDiner
                    ? createRestaurantSign(name)
                    : createShopSign(name, [0, 0.7], 0.98, 1.15),
                'front',
                [pathX, area.front - porchDepth - 0.03],
            ),
            // Porch with posts of wood.
            ...(isDiner
                ? createRestaurantPorchRoof(roof, area, porchDepth)
                : [
                      block(
                          roof,
                          [width, 0.04, porchDepth],
                          [x, 0.6, porchZ],
                          0,
                          0.01,
                      ),
                  ]),
            block(
                WOOD_DARK,
                [width, 0.05, 0.05],
                [x, 0.56, area.front - porchDepth + 0.04],
            ),
            ...postXs.map((postX) =>
                block(
                    WOOD,
                    [0.055, 0.5, 0.055],
                    [postX, 0.31, area.front - porchDepth + 0.04],
                ),
            ),
            ...(isDiner
                ? createRestaurantPorchDetails(area, porchDepth, postXs)
                : []),
            ...[1.69, 2.425].map((railX) =>
                box(
                    WOOD,
                    [0.68, 0.025, 0.025],
                    [railX, 0.22, area.front - porchDepth + 0.04],
                ),
            ),
            ...tableRows.flatMap((tableZ, rowIndex) =>
                tableXs.flatMap((tableX, columnIndex) =>
                    createPorchTable(
                        tableX,
                        tableZ,
                        rowIndex * tableXs.length + columnIndex,
                        isDiner,
                    ),
                ),
            ),
            ...placeOnWall(
                [
                    ...createGlassDoor(x - pathX, 0.3).map((part) =>
                        part.translate(-2 * (x - pathX), 0, 0),
                    ),
                    ...[-0.95, 0.14, 0.74].flatMap((windowX) =>
                        createOfficeWindow(windowX, 0.4, [0.36, 0.26]),
                    ),
                    ...(isDiner
                        ? [
                              ...[-1.2, 0.6].flatMap((lampX) =>
                                  createWallLamp(lampX, 0.5),
                              ),
                              ...[-1.28, 1.27].map((beamX) =>
                                  box(
                                      WOOD_DARK,
                                      [0.045, 0.44, 0.04],
                                      [beamX, 0.42, -0.02],
                                  ),
                              ),
                          ]
                        : []),
                ],
                'front',
                [x, area.front],
            ),
            ...placeOnWall(
                [-0.5, 0.05].flatMap((windowX) =>
                    createOfficeWindow(windowX, 0.42, [0.34, 0.26]),
                ),
                'left',
                [area.left, z],
            ),
            ...placeOnWall(createOfficeWindow(0, 0.76, [0.26, 0.2]), 'left', [
                area.left - 0.08,
                z,
            ]),
            ...placeOnWall(
                [
                    ...createServiceDoor(0.7),
                    ...createOfficeWindow(0, 0.42, [0.3, 0.16]),
                    ...createWallLamp(0.35),
                ],
                'back',
                [x, area.back],
            ),
            // Chimney of stone at the gable, clear of the edge of the site.
            block(STONE, [0.3, 1.36, 0.36], [area.right + 0.06, 0.68, z + 0.3]),
            block(
                CONCRETE,
                [0.35, 0.05, 0.41],
                [area.right + 0.06, 1.37, z + 0.3],
            ),
            block(DARK, [0.14, 0.05, 0.18], [area.right + 0.06, 1.41, z + 0.3]),
            ...(isDiner
                ? [
                      ...[0.4, 0.65, 0.9, 1.15].map((y) =>
                          box(
                              CONCRETE,
                              [0.31, 0.014, 0.014],
                              [area.right + 0.06, y, z + 0.115],
                          ),
                      ),
                      ...createRestaurantEntranceDetails(pathX, area.front),
                  ]
                : []),
            // Hood of the kitchen on the rear slope.
            block(METAL, [0.24, 0.34, 0.24], [2.0, 0.92, 0.62]),
            cylinder(DARK, 0.09, 0.05, [2.0, 1.11, 0.62], 10, 'y'),
            ...createVent(0.9, 0.8, 0.5),
        ],
        isDiner,
    );
}

/**
 * Creates a hardware store of metal panels with a stepped front and a fenced
 * yard for timber.
 */
export function createHardwareStore(variant: number): BufferGeometry {
    const isFarm: boolean = variant === 1;
    const { name, roof, wall } = [
        { name: 'HARDWARE', roof: ROOF_SLATE, wall: PANEL_SLATE },
        { name: 'FARM SUPPLY', roof: ROOF_BROWN, wall: BRICK_BROWN },
    ][variant];
    const { building: area, pathX } = BUSINESS_SITES['hardware-store'];
    const { depth, width, x, z } = measure(area);
    const eaves: number = 0.72;

    const parts: Parts = [
        ...createWalls(area, eaves, wall, { color: CONCRETE, height: 0.16 }),
        ...createGable(roof, wall, {
            axis: 'z',
            center: [x, z + 0.04],
            eaves: eaves - 0.01,
            height: 0.36,
            length: depth - 0.02,
            span: width + 0.14,
        }),
        // Seams of the metal roof.
        ...(isFarm ? FARM_SEAMS : METAL_ROOF_SEAMS).flatMap((offset) =>
            [-1, 1].map((side) =>
                box(
                    isFarm ? CONCRETE : ROOF_SEAM,
                    [1.6, 0.016, 0.016],
                    [0, 0, 0],
                )
                    .rotateZ(-side * Math.atan2(0.36, (width + 0.14) / 2))
                    .translate(
                        x + (side * (width + 0.14)) / 4,
                        eaves + 0.18,
                        z + 0.04 + offset,
                    ),
            ),
        ),
        ...(isFarm ? createFarmRoofDetails(area) : []),
        // The front hides the roof and rises in the middle.
        block(wall, [width + 0.04, 0.94, 0.1], [x, 0.47, area.front]),
        block(WOOD, [1.9, 1.2, 0.13], [x, 0.6, area.front]),
        block(DARK, [1.96, 0.04, 0.17], [x, 1.21, area.front]),
        ...[-1, 1].map((side) =>
            block(
                DARK,
                [(width - 1.86) / 2, 0.035, 0.14],
                [x + (side * (width + 1.94)) / 4, 0.95, area.front],
            ),
        ),
        ...placeOnWall(
            [
                ...createRibs(WOOD_DARK, 1.82, [0.64, 1.18], 0.13),
                ...(isFarm
                    ? createFarmSupplySign()
                    : createShopSign(name, [0, 0.94], 1.5, 1.8)),
                ...[-0.62, 0.62].flatMap((windowX) =>
                    createStorefront(windowX, 0.5, 0.4),
                ),
                ...[-0.14, 0.14].flatMap((doorX) =>
                    createGlassDoor(doorX, 0.24),
                ),
                // Sloped roof of metal along the front.
                ...createMetalAwning(roof, [0, 0.62], 1.9, 0.36),
                ...[-0.9, 0.9].map((postX) =>
                    block(WOOD_DARK, [0.05, 0.54, 0.05], [postX, 0.31, -0.32]),
                ),
            ],
            'front',
            [pathX, area.front - 0.065],
        ),
        ...placeOnWall(
            [-1.26, 1.26].flatMap((windowX) => [
                ...createOfficeWindow(windowX, 0.42, [0.34, 0.26]),
                ...createWallLamp(windowX * 0.8, 0.46),
            ]),
            'front',
            [x, area.front - 0.05],
        ),
        // A wide gate for large goods at the parking.
        ...placeOnWall(
            [
                ...createRibs(CONCRETE, depth - 0.2, [0.17, 0.7], 0.2),
                ...createRollerGate(-0.45, 0.76),
                ...createServiceDoor(0.35),
                ...createOfficeWindow(0.9, 0.46, [0.3, 0.18]),
            ],
            'left',
            [area.left, z],
        ),
        ...placeOnWall(
            [
                ...createRibs(CONCRETE, width - 0.2, [0.17, 0.7], 0.2),
                ...createRollerGate(0.6, 0.66),
                ...createServiceDoor(-0.5),
                ...createPallets(-1.2),
            ],
            'back',
            [x, area.back],
        ),
        ...[-0.35, 0.65].flatMap((ventZ) => createVent(x, 1.04, ventZ)),
        ...(isFarm
            ? []
            : [
                  ...createTimberYard(TIMBER_YARD),
                  ...[-0.3, 0.3].flatMap((planterX) =>
                      createEntrancePlanter(
                          pathX + planterX,
                          area.front - 0.16,
                      ),
                  ),
              ]),
        // Goods beside the door.
        ...[-0.36, 2.0].flatMap((goodsX, index) =>
            createDisplay(goodsX, area.front - 0.2, index + 1),
        ),
    ];
    return isFarm
        ? createFarmSupplySite(
              parts.map((part) =>
                  part.translate(
                      FARM_BUILDING_SHIFT_X,
                      0,
                      FARM_BUILDING_SHIFT_Z,
                  ),
              ),
          )
        : createBusiness('hardware-store', parts);
}

interface ShopUnit {
    readonly awning: string;
    readonly goods: ShopWindowGoods;
    /** Height of the front; neighbours differ. */
    readonly height: number;
    readonly name: string;
    readonly wall: string;
}

/** Creates four narrow shops with separate fronts under one roof. */
export function createLocalShops(variant: number): BufferGeometry {
    const units: readonly ShopUnit[] = (
        [
            [
                [BRICK, 0.94, 'BAKERY', CANVAS_TAN, 'bread'],
                [PLASTER, 0.82, 'BARBER', DARK, 'chairs'],
                [BRICK, 1.0, 'FLORIST', CANVAS_GREEN, 'flowers'],
                [PANEL_GREEN, 0.86, 'LAUNDRY', ROOF_SLATE, 'laundry'],
            ],
            [
                [PANEL_SLATE, 0.94, 'BOOKS', CANVAS_GREEN, 'books'],
                [BRICK_PALE, 0.82, 'DELI', CANVAS_RED, 'bread'],
                [WOOD, 1.0, 'GIFTS', ROOF_SLATE, 'flowers'],
                [BRICK, 0.86, 'SALON', ROOF_BROWN, 'chairs'],
            ],
        ] as const
    )[variant].map(([wall, height, name, awning, goods]) => ({
        awning,
        goods,
        height,
        name,
        wall,
    }));
    const { building: area } = BUSINESS_SITES['local-shops'];
    const { width, x, z } = measure(area);
    const share: number = width / units.length;
    const roofY: number = 0.74;

    return createBusiness('local-shops', [
        ...createWalls(
            { ...area, front: area.front + 0.08 },
            roofY,
            BRICK_PALE,
        ),
        ...createRoof(
            { ...area, front: area.front + 0.3 },
            // The roof surface lies above the walls below it.
            roofY + ROOF_DROP + 0.02,
            BRICK_PALE,
        ),
        // The first unit is on the right for a viewer on the street.
        ...units.flatMap((unit, index) => {
            const unitX: number = area.left + (index + 0.5) * share;

            return [
                ...createShopUnit(unit, index, share).map((part) =>
                    part.translate(unitX, 0, area.front),
                ),
                ...createRoofUnit(unitX + 0.2, roofY, 0.15),
                ...createVent(unitX - 0.3, roofY, 0.4),
                ...placeOnWall(
                    [
                        ...createServiceDoor(-0.2),
                        ...createOfficeWindow(0.25, 0.44, [0.24, 0.16]),
                    ],
                    'back',
                    [unitX, area.back],
                ),
            ];
        }),
        ...placeOnWall(
            [
                ...createStorefront(-0.42, 0.5, 0.4),
                ...createMetalAwning(units[3].awning, [-0.42, 0.6], 0.6, 0.2),
                ...createWallLamp(0),
                ...createOfficeWindow(0.4, 0.42, [0.32, 0.22]),
            ],
            'right',
            [area.right, z],
        ),
        ...createBench(x - share / 2 - 0.62, area.front - 0.3),
        ...createBench(x + share - 0.1, area.front - 0.3),
        ...[x - share - 0.1, x + 0.02, x + share + 0.12].flatMap((planterX) =>
            createEntrancePlanter(planterX, area.front - 0.14),
        ),
        ...createFlowerBox(area.right - 0.2, area.front - 0.15),
        createLitterBin(x + share * 0.5, area.front - 0.32),
    ]);
}

/** Creates the front of one shop with its middle at zero. */
function createShopUnit(
    { awning, goods, height, name, wall }: ShopUnit,
    index: number,
    width: number,
): Parts {
    const doorSide: -1 | 1 = index % 2 === 0 ? 1 : -1;
    const depth: number = 0.32;

    return [
        block(wall, [width - 0.01, height, depth], [0, height / 2, depth / 2]),
        block(
            CONCRETE,
            [width - 0.005, 0.09, depth + 0.02],
            [0, 0.08, depth / 2],
        ),
        block(
            index % 2 === 0 ? CONCRETE : DARK,
            [width + 0.005, 0.045, depth + 0.05],
            [0, height + 0.01, depth / 2],
        ),
        // A small gable tops the highest front.
        ...(index === 2
            ? [
                  block(
                      wall,
                      [0.6, 0.12, depth],
                      [0, height + 0.08, depth / 2],
                  ),
                  block(
                      CONCRETE,
                      [0.66, 0.035, depth + 0.05],
                      [0, height + 0.15, depth / 2],
                  ),
              ]
            : []),
        // A narrow band of stone below the top, or boards on a light front.
        ...(index % 2 === 0
            ? [
                  box(
                      CONCRETE,
                      [width - 0.01, 0.022, 0.03],
                      [0, height - 0.075, 0],
                  ),
              ]
            : createSiding(wall, width - 0.012, [0.14, height - 0.03])),
        ...createStorefront(-doorSide * 0.17, 0.64, 0.4),
        ...createWindowGoods(goods, -doorSide * 0.17, 0.64),
        ...createGlassDoor(doorSide * 0.4, 0.22),
        ...createMetalAwning(awning, [0, 0.58], width - 0.16),
        ...(name === 'BARBER'
            ? createBarberPole((doorSide * width) / 2 - doorSide * 0.05, 0.36)
            : []),
        ...createShopSign(name, [0, 0.7], 0.72, 1.1),
        ...createWallLamp((-doorSide * width) / 2 + doorSide * 0.09, 0.48),
    ];
}

/** Creates a plain cross on a round board. */
function createCross(x: number, y: number, size: number = 0.15): Parts {
    return [
        box(CANVAS_GREEN, [size, size / 3, 0.03], [x, y, -0.02]),
        box(CANVAS_GREEN, [size / 3, size, 0.032], [x, y, -0.02]),
    ];
}

function createPallets(x: number): Parts {
    return [0, 0.32].flatMap((offset, index) => [
        block(WOOD_DARK, [0.26, 0.04, 0.2], [x + offset, 0.06, -0.18]),
        block(
            GOODS,
            [0.22, 0.12 + index * 0.06, 0.17],
            [x + offset, 0.14 + index * 0.03, -0.18],
        ),
    ]);
}

/** Creates a low stand with goods before a window. */
function createDisplay(x: number, z: number, index: number): Parts {
    const colors: readonly string[] = [
        CANVAS_GREEN,
        GOODS,
        CANVAS_RED,
        WOOD_DARK,
    ];

    return [
        block(WOOD, [0.5, 0.07, 0.14], [x, 0.1, z]),
        ...[-0.16, 0, 0.16].map((offset, item) =>
            block(
                colors[(index + item) % colors.length],
                [0.13, 0.05, 0.11],
                [x + offset, 0.155, z],
            ),
        ),
    ];
}

function createPorchTable(
    x: number,
    z: number,
    index: number,
    isDiner: boolean,
): Parts {
    if (!isDiner) {
        return [
            cylinder(DARK, 0.012, 0.1, [x, 0.11, z], 6, 'y'),
            cylinder(WOOD, 0.08, 0.016, [x, 0.165, z], 10, 'y'),
            ...[-1, 1].flatMap((side) => [
                box(
                    WOOD_DARK,
                    [0.065, 0.05, 0.07],
                    [x + side * 0.15, 0.085, z],
                ),
                box(WOOD_DARK, [0.014, 0.08, 0.07], [x + side * 0.18, 0.14, z]),
            ]),
        ];
    }

    const accentColors: readonly string[] = [
        sceneColors.sceneryCropGold,
        sceneColors.sceneryCanvasRed,
        sceneColors.sceneryTrim,
    ];
    const accent: string = accentColors[index % accentColors.length];

    return [
        box(WOOD_DARK, [0.18, 0.02, 0.03], [x, 0.064, z]),
        box(WOOD_DARK, [0.03, 0.02, 0.18], [x, 0.064, z]),
        cylinder(DARK, 0.014, 0.11, [x, 0.115, z], 8, 'y'),
        cylinder(WOOD_DARK, 0.085, 0.012, [x, 0.161, z], 10, 'y'),
        cylinder(WOOD, 0.08, 0.016, [x, 0.17, z], 10, 'y'),
        cylinder(
            sceneColors.sceneryTrim,
            0.025,
            0.004,
            [x - 0.02, 0.181, z + 0.025],
            8,
            'y',
        ),
        cylinder(accent, 0.012, 0.022, [x + 0.028, 0.19, z - 0.02], 8, 'y'),
        ...[-1, 1].flatMap((side) => {
            const chairX: number = x + side * 0.15;
            return [
                box(WOOD, [0.07, 0.028, 0.075], [chairX, 0.105, z]),
                ...[-1, 1].flatMap((chairSide) =>
                    [-1, 1].map((depthSide) =>
                        box(
                            WOOD_DARK,
                            [0.012, 0.07, 0.012],
                            [
                                chairX + side * chairSide * 0.024,
                                0.085,
                                z + depthSide * 0.024,
                            ],
                        ),
                    ),
                ),
                box(
                    WOOD_DARK,
                    [0.014, 0.085, 0.075],
                    [chairX + side * 0.04, 0.15, z],
                ),
                box(
                    WOOD,
                    [0.022, 0.02, 0.085],
                    [chairX + side * 0.052, 0.19, z],
                ),
                ...[-1, 1].map((slatSide) =>
                    box(
                        WOOD,
                        [0.014, 0.055, 0.012],
                        [chairX + side * 0.052, 0.145, z + slatSide * 0.023],
                    ),
                ),
            ];
        }),
    ];
}

/** Creates racks with boards behind a fence of posts and rails. */
function createTimberYard(area: BusinessArea): Parts {
    const { depth, width, x, z } = measure(area);
    const createRail = (y: number): Parts => [
        box(METAL, [0.016, 0.016, depth], [area.right, y, z]),
        ...[area.front, area.back].map((railZ) =>
            box(METAL, [width, 0.016, 0.016], [x, y, railZ]),
        ),
    ];

    return [
        block(CONCRETE, [width, 0.05, depth], [x, 0.06, z]),
        ...[0.14, 0.27, 0.4].flatMap(createRail),
        ...[0, 1, 2, 3].map((index) =>
            block(
                METAL,
                [0.03, 0.4, 0.03],
                [area.right, 0.22, area.front + (index * depth) / 3],
            ),
        ),
        ...[-0.55, 0.05].flatMap((offset) => [
            ...[0, 1, 2].map((layer) =>
                block(
                    layer % 2 === 0 ? WOOD : GOODS,
                    [0.42 - layer * 0.08, 0.07, 0.5],
                    [x - 0.1, 0.13 + layer * 0.08, z + offset],
                ),
            ),
            block(DARK, [0.46, 0.03, 0.04], [x - 0.1, 0.09, z + offset]),
        ]),
        // Pipes on end.
        ...[0, 1, 2].map((index) =>
            cylinder(
                index === 1 ? METAL : CONCRETE,
                0.045,
                0.32,
                [x - 0.2 + index * 0.13, 0.24, area.back - 0.22],
                8,
                'y',
            ),
        ),
    ];
}
