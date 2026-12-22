import { afterEach, describe, expect, it } from 'vitest';
import { LaneChangeHistory } from '#/traffic/vehicles/laneChangeHistory';
import {
    inspectDevTrafficSession,
    registerDevTrafficInspection,
    type DevTrafficSessionSnapshot,
} from '#/state/devTrafficInspection';

describe('devTrafficInspection', () => {
    let unregister: (() => void) | null = null;

    afterEach(() => {
        unregister?.();
        unregister = null;
    });

    it('returns detached vehicle and blocking diagnostics', () => {
        const source: DevTrafficSessionSnapshot = {
            activeVehicles: [
                {
                    id: 'vehicle-1',
                    movementState: 'running',
                    destination: { distance: 18, laneId: 'lane-2' },
                    path: { id: 'lane-1', kind: 'lane' },
                    laneChange: {
                        direction: 'left',
                        phase: 'executing',
                        sourceLaneId: 'lane-1',
                        targetLaneId: 'lane-2',
                    },
                    laneChangeRejection: 'unsafe',
                    trafficDistributionDecision: 'lane-change-requested',
                    mandatoryTurnIntent: {
                        destination: {
                            distance: 18,
                            laneId: 'lane-2',
                        },
                        steps: [{ id: 'lane-2', kind: 'lane' }],
                    },
                    overtakingPhase: 'passing',
                    position: { x: 1, z: 2 },
                    progress: 3,
                    speed: 4,
                },
            ],
            blockingDiagnostics: {
                blockedVehicleIds: ['vehicle-1'],
                blockingDependencies: [
                    {
                        vehicleId: 'vehicle-1',
                        dependencies: [
                            { blockerId: 'vehicle-2', reason: 'route-leader' },
                        ],
                    },
                ],
                deadlockedVehicleIds: [],
                deadlockGroups: [],
                movingVehicleIds: [],
                waitingVehicleIds: ['vehicle-1'],
            },
            completedRouteCount: 1,
            completedVehicles: [{ id: 'vehicle-0', pathId: 'lane-2' }],
            laneChangeStatistics: new LaneChangeHistory().getStatistics(),
            conflictingConnectionPairs: [
                {
                    firstConnectionId: 'connection-1',
                    nodeId: 'node-1',
                    secondConnectionId: 'connection-2',
                },
            ],
            laneOccupancies: [
                {
                    vehicleId: 'vehicle-1',
                    success: true,
                    occupancies: [
                        {
                            laneId: 'lane-1',
                            centerDistance: 3,
                            startDistance: 1,
                            endDistance: 5,
                        },
                    ],
                },
            ],
            junctionMetrics: {
                blockedExitAdmissionDenials: 0,
                successfulJunctionExits: 0,
                totalJunctionAdmissions: 0,
            },
            lastSpawnAttemptReason: 'spawned',
            observedConnectionIds: [],
            simulationTimeSeconds: 1,
            spawnAttemptCount: 1,
            spawnedVehicleIds: ['vehicle-1'],
            scenarioDemand: null,
            status: 'running',
        };
        unregister = registerDevTrafficInspection(() => source);

        const snapshot: DevTrafficSessionSnapshot | null =
            inspectDevTrafficSession();
        expect(snapshot).not.toBeNull();
        expect(snapshot?.activeVehicles).not.toBe(source.activeVehicles);
        expect(snapshot?.activeVehicles[0]?.position).not.toBe(
            source.activeVehicles[0]?.position,
        );
        expect(snapshot?.activeVehicles[0]?.destination).not.toBe(
            source.activeVehicles[0]?.destination,
        );
        expect(snapshot?.activeVehicles[0]?.laneChange).not.toBe(
            source.activeVehicles[0]?.laneChange,
        );
        expect(snapshot?.activeVehicles[0]?.mandatoryTurnIntent).not.toBe(
            source.activeVehicles[0]?.mandatoryTurnIntent,
        );
        expect(snapshot?.blockingDiagnostics.blockingDependencies).not.toBe(
            source.blockingDiagnostics.blockingDependencies,
        );
        expect(
            snapshot?.blockingDiagnostics.blockingDependencies[0]?.dependencies,
        ).not.toBe(
            source.blockingDiagnostics.blockingDependencies[0]?.dependencies,
        );
        expect(snapshot?.completedVehicles).toEqual(source.completedVehicles);
        expect(snapshot?.completedVehicles).not.toBe(source.completedVehicles);
        expect(snapshot?.laneChangeStatistics).toEqual(
            source.laneChangeStatistics,
        );
        expect(snapshot?.laneChangeStatistics).not.toBe(
            source.laneChangeStatistics,
        );
        expect(snapshot?.laneOccupancies).not.toBe(source.laneOccupancies);
        expect(snapshot?.laneOccupancies[0]).not.toBe(
            source.laneOccupancies[0],
        );
    });

    it('returns null when the scene has no registered simulation source', () => {
        expect(inspectDevTrafficSession()).toBeNull();
    });
});
