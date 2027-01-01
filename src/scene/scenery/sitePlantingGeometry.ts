import type { BufferGeometry } from 'three';
import {
    createBush,
    createHedge,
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

/** Creates the beds, hedges, shrubs, and young trees of a site. */
export function createSitePlanting({
    beds,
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
        ...trees.flatMap(({ look, x, z }) =>
            createTree(x, z, (look % 3) as 0 | 1 | 2),
        ),
    ];
}
