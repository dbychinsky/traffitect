import type { BufferGeometry } from 'three';
import { assembleModel, block } from '#/scene/models/modelParts';
import { createFarmExhibition } from '#/scene/scenery/farmSupplyExhibition';
import { createFarmYard } from '#/scene/scenery/farmSupplyYard';
import { flat } from '#/scene/scenery/groundGeometry';
import {
    createArrow,
    createWheelchairSymbol,
} from '#/scene/scenery/parkingMarkings';
import {
    createSiteAsphalt,
    createSiteCurbs,
} from '#/scene/scenery/siteGroundGeometry';
import { BUSINESS_SPACE_DEPTH } from '#/scenery/localBusinessLayout';
import { FARM_SPACE_WIDTH, FARM_SUPPLY_SITE } from '#/scenery/farmSupplyLayout';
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
    ]);
}

function createFarmGround(): Parts {
    const site = FARM_SUPPLY_SITE;
    const row = site.spaces;
    const start = row[0].x - FARM_SPACE_WIDTH / 2;
    return [
        ...createSiteAsphalt(FARM_SUPPLY_GROUND),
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
