import {
    requireFiniteNumber,
    requireRecord,
} from '#/persistence/roadNetworkFile';
import type { MapPose } from '#/roadService/mapPose';

/**
 * Validates the position and rotation of an object on the map.
 */
export function parsePose(
    value: Record<string, unknown>,
    field: string,
): MapPose {
    const position = requireRecord(value.position, `${field}.position`);

    return {
        position: {
            x: requireFiniteNumber(position.x, `${field}.position.x`),
            z: requireFiniteNumber(position.z, `${field}.position.z`),
        },
        rotationRadians: requireFiniteNumber(
            value.rotationRadians,
            `${field}.rotationRadians`,
        ),
    };
}

/**
 * Requires a list.
 */
export function requireList(value: unknown, field: string): readonly unknown[] {
    if (!Array.isArray(value)) throw new Error(`${field} must be a list.`);

    return value;
}

/**
 * Requires one of the supported names and lists them in the error.
 */
export function requireOption<Option extends string>(
    value: unknown,
    options: readonly Option[],
    field: string,
): Option {
    const option: Option | undefined = options.find((item) => item === value);
    if (option === undefined) {
        throw new Error(`${field} must be one of: ${options.join(', ')}.`);
    }

    return option;
}

/**
 * Rejects a list with repeated values.
 */
export function requireUnique(
    values: readonly string[],
    message: string,
): void {
    if (new Set(values).size !== values.length) throw new Error(message);
}
