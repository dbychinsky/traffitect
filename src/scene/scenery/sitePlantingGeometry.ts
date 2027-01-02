import type { BufferGeometry } from 'three';
import { cylinder } from '#/scene/models/modelParts';
import {
    createBush,
    createHedge,
    createPottedPlant,
    createSpreadingTree,
    createTree,
} from '#/scene/scenery/plants/plantGeometry';
import { createPlantingBed } from '#/scene/scenery/siteGroundGeometry';
import type { SitePlanting } from '#/scenery/siteArea';
import { sceneColors } from '#/shared/theme/colors';

/** Few shrubs of a bed bloom, so the flowers stay an accent. */
const BLOSSOM_TONES: readonly (string | undefined)[] = [
    undefined,
    sceneColors.blossomPink,
    undefined,
    undefined,
    sceneColors.blossomCream,
];

/** Radius of the open soil around the trunk of a grown tree. */
const MULCH_RADIUS: number = 0.17;

/** Creates the beds, hedges, shrubs, and young trees of a site. */
export function createSitePlanting({
    beds,
    flowers = [],
    hedges,
    shrubs,
    trees,
}: SitePlanting): readonly BufferGeometry[] {
    return [
        ...beds.flatMap(createPlantingBed),
        ...hedges.flatMap((hedge) => createHedge(hedge)),
        ...shrubs.flatMap(({ look, x, z }) =>
            createBush(
                x,
                z,
                look,
                look % 3 === 2
                    ? sceneColors.leafShrubLight
                    : sceneColors.leafShrub,
                BLOSSOM_TONES[look % BLOSSOM_TONES.length],
            ),
        ),
        ...flowers.flatMap(({ look, x, z }) =>
            createPottedPlant(
                [x, 0.095, z],
                [0.16, 0.1, 0.15],
                sceneColors.leafShrub,
                look % 2 === 0
                    ? sceneColors.blossomPink
                    : sceneColors.blossomCream,
            ),
        ),
        ...trees.flatMap(({ isSpreading = false, look, size = 1, x, z }) =>
            isSpreading
                ? [
                      cylinder(
                          sceneColors.scenerySoil,
                          MULCH_RADIUS * size,
                          0.014,
                          [x, 0.007, z],
                          14,
                          'y',
                          MULCH_RADIUS * size - 0.02,
                      ),
                      ...createSpreadingTree(x, z, look, size),
                  ]
                : createTree(x, z, (look % 3) as 0 | 1 | 2),
        ),
    ];
}
