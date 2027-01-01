import {
    ASSET_CATEGORIES,
    type Asset,
    type AssetCategory,
    type AssetCategoryId,
    type AssetSubcategoryId,
} from '#/assetGallery/registry/assetTypes';
import { roadAssets } from '#/assetGallery/registry/roadAssets';
import { treeStudyAssets } from '#/assetGallery/registry/treeStudyAssets';
import { sceneryAssets } from '#/assetGallery/registry/sceneryAssets';
import { trafficControlAssets } from '#/assetGallery/registry/trafficControlAssets';
import { vehicleAssets } from '#/assetGallery/registry/vehicleAssets';
import { agriculturalAssets } from '#/assetGallery/registry/agriculturalAssets';

/** Selects everything, one category, or one of its parts. */
export type AssetFilter = 'all' | AssetCategoryId | AssetSubcategoryId;

const SUBCATEGORY_ORDER: readonly AssetSubcategoryId[] =
    ASSET_CATEGORIES.flatMap(({ subcategories }) =>
        subcategories.map(({ id }) => id),
    );

/** Contains every model of the gallery in the order of the navigation. */
export const ASSETS: readonly Asset[] = [
    ...agriculturalAssets,
    ...vehicleAssets,
    ...sceneryAssets,
    ...treeStudyAssets,
    ...roadAssets,
    ...trafficControlAssets,
].sort(
    (first, second) =>
        SUBCATEGORY_ORDER.indexOf(first.subcategory) -
        SUBCATEGORY_ORDER.indexOf(second.subcategory),
);

/** Returns the assets of a filter whose name contains every searched word. */
export function findAssets(
    filter: AssetFilter,
    search: string = '',
): readonly Asset[] {
    const words: readonly string[] = search
        .toLowerCase()
        .split(/\s+/)
        .filter((word) => word !== '');

    return ASSETS.filter(
        ({ name, subcategory }) =>
            (filter === 'all' ||
                filter === subcategory ||
                filter === getAssetCategory(subcategory).id) &&
            words.every((word) => name.toLowerCase().includes(word)),
    );
}

/** Returns the category that contains a subcategory. */
export function getAssetCategory(
    subcategoryId: AssetSubcategoryId,
): AssetCategory {
    const category: AssetCategory | undefined = ASSET_CATEGORIES.find(
        ({ subcategories }) =>
            subcategories.some(({ id }) => id === subcategoryId),
    );
    if (category === undefined) throw new Error('Unknown asset category.');

    return category;
}
