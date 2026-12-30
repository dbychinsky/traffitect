import { PAINT_NAMES } from '#/assetGallery/registry/vehicleAssets';
import { vehiclePaintColors } from '#/shared/theme/colors';
import { describe, expect, it } from 'vitest';
import { isAssetGalleryPath } from '#/assetGallery/assetGalleryRoute';
import {
    ASSETS,
    findAssets,
    getAssetCategory,
} from '#/assetGallery/registry/assetRegistry';
import { ASSET_CATEGORIES } from '#/assetGallery/registry/assetTypes';
import { createPavementWord } from '#/assetGallery/registry/roadSamples';
import { SUPPORTED_PAVEMENT_WORD_TEMPLATE_IDS } from '#/roads/markings/pavementMarkingCatalog';
import {
    createPavementWordPlacementContext,
    resolvePavementWordPlacements,
} from '#/roads/markings/pavementWordPlacement';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { parseRoadNetworkJson } from '#/persistence/roadNetworkFile';

describe('asset registry', () => {
    it('gives every asset a unique id and a name', () => {
        expect(new Set(ASSETS.map(({ id }) => id)).size).toBe(ASSETS.length);
        expect(new Set(ASSETS.map(({ name }) => name)).size).toBe(
            ASSETS.length,
        );
    });

    it('has no empty categories', () => {
        for (const { id, subcategories } of ASSET_CATEGORIES) {
            expect(findAssets(id)).not.toHaveLength(0);
            for (const subcategory of subcategories) {
                expect(findAssets(subcategory.id)).not.toHaveLength(0);
                expect(getAssetCategory(subcategory.id).id).toBe(id);
            }
        }
    });

    it('finds all searched words in any order and case', () => {
        expect(
            findAssets('all', ' STATION fire').map(({ name }) => name),
        ).toEqual(['Small fire station', 'Fire station']);
        expect(findAssets('vehicles', 'fire')).toEqual([]);
        expect(findAssets('all', '')).toHaveLength(ASSETS.length);
    });

    it('provides a drawable geometry for every offered level', () => {
        for (const { levels, model, variantCount = 1 } of ASSETS) {
            if (model.kind !== 'lod') continue;
            for (let variant = 0; variant < variantCount; variant += 1) {
                for (const level of levels) {
                    expect(
                        model
                            .getModel(variant)
                            .levels[level].getAttribute('position').count,
                    ).toBeGreaterThan(0);
                }
            }
        }
    });

    it('creates a valid network for every road sample', () => {
        for (const { model } of ASSETS) {
            if (model.kind !== 'road' && model.kind !== 'roadside') continue;
            const network = model.createNetwork();

            expect(network.segments).not.toHaveLength(0);
            // The parser rejects an invalid network.
            const parsed = parseRoadNetworkJson(JSON.stringify(network), {
                allowAsymmetricProfiles: true,
            });
            expect(parsed).toMatchObject(network);
        }
    });

    it.each(SUPPORTED_PAVEMENT_WORD_TEMPLATE_IDS)(
        'shows the pavement word %s where the game accepts it',
        (templateId) => {
            const network = createPavementWord(templateId);
            const placements = resolvePavementWordPlacements(
                createPavementWordPlacementContext(
                    network,
                    createRoadRenderLayout(network),
                    DEFAULT_ROAD_MARKING_STANDARD,
                    [],
                ),
            );

            expect(placements).toHaveLength(1);
        },
    );
});

describe('asset gallery route', () => {
    it('accepts only the address of the gallery', () => {
        expect(isAssetGalleryPath('/assets')).toBe(true);
        expect(isAssetGalleryPath('/assets/')).toBe(true);
        expect(isAssetGalleryPath('/')).toBe(false);
        expect(isAssetGalleryPath('/assets/index.js')).toBe(false);
        expect(
            isAssetGalleryPath('/traffitect/assets', '/traffitect/assets'),
        ).toBe(true);
    });

    it('names every paint of the vehicle palette', () => {
        expect(PAINT_NAMES).toHaveLength(vehiclePaintColors.length);
        expect(new Set(PAINT_NAMES).size).toBe(PAINT_NAMES.length);
    });
});
