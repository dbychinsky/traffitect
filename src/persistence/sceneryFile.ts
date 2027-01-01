import {
    parsePose,
    requireList,
    requireOption,
    requireUnique,
} from '#/persistence/mapObjectFile';
import {
    requireFiniteNumber,
    requireRecord,
    requireString,
} from '#/persistence/roadNetworkFile';
import {
    SCENERY_KINDS,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';

const KINDS: readonly SceneryKind[] = Object.keys(
    SCENERY_KINDS,
) as SceneryKind[];

/** Kinds that the game had earlier. Saved maps can still contain them. */
const REMOVED_KINDS: ReadonlySet<unknown> = new Set([
    'ambulance-station',
    'bench',
    'bungalow',
    'church',
    'city-hall',
    'cottage',
    'creek',
    'diner',
    'factory',
    'family-house',
    'field',
    'fire-station',
    'flower-bed',
    'gas-station',
    'home-driveway',
    'house-yard',
    'park',
    'parking-entrance',
    'parking-lot',
    'school',
    'shop',
    'shop-forecourt',
    'shop-row',
    'sports-field',
    'storage-tanks',
    'storage-yard',
    'supermarket',
    'town-hall',
    'warehouse',
    'water-tower',
]);

/**
 * Validates the buildings and surroundings of a map file.
 *
 * Files of earlier versions have none. An object without a variant uses the
 * first one. Objects of removed kinds are left out. Overlaps with roads are not checked, because the player can build
 * a road through the scenery.
 */
export function parseScenery(value: unknown): readonly SceneryObject[] {
    if (value === undefined) return [];

    const scenery: readonly SceneryObject[] = requireList(
        value,
        'scenery',
    ).flatMap((candidate, index) => {
        const field: string = `scenery[${index}]`;
        const object = requireRecord(candidate, field);
        if (REMOVED_KINDS.has(object.kind)) return [];

        const kind: SceneryKind = requireOption(
            object.kind,
            KINDS,
            `${field}.kind`,
        );

        return [
            {
                id: requireString(object.id, `${field}.id`),
                kind,
                ...parsePose(object, field),
                variant: parseVariant(object.variant, kind, `${field}.variant`),
            },
        ];
    });
    requireUnique(
        scenery.map(({ id }) => id),
        'scenery must have unique ids.',
    );

    return scenery;
}

function parseVariant(
    value: unknown,
    kind: SceneryKind,
    field: string,
): number {
    if (value === undefined) return 0;

    const variant: number = requireFiniteNumber(value, field);
    const { variantCount } = SCENERY_KINDS[kind];
    if (!Number.isInteger(variant) || variant < 0 || variant >= variantCount) {
        throw new Error(
            `${field} must be an integer from 0 to ${variantCount - 1}.`,
        );
    }

    return variant;
}
