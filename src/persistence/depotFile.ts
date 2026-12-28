import {
    requireFiniteNumber,
    requireRecord,
    requireString,
} from '#/persistence/roadNetworkFile';
import {
    DEPOT_PARKING_SPACE_COUNT,
    type RoadServiceDepot,
} from '#/roadService/depot';
import type { MapPose } from '#/roadService/mapPose';
import {
    createStartingFleet,
    getParkingSpaceId,
    SERVICE_VEHICLE_KINDS,
    type ServiceVehicle,
} from '#/roadService/serviceVehicles';

/**
 * Validates the depots of a map file.
 *
 * Files of earlier versions have none. Road access is not checked, because a
 * placed depot also stays on the map when its road is removed.
 */
export function parseDepots(value: unknown): readonly RoadServiceDepot[] {
    if (value === undefined) return [];

    const depots: readonly RoadServiceDepot[] = requireList(
        value,
        'depots',
    ).map((candidate, index) => {
        const field: string = `depots[${index}]`;
        const depot = requireRecord(candidate, field);
        const id: string = requireString(depot.id, `${field}.id`);

        return {
            id,
            ...parsePose(depot, field),
            vehicles: parseVehicles(depot.vehicles, id, `${field}.vehicles`),
        };
    });
    requireUnique(
        depots.map(({ id }) => id),
        'depots must have unique ids.',
    );
    requireUnique(
        depots.flatMap(({ vehicles }) => vehicles.map(({ id }) => id)),
        'Service vehicles must have unique ids.',
    );

    return depots;
}

/** Depots saved before the fleet existed receive the starting fleet. */
function parseVehicles(
    value: unknown,
    depotId: string,
    listField: string,
): readonly ServiceVehicle[] {
    if (value === undefined) return createStartingFleet(depotId);

    const spaceIds: readonly string[] = Array.from(
        { length: DEPOT_PARKING_SPACE_COUNT },
        (_, index) => getParkingSpaceId(index),
    );
    const vehicles: readonly ServiceVehicle[] = requireList(
        value,
        listField,
    ).map((candidate, index) => {
        const field: string = `${listField}[${index}]`;
        const vehicle = requireRecord(candidate, field);
        if (vehicle.depotId !== depotId) {
            throw new Error(`${field}.depotId must be the id of its depot.`);
        }

        const fields = {
            depotId,
            id: requireString(vehicle.id, `${field}.id`),
            kind: requireOption(
                vehicle.kind,
                SERVICE_VEHICLE_KINDS,
                `${field}.kind`,
            ),
            parkingSpaceId: requireOption(
                vehicle.parkingSpaceId,
                spaceIds,
                `${field}.parkingSpaceId`,
            ),
        };
        const state = requireOption(
            vehicle.state,
            ['parked', 'working'] as const,
            `${field}.state`,
        );
        if (state === 'parked') return { ...fields, state };

        const zoneField: string = `${field}.workZone`;

        return {
            ...fields,
            state,
            workZone: parsePose(
                requireRecord(vehicle.workZone, zoneField),
                zoneField,
            ),
        };
    });
    requireUnique(
        vehicles.map(({ parkingSpaceId }) => parkingSpaceId),
        `${listField} must use different parking spaces.`,
    );

    return vehicles;
}

function parsePose(value: Record<string, unknown>, field: string): MapPose {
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

function requireList(value: unknown, field: string): readonly unknown[] {
    if (!Array.isArray(value)) throw new Error(`${field} must be a list.`);

    return value;
}

function requireOption<Option extends string>(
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

function requireUnique(values: readonly string[], message: string): void {
    if (new Set(values).size !== values.length) throw new Error(message);
}
