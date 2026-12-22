import type { VehicleDemoStatus } from '#/state/vehicleDemoStore';
import type {
    JunctionSimulationMetrics,
    TrafficSimulationDiagnostics,
} from '#/traffic/vehicles/vehicleSimulationTypes';
import type {
    VehicleMovementState,
    VehiclePathKind,
    VehicleRoute,
} from '#/traffic/vehicles/vehicleModel';
import type { ScenarioTrafficDemandSnapshot } from '#/traffic/vehicles/scenarioTrafficDemandSession';
import type { LaneChangeStatistics } from '#/traffic/vehicles/laneChangeHistory';
import type { VehicleLaneOccupancyResult } from '#/traffic/vehicles/vehicleLaneOccupancy';
import type {
    VehicleLaneChange,
    VehicleOvertaking,
} from '#/traffic/vehicles/vehicleSimulationRuntime';
import type { RoutingLanePosition } from '#/traffic/routing/model';

/**
 * Describes one active vehicle in a detached development snapshot.
 */
export interface DevTrafficVehicleSnapshot {
    readonly id: string;
    readonly movementState: VehicleMovementState;
    readonly destination: RoutingLanePosition | null;
    readonly path: {
        readonly id: string;
        readonly kind: VehiclePathKind;
    } | null;
    readonly laneChange: Pick<
        VehicleLaneChange,
        'direction' | 'phase' | 'sourceLaneId' | 'targetLaneId'
    > | null;
    readonly laneChangeRejection: string | null;
    readonly trafficDistributionDecision: string | null;
    readonly mandatoryTurnIntent: VehicleRoute | null;
    readonly overtakingPhase: VehicleOvertaking['phase'] | null;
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
    /** Vehicles that finished their routes, with the path they finished on. */
    readonly completedVehicles: readonly {
        readonly id: string;
        readonly pathId: string | null;
    }[];
    readonly laneChangeStatistics: LaneChangeStatistics;
    readonly conflictingConnectionPairs: readonly {
        readonly firstConnectionId: string;
        readonly nodeId: string;
        readonly secondConnectionId: string;
    }[];
    readonly laneOccupancies: readonly VehicleLaneOccupancyResult[];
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
            destination:
                vehicle.destination === null
                    ? null
                    : { ...vehicle.destination },
            path:
                vehicle.path === null
                    ? null
                    : { id: vehicle.path.id, kind: vehicle.path.kind },
            laneChange:
                vehicle.laneChange === null ? null : { ...vehicle.laneChange },
            mandatoryTurnIntent:
                vehicle.mandatoryTurnIntent === null
                    ? null
                    : structuredClone(vehicle.mandatoryTurnIntent),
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
        completedVehicles: snapshot.completedVehicles.map((vehicle) => ({
            ...vehicle,
        })),
        laneChangeStatistics: structuredClone(snapshot.laneChangeStatistics),
        conflictingConnectionPairs: snapshot.conflictingConnectionPairs.map(
            (conflict) => ({ ...conflict }),
        ),
        laneOccupancies: snapshot.laneOccupancies.map((occupancy) =>
            occupancy.success
                ? {
                      vehicleId: occupancy.vehicleId,
                      success: true,
                      occupancies: occupancy.occupancies.map((lane) => ({
                          ...lane,
                      })),
                  }
                : { ...occupancy },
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
