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

/**
 * Validates the buildings and surroundings of a map file.
 *
 * Files of earlier versions have none. An object without a variant uses the
 * first one. Overlaps with roads are not checked, because the player can build
 * a road through the scenery.
 */
export function parseScenery(value: unknown): readonly SceneryObject[] {
    if (value === undefined) return [];

    const scenery: readonly SceneryObject[] = requireList(value, 'scenery').map(
        (candidate, index) => {
            const field: string = `scenery[${index}]`;
            const object = requireRecord(candidate, field);
            const kind: SceneryKind = requireOption(
                object.kind,
                KINDS,
                `${field}.kind`,
            );

            return {
                id: requireString(object.id, `${field}.id`),
                kind,
                ...parsePose(object, field),
                variant: parseVariant(object.variant, kind, `${field}.variant`),
            };
        },
    );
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
