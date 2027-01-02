import type { BufferGeometry } from 'three';
import { block, cylinder } from '#/scene/models/modelParts';
import { flat } from '#/scene/scenery/groundGeometry';
import {
    createGroceryEntranceYard,
    createGroceryPallets,
    createGroceryPlaza,
    createGroceryWasteYard,
    createParkingLamp,
} from '#/scene/scenery/groceryStoreYard';
import {
    createArrow,
    createNoParkingZone,
    createWheelchairSymbol,
} from '#/scene/scenery/parkingMarkings';
import {
    createBrickPaving,
    createRaisedPaving,
} from '#/scene/scenery/plazaPaving';
import type { SiteArea } from '#/scenery/siteArea';
import { createLamp } from '#/scene/scenery/shoppingCenterGeometry';
import {
    createSiteAsphalt,
    createSiteCurbs,
} from '#/scene/scenery/siteGroundGeometry';
import { createSitePlanting } from '#/scene/scenery/sitePlantingGeometry';
import {
    getBusinessGround,
    getGroceryGround,
    getPharmacyGround,
    WASTE_ENCLOSURE_WIDTH,
    type BusinessGround,
} from '#/scenery/localBusinessGround';
import {
    BUSINESS_SPACE_DEPTH,
    BUSINESS_SPACE_WIDTH,
    GROCERY_DOCK_X,
    GROCERY_REAR_DOOR_X,
    GROCERY_REAR_PARKING_FRONT,
    GROCERY_REAR_WALK,
    GROCERY_WASTE_YARD,
    PHARMACY_AISLE_Z,
    type BusinessArea,
    type BusinessSite,
    type BusinessSpace,
} from '#/scenery/localBusinessLayout';
import {
    getBusinessPlanting,
    getGroceryPlanting,
    getPharmacyPlanting,
} from '#/scenery/sitePlanting';
import { sceneColors } from '#/shared/theme/colors';

/* The ground around a small business: parking, walks, curbs, and yard. */

type Parts = readonly BufferGeometry[];

const {
    depotRoof: CONTAINER,
    foliageTrunk: WOOD,
    sceneryFrame: DARK,
    roadMarking: LINE,
    sceneryAccessibleParking: ACCESSIBLE,
    sceneryConcrete: CONCRETE,
    scenerySoil: CRATE,
    sceneryWoodDark: FENCE,
} = sceneColors;

/** Middle of the beds and benches beside the driveway of the grocery store. */
const GROCERY_PLAZA_X: number = 1.3;
/** Width of the brick before a door. */
const DOOR_MAT_WIDTH: number = 0.68;
const PHARMACY_CROSSWALK_STRIPE_COUNT: number = 5;
const PHARMACY_CROSSWALK_STRIPE_SPACING: number = 0.17;

/** Creates the side approach and the two rows behind the grocery store. */
export function createGroceryGround(site: BusinessSite): Parts {
    const ground: BusinessGround = getGroceryGround(site);
    const { front } = ground.path;
    return [
        ...createSiteAsphalt(ground),
        ...[
            ground.walkway,
            ground.sideWalkway,
            { ...GROCERY_REAR_WALK, right: site.building.right },
            ground.path,
        ].flatMap(createRaisedPaving),
        ...createArrow([site.aisleX - 0.3, front + 0.5], [0, 1]),
        ...createArrow([site.aisleX + 0.3, front + 0.5], [0, -1]),
        flat(LINE, [0.5, 0.06], [site.aisleX + 0.3, front + 0.2], 'detail'),
        ...([-1, 1] as const).flatMap((side) =>
            createGroceryRow(
                site.spaces.filter((space) => space.side === side),
            ),
        ),
    ];
}

function createGroceryRow(row: readonly BusinessSpace[]): Parts {
    const first = row[0];
    if (first === undefined) return [];
    const left: number = first.x - BUSINESS_SPACE_WIDTH / 2;
    const width: number = row.length * BUSINESS_SPACE_WIDTH;
    return [
        ...Array.from({ length: row.length + 1 }, (_, index) =>
            flat(
                LINE,
                [0.035, BUSINESS_SPACE_DEPTH],
                [left + index * BUSINESS_SPACE_WIDTH, first.z],
                'detail',
            ),
        ),
        // Only the row behind the store has no curb at the head of its spaces.
        ...(first.side === -1
            ? [
                  flat(
                      LINE,
                      [width + 0.035, 0.035],
                      [left + width / 2, first.z - BUSINESS_SPACE_DEPTH / 2],
                      'detail',
                  ),
              ]
            : []),
        ...row
            .filter(({ isAccessible }) => isAccessible)
            .flatMap(({ x, z }) => [
                flat(
                    ACCESSIBLE,
                    [BUSINESS_SPACE_WIDTH - 0.08, BUSINESS_SPACE_DEPTH - 0.04],
                    [x, z],
                    'water',
                ),
                ...createWheelchairSymbol(x, z),
            ]),
    ];
}

/** Provides curbs, lamps, and a yellow loading zone. */
export function createGrocerySurroundings(site: BusinessSite): Parts {
    const ground: BusinessGround = getGroceryGround(site);

    return [
        ...createSiteCurbs(ground),
        ...createSitePlanting(
            getGroceryPlanting(ground, site.centerZ ?? 0, site.depth),
        ),
        ...createParkingLamp(1.42, 3.5),
        ...createParkingLamp(1.12, 5.12),
        ...createNoParkingZone(
            [GROCERY_DOCK_X + 0.15, site.building.back + 0.96],
            [1.8, 0.86],
            9,
        ),
        ...site.spaces.map(({ x, z, side }) =>
            block(
                CONCRETE,
                [0.32, 0.05, 0.05],
                [x, 0.045, z + side * (BUSINESS_SPACE_DEPTH / 2 - 0.06)],
            ),
        ),
        ...createGroceryWasteYard(GROCERY_WASTE_YARD),
        ...createGroceryPallets(-1.92, site.building.back + 0.24),
        ...createGroceryPlaza(GROCERY_PLAZA_X),
        ...createGroceryEntranceYard(
            GROCERY_REAR_DOOR_X,
            GROCERY_REAR_WALK,
            GROCERY_REAR_PARKING_FRONT + 0.05,
        ),
    ];
}

/**
 * Creates the asphalt with its markings and the walks. They are not part of the
 * shaded model, so a walk is as light as the footpath that it continues.
 */
export function createBusinessGround(
    site: BusinessSite,
    isDiner: boolean = false,
): Parts {
    const { aisleX, pathX, spaces } = site;
    const ground: BusinessGround = getBusinessGround(site, isDiner);
    const { path, sideWalkway, walkway } = ground;
    const { front } = path;

    return [
        ...createSiteAsphalt(ground),
        ...[walkway, sideWalkway, path].flatMap(createRaisedPaving),
        ...createBrickPaving({
            back: walkway.back,
            front: walkway.front,
            left: pathX - DOOR_MAT_WIDTH / 2,
            right: pathX + DOOR_MAT_WIDTH / 2,
        }),
        // One lane leads in, and one leads out.
        flat(LINE, [0.5, 0.06], [aisleX + 0.31, front + 0.2], 'detail'),
        ...createArrow([aisleX - 0.31, front + 0.5], [0, 1]),
        ...createArrow([aisleX + 0.31, front + 0.5], [0, -1]),
        ...([-1, 1] as const).flatMap((side) =>
            createRowMarkings(spaces.filter((space) => space.side === side)),
        ),
    ];
}

/** Creates parking marks and a direct pedestrian walk before the pharmacy. */
export function createPharmacyGround(site: BusinessSite): Parts {
    const ground = getPharmacyGround(site);

    return [
        ...createSiteAsphalt(ground),
        ...createRaisedPaving(ground.walkway),
        ...createPharmacyCrosswalk(ground.path),
        ...createBrickPaving({
            back: ground.walkway.back,
            front: ground.walkway.front,
            left: site.pathX - DOOR_MAT_WIDTH / 2,
            right: site.pathX + DOOR_MAT_WIDTH / 2,
        }),
        ...createArrow([site.aisleX - 0.28, PHARMACY_AISLE_Z], [0, 1]),
        ...createArrow([site.aisleX + 0.28, PHARMACY_AISLE_Z], [0, -1]),
        ...site.spaces.flatMap(createPharmacySpaceMarkings),
    ];
}

function createPharmacyCrosswalk(path: SiteArea): Parts {
    const centerX: number = (path.left + path.right) / 2;
    const firstZ: number = PHARMACY_AISLE_Z + 0.35;

    return Array.from({ length: PHARMACY_CROSSWALK_STRIPE_COUNT }, (_, index) =>
        flat(
            LINE,
            [path.right - path.left - 0.08, 0.055],
            [centerX, firstZ + index * PHARMACY_CROSSWALK_STRIPE_SPACING],
            'detail',
        ),
    );
}

/** Creates curbs and wheel stops around the pharmacy's front lot. */
export function createPharmacySurroundings(site: BusinessSite): Parts {
    return [
        ...createSiteCurbs(getPharmacyGround(site)),
        ...createSitePlanting(getPharmacyPlanting()),
        ...site.spaces.map(({ x, z }) =>
            block(
                CONCRETE,
                [0.32, 0.05, 0.05],
                [x, 0.045, z + BUSINESS_SPACE_DEPTH / 2 - 0.06],
            ),
        ),
    ];
}

function createPharmacySpaceMarkings({
    isAccessible,
    x,
    z,
}: BusinessSpace): Parts {
    return [
        ...[-1, 1].map((side) =>
            flat(
                LINE,
                [0.035, BUSINESS_SPACE_DEPTH],
                [x + (side * BUSINESS_SPACE_WIDTH) / 2, z],
                'detail',
            ),
        ),
        ...(isAccessible
            ? [
                  flat(
                      ACCESSIBLE,
                      [
                          BUSINESS_SPACE_WIDTH - 0.08,
                          BUSINESS_SPACE_DEPTH - 0.04,
                      ],
                      [x, z],
                      'water',
                  ),
                  ...createWheelchairSymbol(0, 0).map((part) =>
                      part.rotateY(Math.PI).translate(x, 0, z),
                  ),
              ]
            : []),
    ];
}

function createRowMarkings(row: readonly BusinessSpace[]): Parts {
    if (row.length === 0) return [];
    const first: number = row[0].z - BUSINESS_SPACE_WIDTH / 2;

    return [
        ...Array.from({ length: row.length + 1 }, (_, index) =>
            flat(
                LINE,
                [BUSINESS_SPACE_DEPTH, 0.035],
                [row[0].x, first + index * BUSINESS_SPACE_WIDTH],
                'detail',
            ),
        ),
        ...row
            .filter(({ isAccessible }) => isAccessible)
            .flatMap(({ side, x, z }) => [
                flat(
                    ACCESSIBLE,
                    [BUSINESS_SPACE_DEPTH - 0.04, BUSINESS_SPACE_WIDTH - 0.08],
                    [x, z],
                    'water',
                ),
                // Drivers read the sign from the aisle.
                ...createWheelchairSymbol(0, 0).map((part) =>
                    part.rotateY(side === 1 ? Math.PI : 0).translate(x, 0, z),
                ),
            ]),
    ];
}

/** Creates the curbs, the wheel stops, the yard, and the planting of a site. */
export function createBusinessSurroundings(
    site: BusinessSite,
    isDiner: boolean = false,
): Parts {
    const { aisleX, spaces } = site;
    const ground: BusinessGround = getBusinessGround(site, isDiner);

    return [
        ...createSiteCurbs(ground),
        ...spaces.map(({ side, x, z }) =>
            block(
                CONCRETE,
                [0.05, 0.05, 0.32],
                [x + side * (BUSINESS_SPACE_DEPTH / 2 - 0.06), 0.045, z],
            ),
        ),
        ...(site.isDeadEnd
            ? []
            : createLamp(aisleX, site.depth / 2 - 0.18, 0.86)),
        ...createWasteEnclosure(ground.wasteEnclosure),
        ...createSitePlanting(getBusinessPlanting(site, ground)),
    ];
}

/** Creates a container and boxes behind a wooden fence. */
function createWasteEnclosure({
    back,
    front,
    left,
    right,
}: BusinessArea): Parts {
    const x: number = (left + right) / 2;
    const z: number = (front + back) / 2;

    return [
        block(CONCRETE, [WASTE_ENCLOSURE_WIDTH, 0.03, 0.42], [x, 0.03, z]),
        ...[-1, 1].map((side) =>
            block(FENCE, [0.04, 0.3, 0.42], [x + side * 0.38, 0.18, z]),
        ),
        block(FENCE, [WASTE_ENCLOSURE_WIDTH, 0.3, 0.04], [x, 0.18, z + 0.19]),
        block(CONTAINER, [0.36, 0.18, 0.26], [x - 0.14, 0.14, z]),
        block(DARK, [0.38, 0.03, 0.28], [x - 0.14, 0.24, z]),
        block(CRATE, [0.17, 0.13, 0.17], [x + 0.22, 0.11, z]),
        block(WOOD, [0.13, 0.08, 0.13], [x + 0.22, 0.21, z]),
    ];
}

/** Creates a round litter bin beside a door. */
export function createLitterBin(x: number, z: number): BufferGeometry {
    return cylinder(DARK, 0.04, 0.13, [x, 0.125, z], 8, 'y');
}
