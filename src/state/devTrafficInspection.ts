import type { VehicleDemoStatus } from '#/state/vehicleDemoStore';
import type {
    JunctionSimulationMetrics,
    TrafficSimulationDiagnostics,
} from '#/traffic/vehicles/vehicleSimulationTypes';
import type {
    VehicleMovementState,
    VehiclePathKind,
} from '#/traffic/vehicles/vehicleModel';
import type { ScenarioTrafficDemandSnapshot } from '#/traffic/vehicles/scenarioTrafficDemandSession';

/**
 * Describes one active vehicle in a detached development snapshot.
 */
export interface DevTrafficVehicleSnapshot {
    readonly id: string;
    readonly movementState: VehicleMovementState;
    readonly path: {
        readonly id: string;
        readonly kind: VehiclePathKind;
    } | null;
    readonly position: {
        readonly x: number;
        readonly z: number;
    } | null;
    readonly progress: number;
    readonly speed: number;
}

/**
 * Describes the current traffic state needed by browser acceptance tests.
 */
export interface DevTrafficSessionSnapshot {
    readonly activeVehicles: readonly DevTrafficVehicleSnapshot[];
    readonly blockingDiagnostics: Pick<
        TrafficSimulationDiagnostics,
        | 'blockedVehicleIds'
        | 'blockingDependencies'
        | 'deadlockedVehicleIds'
        | 'deadlockGroups'
        | 'movingVehicleIds'
        | 'waitingVehicleIds'
    >;
    readonly completedRouteCount: number;
    readonly conflictingConnectionPairs: readonly {
        readonly firstConnectionId: string;
        readonly nodeId: string;
        readonly secondConnectionId: string;
    }[];
    readonly junctionMetrics: Pick<
        JunctionSimulationMetrics,
        | 'blockedExitAdmissionDenials'
        | 'successfulJunctionExits'
        | 'totalJunctionAdmissions'
    >;
    readonly lastSpawnAttemptReason: string | null;
    readonly observedConnectionIds: readonly string[];
    readonly simulationTimeSeconds: number;
    readonly spawnAttemptCount: number;
    readonly spawnedVehicleIds: readonly string[];
    readonly scenarioDemand: ScenarioTrafficDemandSnapshot | null;
    readonly status: VehicleDemoStatus;
}

type DevTrafficInspectionProvider = () => DevTrafficSessionSnapshot | null;

let trafficInspectionProvider: DevTrafficInspectionProvider | null = null;

/**
 * Registers the live simulation snapshot source while the development scene is
 * mounted.
 */
export function registerDevTrafficInspection(
    provider: DevTrafficInspectionProvider,
): () => void {
    trafficInspectionProvider = provider;

    return () => {
        if (trafficInspectionProvider === provider) {
            trafficInspectionProvider = null;
        }
    };
}

/**
 * Returns a detached traffic snapshot, or null before a session exists.
 */
export function inspectDevTrafficSession(): DevTrafficSessionSnapshot | null {
    const snapshot: DevTrafficSessionSnapshot | null =
        trafficInspectionProvider?.() ?? null;

    if (snapshot === null) {
        return null;
    }

    return {
        activeVehicles: snapshot.activeVehicles.map((vehicle) => ({
            ...vehicle,
            path:
                vehicle.path === null
                    ? null
                    : { id: vehicle.path.id, kind: vehicle.path.kind },
            position:
                vehicle.position === null
                    ? null
                    : { x: vehicle.position.x, z: vehicle.position.z },
        })),
        blockingDiagnostics: {
            blockedVehicleIds: [
                ...snapshot.blockingDiagnostics.blockedVehicleIds,
            ],
            blockingDependencies:
                snapshot.blockingDiagnostics.blockingDependencies.map(
                    (blockingState) => ({
                        vehicleId: blockingState.vehicleId,
                        dependencies: blockingState.dependencies.map(
                            (dependency) => ({
                                blockerId: dependency.blockerId,
                                reason: dependency.reason,
                            }),
                        ),
                    }),
                ),
            deadlockedVehicleIds: [
                ...snapshot.blockingDiagnostics.deadlockedVehicleIds,
            ],
            deadlockGroups: snapshot.blockingDiagnostics.deadlockGroups.map(
                (group) => ({
                    vehicleIds: [...group.vehicleIds],
                    durationSeconds: group.durationSeconds,
                    dependencies: group.dependencies.map((dependency) => ({
                        blockerId: dependency.blockerId,
                        reason: dependency.reason,
                    })),
                }),
            ),
            movingVehicleIds: [
                ...snapshot.blockingDiagnostics.movingVehicleIds,
            ],
            waitingVehicleIds: [
                ...snapshot.blockingDiagnostics.waitingVehicleIds,
            ],
        },
        completedRouteCount: snapshot.completedRouteCount,
        conflictingConnectionPairs: snapshot.conflictingConnectionPairs.map(
            (conflict) => ({ ...conflict }),
        ),
        junctionMetrics: { ...snapshot.junctionMetrics },
        lastSpawnAttemptReason: snapshot.lastSpawnAttemptReason,
        observedConnectionIds: [...snapshot.observedConnectionIds],
        simulationTimeSeconds: snapshot.simulationTimeSeconds,
        spawnAttemptCount: snapshot.spawnAttemptCount,
        spawnedVehicleIds: [...snapshot.spawnedVehicleIds],
        scenarioDemand:
            snapshot.scenarioDemand === null
                ? null
                : {
                      ...snapshot.scenarioDemand,
                      relationships: snapshot.scenarioDemand.relationships.map(
                          (relationship) => ({ ...relationship }),
                      ),
                  },
        status: snapshot.status,
    };
}
