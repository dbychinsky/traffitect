import {
    requireFiniteNumber,
    requireRecord,
    requireString,
} from '#/persistence/roadNetworkFile';
import type { RoadServiceDepot } from '#/roadService/depot';

/**
 * Validates the depots of a map file.
 *
 * Files of earlier versions have none. Road access is not checked, because a
 * placed depot also stays on the map when its road is removed.
 */
export function parseDepots(value: unknown): readonly RoadServiceDepot[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new Error('depots must be a list.');

    const depots: readonly RoadServiceDepot[] = value.map(
        (candidate: unknown, index) => {
            const field: string = `depots[${index}]`;
            const depot = requireRecord(candidate, field);
            const position = requireRecord(depot.position, `${field}.position`);

            return {
                id: requireString(depot.id, `${field}.id`),
                position: {
                    x: requireFiniteNumber(position.x, `${field}.position.x`),
                    z: requireFiniteNumber(position.z, `${field}.position.z`),
                },
                rotationRadians: requireFiniteNumber(
                    depot.rotationRadians,
                    `${field}.rotationRadians`,
                ),
            };
        },
    );
    if (new Set(depots.map(({ id }) => id)).size !== depots.length) {
        throw new Error('depots must have unique ids.');
    }

    return depots;
}
