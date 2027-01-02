import type { BufferGeometry } from 'three';
import { assembleModel, block, cylinder } from '#/scene/models/modelParts';
import { createFarmExhibition } from '#/scene/scenery/farmSupplyExhibition';
import { createFarmYard } from '#/scene/scenery/farmSupplyYard';
import { flat } from '#/scene/scenery/groundGeometry';
import {
    createArrow,
    createWheelchairSymbol,
} from '#/scene/scenery/parkingMarkings';
import { createPottedPlant } from '#/scene/scenery/plants/plantGeometry';
import {
    createSiteAsphalt,
    createSiteCurbs,
} from '#/scene/scenery/siteGroundGeometry';
import {
    BUSINESS_SPACE_DEPTH,
    type BusinessArea,
} from '#/scenery/localBusinessLayout';
import {
    FARM_DISPLAY_AREA,
    FARM_SPACE_WIDTH,
    FARM_STORAGE_AREA,
    FARM_SUPPLY_SITE,
} from '#/scenery/farmSupplyLayout';
import { FARM_SUPPLY_GROUND } from '#/scenery/siteGround';
import { sceneColors } from '#/shared/theme/colors';

type Parts = readonly BufferGeometry[];

/** Combines the retained store architecture with the Farm Supply site. */
export function createFarmSupplySite(building: Parts): BufferGeometry {
    return assembleModel([
        ...createFarmGround(),
        ...createFarmSurroundings(),
        ...building,
        ...createFarmExhibition(),
        ...createFarmYard(),
        ...createFarmPlanters(),
    ]);
}

function createFarmGround(): Parts {
    const site = FARM_SUPPLY_SITE;
    const row = site.spaces;
    const start = row[0].x - FARM_SPACE_WIDTH / 2;
    return [
        ...createSiteAsphalt(FARM_SUPPLY_GROUND),
        ...createFarmZones(),
        ...Array.from({ length: row.length + 1 }, (_, index) =>
            flat(
                sceneColors.roadMarking,
                [0.035, BUSINESS_SPACE_DEPTH],
                [start + index * FARM_SPACE_WIDTH, row[0].z],
                'detail',
            ),
        ),
        ...row
            .filter(({ isAccessible }) => isAccessible)
            .flatMap(({ x, z }) => [
                flat(
                    sceneColors.sceneryAccessibleParking,
                    [FARM_SPACE_WIDTH - 0.08, BUSINESS_SPACE_DEPTH - 0.04],
                    [x, z],
                    'water',
                ),
                ...createWheelchairSymbol(x, z),
            ]),
        ...createArrow([site.aisleX - 0.3, -2.35], [0, 1]),
        ...createArrow([site.aisleX + 0.3, -2.35], [0, -1]),
    ];
}

/** Separates machines on sale and storage from the asphalt for vehicles. */
function createFarmZones(): Parts {
    const createZone = (
        surface: string,
        edge: string,
        { back, front, left, right }: BusinessArea,
    ): Parts => {
        const size = [right - left, back - front] as const;
        const center = [(left + right) / 2, (front + back) / 2] as const;

        return [
            flat(edge, [size[0], size[1]], center, 'water'),
            flat(surface, [size[0] - 0.09, size[1] - 0.09], center, 'detail'),
        ];
    };

    return [
        ...createZone(
            sceneColors.sceneryWalk,
            sceneColors.sceneryCropGold,
            FARM_DISPLAY_AREA,
        ),
        ...createZone(
            sceneColors.sceneryWalkShade,
            sceneColors.sceneryConcrete,
            FARM_STORAGE_AREA,
        ),
    ];
}

/** Creates half barrels with flowers at the edge of the machines on sale. */
function createFarmPlanters(): Parts {
    const { front, left, right } = FARM_DISPLAY_AREA;

    return [left + 0.14, (left + right) / 2, right - 0.16].flatMap(
        (x, index) => [
            cylinder(
                sceneColors.sceneryWood,
                0.085,
                0.11,
                [x, 0.075, front - 0.02],
                10,
                'y',
                0.1,
            ),
            cylinder(
                sceneColors.sceneryFrame,
                0.1,
                0.014,
                [x, 0.1, front - 0.02],
                10,
                'y',
            ),
            ...createPottedPlant(
                [x, 0.18, front - 0.02],
                [0.22, 0.13, 0.2],
                sceneColors.leafShrub,
                index === 1
                    ? sceneColors.blossomPink
                    : sceneColors.blossomCream,
            ),
        ],
    );
}

function createFarmSurroundings(): Parts {
    const site = FARM_SUPPLY_SITE;
    return [
        flat(
            sceneColors.sceneryConcrete,
            [site.building.right - site.building.left, 0.35],
            [
                (site.building.left + site.building.right) / 2,
                site.building.front - 0.175,
            ],
            'water',
        ),
        ...createSiteCurbs(FARM_SUPPLY_GROUND),
        ...site.spaces.map(({ x, z }) =>
            block(
                sceneColors.sceneryConcrete,
                [0.32, 0.05, 0.05],
                [x, 0.045, z + 0.41],
            ),
        ),
    ];
}
