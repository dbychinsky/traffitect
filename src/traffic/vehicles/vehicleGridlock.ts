import type { VehicleId } from '#/traffic/vehicles/vehicleModel';

/**
 * Identifies why a stopped vehicle cannot make progress.
 */
export type VehicleBlockingReason =
    | 'junction-priority'
    | 'physical-conflict'
    | 'receiving-lane'
    | 'route-leader';

/**
 * Describes one vehicle that currently prevents another vehicle from moving.
 */
export interface VehicleBlockingDependency {
    readonly blockerId: VehicleId;
    readonly reason: VehicleBlockingReason;
}

/**
 * Contains the stopped state used to find cyclic vehicle dependencies.
 */
export interface GridlockVehicleState {
    readonly dependencies: readonly VehicleBlockingDependency[];
    readonly id: VehicleId;
    readonly isRunning: boolean;
    readonly standstillSeconds: number;
}

/**
 * Describes one circular dependency between stopped vehicles.
 */
export interface GridlockGroup {
    readonly dependencies: readonly VehicleBlockingDependency[];
    readonly vehicleIds: readonly VehicleId[];
}

/**
 * Finds circular dependencies between vehicles that have remained stopped.
 *
 * Ordinary queues do not produce a strongly connected component because their
 * dependency chain ends at a leading vehicle rather than returning to itself.
 */
export function findGridlockGroups(
    vehicles: readonly GridlockVehicleState[],
    minimumStandstillSeconds: number,
): readonly GridlockGroup[] {
    const stalledVehicles: readonly GridlockVehicleState[] = vehicles
        .filter(
            (vehicle) =>
                vehicle.isRunning &&
                vehicle.standstillSeconds >= minimumStandstillSeconds,
        )
        .sort((first, second) => first.id.localeCompare(second.id));
    const stalledIds: ReadonlySet<VehicleId> = new Set(
        stalledVehicles.map((vehicle) => vehicle.id),
    );
    const dependenciesByVehicleId: ReadonlyMap<
        VehicleId,
        readonly VehicleBlockingDependency[]
    > = new Map(
        stalledVehicles.map((vehicle) => [
            vehicle.id,
            vehicle.dependencies
                .filter((dependency) => stalledIds.has(dependency.blockerId))
                .sort(compareBlockingDependencies),
        ]),
    );

    return findStronglyConnectedVehicleGroups(
        stalledVehicles.map((vehicle) => vehicle.id),
        dependenciesByVehicleId,
    );
}

function findStronglyConnectedVehicleGroups(
    vehicleIds: readonly VehicleId[],
    dependenciesByVehicleId: ReadonlyMap<
        VehicleId,
        readonly VehicleBlockingDependency[]
    >,
): readonly GridlockGroup[] {
    const indexByVehicleId: Map<VehicleId, number> = new Map();
    const lowLinkByVehicleId: Map<VehicleId, number> = new Map();
    const componentStack: VehicleId[] = [];
    const componentStackIds: Set<VehicleId> = new Set();
    const groups: GridlockGroup[] = [];
    let nextIndex: number = 0;

    const visit: (vehicleId: VehicleId) => void = (vehicleId): void => {
        indexByVehicleId.set(vehicleId, nextIndex);
        lowLinkByVehicleId.set(vehicleId, nextIndex);
        nextIndex += 1;
        componentStack.push(vehicleId);
        componentStackIds.add(vehicleId);

        for (const dependency of dependenciesByVehicleId.get(vehicleId) ?? []) {
            const blockerId: VehicleId = dependency.blockerId;

            if (!indexByVehicleId.has(blockerId)) {
                visit(blockerId);
                lowLinkByVehicleId.set(
                    vehicleId,
                    Math.min(
                        lowLinkByVehicleId.get(vehicleId) ??
                            Number.MAX_SAFE_INTEGER,
                        lowLinkByVehicleId.get(blockerId) ??
                            Number.MAX_SAFE_INTEGER,
                    ),
                );
            } else if (componentStackIds.has(blockerId)) {
                lowLinkByVehicleId.set(
                    vehicleId,
                    Math.min(
                        lowLinkByVehicleId.get(vehicleId) ??
                            Number.MAX_SAFE_INTEGER,
                        indexByVehicleId.get(blockerId) ??
                            Number.MAX_SAFE_INTEGER,
                    ),
                );
            }
        }

        if (
            lowLinkByVehicleId.get(vehicleId) !==
            indexByVehicleId.get(vehicleId)
        ) {
            return;
        }

        const componentIds: VehicleId[] = [];
        let componentVehicleId: VehicleId | undefined;

        do {
            componentVehicleId = componentStack.pop();
            if (componentVehicleId !== undefined) {
                componentStackIds.delete(componentVehicleId);
                componentIds.push(componentVehicleId);
            }
        } while (
            componentVehicleId !== undefined &&
            componentVehicleId !== vehicleId
        );

        if (componentIds.length > 1) {
            const vehicleIds: readonly VehicleId[] = componentIds.sort();
            groups.push({
                dependencies: vehicleIds.flatMap((id) =>
                    (dependenciesByVehicleId.get(id) ?? []).filter(
                        (dependency) =>
                            vehicleIds.includes(dependency.blockerId),
                    ),
                ),
                vehicleIds,
            });
        }
    };

    for (const vehicleId of vehicleIds) {
        if (!indexByVehicleId.has(vehicleId)) {
            visit(vehicleId);
        }
    }

    return groups.sort((first, second) =>
        first.vehicleIds[0].localeCompare(second.vehicleIds[0]),
    );
}

/**
 * Provides deterministic ordering for blocking dependencies.
 */
export function compareBlockingDependencies(
    first: VehicleBlockingDependency,
    second: VehicleBlockingDependency,
): number {
    return (
        first.blockerId.localeCompare(second.blockerId) ||
        first.reason.localeCompare(second.reason)
    );
}
