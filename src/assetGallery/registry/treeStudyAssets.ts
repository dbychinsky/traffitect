import type { Asset } from '#/assetGallery/registry/assetTypes';
import {
    getTreeStudyModel,
    TREE_STUDIES,
    TREE_STUDY_TONES,
    type TreeStudy,
} from '#/scene/scenery/trees/treeStudies';

const NAMES: Readonly<Record<TreeStudy, string>> = {
    airy: 'Tree study C: airy layers',
    balanced: 'Tree study B: fine leaves',
    volume: 'Tree study A: soft volumes',
};

/**
 * Shows drafts of one deciduous tree side by side. No map uses them. After a
 * choice, the other ones and this file can be removed.
 */
export const treeStudyAssets: readonly Asset[] = TREE_STUDIES.map(
    (study): Asset => ({
        id: `tree-study-${study}`,
        levels: [0, 1, 2],
        model: {
            getFoliage: (tone) => {
                const { foliage, foliageMaterial } = getTreeStudyModel(
                    study,
                    tone,
                );

                return { material: foliageMaterial, model: foliage };
            },
            getModel: (tone) => getTreeStudyModel(study, tone).wood,
            kind: 'lod',
        },
        name: NAMES[study],
        subcategory: 'nature-studies',
        variantCount: TREE_STUDY_TONES,
    }),
);
