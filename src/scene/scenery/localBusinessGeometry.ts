import type { BufferGeometry } from 'three';
import { assembleModel, mergeModelParts } from '#/scene/models/modelParts';
import {
    createGroceryBuilding,
    type GroceryStyle,
} from '#/scene/scenery/groceryStoreBuilding';
import {
    createCartShelter,
    createChalkboard,
    createFlowerStand,
    createGroceryLoadingDock,
    createProduceStand,
} from '#/scene/scenery/groceryStoreYard';
import { createFarmBuilding } from '#/scene/scenery/farmSupplyBuilding';
import { createFarmSupplySite } from '#/scene/scenery/farmSupplySiteGeometry';
import { createHardwareBuilding } from '#/scene/scenery/hardwareStoreBuilding';
import {
    createBusinessGround,
    createBusinessSurroundings,
    createGroceryGround,
    createGrocerySurroundings,
    createPharmacyGround,
    createPharmacySurroundings,
    createLitterBin,
} from '#/scene/scenery/localBusinessSite';
import { createPharmacyBuilding } from '#/scene/scenery/pharmacyBuilding';
import { createRestaurantBuilding } from '#/scene/scenery/restaurantBuilding';
import { createShopRow } from '#/scene/scenery/shopRowBuilding';
import {
    BUSINESS_SITES,
    type LocalBusinessKind,
    GROCERY_DOCK_X,
} from '#/scenery/localBusinessLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Five small single-storey businesses on their sites. They share materials,
 * windows, and signs, and every building has a module of its own.
 */

type Parts = readonly BufferGeometry[];

const {
    sceneryBrick: BRICK,
    sceneryBrickPale: BRICK_PALE,
    sceneryCanvasGreen: CANVAS_GREEN,
    sceneryCanvasRed: CANVAS_RED,
} = sceneColors;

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

    return mergeModelParts([
        ...ground,
        assembleModel([...surroundings, ...building]),
    ]);
}

/**
 * Creates a grocery store of brick with a wooden gable at each entrance, produce
 * before its windows, and deliveries at a gate behind it.
 */
export function createGroceryStore(variant: number): BufferGeometry {
    const style: GroceryStyle = [
        { canvas: CANVAS_GREEN, name: 'GROCERY', wall: BRICK },
        { canvas: CANVAS_RED, name: 'MARKET', wall: BRICK_PALE },
    ][variant];
    const { building: area } = BUSINESS_SITES['grocery-store'];

    return createBusiness(
        'grocery-store',
        [
            ...createGroceryBuilding(style),
            ...[-3.47, -2.65, -1.83].flatMap((standX, index) =>
                createProduceStand(standX, area.front, index * 2),
            ),
            ...createChalkboard(-0.06, area.front - 0.28),
            ...createGroceryLoadingDock(GROCERY_DOCK_X, area.back),
            ...createCartShelter(area.right, 0),
            ...createFlowerStand(area.right, -0.94),
            createLitterBin(area.right + 0.12, 0.5),
        ],
        true,
    );
}

/** Creates a small pharmacy of pale brick with a green cross at its corner. */
export function createPharmacy(variant: number): BufferGeometry {
    return createBusiness('pharmacy', createPharmacyBuilding(variant));
}

/** Creates a family diner or a grill house under a steep roof. */
export function createFamilyRestaurant(variant: number): BufferGeometry {
    return createBusiness(
        'family-restaurant',
        createRestaurantBuilding(variant),
        variant === 0,
    );
}

/** Creates a hardware store with a timber yard, or a barn for farmers. */
export function createHardwareStore(variant: number): BufferGeometry {
    return variant === 1
        ? createFarmSupplySite(createFarmBuilding())
        : createBusiness('hardware-store', createHardwareBuilding());
}

/** Creates four narrow shops with separate fronts under one roof. */
export function createLocalShops(variant: number): BufferGeometry {
    return createBusiness('local-shops', createShopRow(variant));
}
