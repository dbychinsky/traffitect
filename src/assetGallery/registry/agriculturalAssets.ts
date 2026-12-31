import type { Asset } from '#/assetGallery/registry/assetTypes';
import {
    getAgriculturalModel,
    type AgriculturalEquipment,
} from '#/scene/scenery/agriculturalEquipment';

const equipment: readonly (readonly [AgriculturalEquipment, string])[] = [
    ['tractor', 'Compact tractor'],
    ['seeder', 'Seeder'],
    ['trailer', 'Agricultural trailer'],
    ['cultivator', 'Cultivator'],
];

/** Reuses the same models displayed at Farm Supply. */
export const agriculturalAssets: readonly Asset[] = equipment.map(([kind, name]) => ({
    id: `agricultural-${kind}`,
    levels: [0, 1, 2],
    model: { kind: 'lod', getModel: () => getAgriculturalModel(kind) },
    name,
    subcategory: 'agriculture-equipment',
}));
