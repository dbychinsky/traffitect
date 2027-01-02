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
import { sceneryAssets } from '#/assetGallery/registry/sceneryAssets';
import { SCENERY_KINDS, type SceneryKind } from '#/scenery/scenery';
import {
    getSceneryModel,
    getSceneryAsphaltModel,
    getSceneryScale,
} from '#/scene/scenery/sceneryGeometry';
import { SCENARIOS } from '#/gameplay/scenarios';
import type { LodModel } from '#/scene/lod/lodModel';
import { resolveLandscape } from '#/scenery/landscape';
import {
    getSceneryFlagMount,
    getSceneryFlagpole,
} from '#/scene/scenery/sceneryFlag';
import { getAgriculturalModel } from '#/scene/scenery/agriculturalEquipment';

describe('asset registry', () => {
    it('offers the four reusable agricultural models and Farm Supply', () => {
        expect(findAssets('agriculture').map(({ name }) => name)).toEqual([
            'Compact tractor',
            'Seeder',
            'Agricultural trailer',
            'Cultivator',
        ]);
        const tractor = findAssets('agriculture', 'tractor')[0];
        expect(tractor.model.kind).toBe('lod');
        if (tractor.model.kind !== 'lod')
            throw new Error('Expected LOD model.');
        expect(tractor.model.getModel(0)).toBe(getAgriculturalModel('tractor'));
        const farm = findAssets('buildings-commercial', 'farm supply')[0];
        expect(farm.model.kind).toBe('lod');
        if (farm.model.kind !== 'lod')
            throw new Error('Expected Farm Supply model.');
        expect(farm.model.getModel(0)).toBe(
            getSceneryModel('hardware-store', 1),
        );
    });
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
            findAssets('all', ' STORE hardware').map(({ name }) => name),
        ).toEqual(['Hardware store']);
        expect(findAssets('vehicles', 'station')).toEqual([]);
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
    }, 10_000);

    it('shows each detached house on a card of its own', () => {
        const houses = findAssets('buildings-residential');

        expect(houses).toHaveLength(
            SCENERY_KINDS['detached-house'].variantCount,
        );
        const models = houses.map(({ model }) =>
            model.kind === 'lod' ? model.getModel(0) : null,
        );
        expect(new Set(models).size).toBe(houses.length);
    });

    it('shows exactly the scenery that stands on the bundled maps', () => {
        const placed: Set<LodModel> = new Set();
        for (const { initialNetwork, initialScenery } of SCENARIOS) {
            const ids = initialScenery.map(({ id }) => id);
            expect(new Set(ids).size).toBe(ids.length);
            // The plants and the lamps of a town are calculated.
            for (const { kind, variant } of resolveLandscape(
                initialScenery,
                initialNetwork,
            )) {
                placed.add(getSceneryModel(kind, variant));
            }
        }
        const shown: Set<LodModel> = new Set(
            sceneryAssets
                // A player builds the depots.
                .filter(({ id }) => id !== 'depot')
                .flatMap(({ model, variantCount = 1 }) =>
                    model.kind === 'lod' || model.kind === 'plant'
                        ? Array.from({ length: variantCount }, (_, index) =>
                              model.getModel(index),
                          )
                        : [],
                ),
        );
        const names: ReadonlyMap<LodModel, string> = new Map(
            (Object.keys(SCENERY_KINDS) as SceneryKind[]).flatMap((kind) =>
                Array.from(
                    { length: SCENERY_KINDS[kind].variantCount },
                    (_, variant) =>
                        [
                            getSceneryModel(kind, variant),
                            `${kind} ${variant}`,
                        ] as const,
                ),
            ),
        );
        const getNames = (models: ReadonlySet<LodModel>) =>
            [...models].map((model) => names.get(model)).sort();

        expect(getNames(shown)).toEqual(getNames(placed));
    }, 20_000);

    it('uses the scale, the asphalt, and the flag of the map', () => {
        for (const kind of Object.keys(SCENERY_KINDS) as SceneryKind[]) {
            // A kind has one card, or one card for each variant.
            const cards = sceneryAssets.filter(
                ({ id }) =>
                    id === `scenery-${kind}` ||
                    id.startsWith(`scenery-${kind}-`),
            );
            if (cards.length === 0) throw new Error(`No card for ${kind}.`);
            for (const { model, variantCount = 1 } of cards) {
                if (model.kind === 'plant') {
                    for (let index = 0; index < variantCount; index += 1) {
                        const variant: number =
                            index % SCENERY_KINDS[kind].variantCount;
                        expect(model.getModel(index)).toBe(
                            getSceneryModel(kind, variant),
                        );
                        expect(model.getScale(index)).toBe(
                            getSceneryScale(kind, variant),
                        );
                    }
                    continue;
                }
                if (model.kind !== 'lod')
                    throw new Error('Expected LOD model.');

                expect(model.flagpole ?? null).toEqual(
                    getSceneryFlagpole(kind),
                );
                if (model.flagpole) {
                    expect(model.flagMount).toBe(getSceneryFlagMount(kind));
                }
                for (let index = 0; index < variantCount; index += 1) {
                    const variant: number = Array.from(
                        { length: SCENERY_KINDS[kind].variantCount },
                        (_, candidate) => candidate,
                    ).findIndex(
                        (candidate) =>
                            getSceneryModel(kind, candidate) ===
                            model.getModel(index),
                    );
                    expect(variant).toBeGreaterThanOrEqual(0);
                    expect(model.getScale?.(index)).toBe(
                        getSceneryScale(kind, variant),
                    );
                    expect(model.getAsphaltModel?.(index)).toBe(
                        getSceneryAsphaltModel(kind, variant),
                    );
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
            const parsed = parseRoadNetworkJson(JSON.stringify(network));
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
