import type { VehicleId, Vehicle } from '#/traffic/vehicles/vehicleModel';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';

/** Contains one vehicle and its position in the order of all vehicles. */
export interface IndexedVehicle {
    readonly order: number;
    readonly runtime: VehicleRuntime;
}

/** Finds the active vehicles on one lane or connection. */
export interface VehiclePathIndex {
    readonly getVehicles: (
        path: NonNullable<Vehicle['path']>,
    ) => readonly IndexedVehicle[];
}

const NO_VEHICLES: readonly IndexedVehicle[] = [];

/**
 * Groups vehicles by their current path.
 *
 * The index stays valid while no vehicle moves, so each phase of a step needs
 * its own one.
 */
export function createVehiclePathIndex(
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
): VehiclePathIndex {
    const vehiclesByPath: Map<string, IndexedVehicle[]> = new Map();
    let order: number = 0;

    for (const runtime of vehicles.values()) {
        const { movementState, path } = runtime.currentVehicle;
        order += 1;
        if (
            path === null ||
            movementState === 'unavailable' ||
            movementState === 'completed'
        ) {
            continue;
        }

        const key: string = createPathKey(path);
        const indexed: IndexedVehicle = { order, runtime };
        const existing: IndexedVehicle[] | undefined = vehiclesByPath.get(key);
        if (existing === undefined) {
            vehiclesByPath.set(key, [indexed]);
        } else {
            existing.push(indexed);
        }
    }

    return {
        getVehicles: (path) =>
            vehiclesByPath.get(createPathKey(path)) ?? NO_VEHICLES,
    };
}

function createPathKey({ id, kind }: NonNullable<Vehicle['path']>): string {
    return `${kind}:${id}`;
}
