import { afterEach, describe, expect, it } from 'vitest';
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
                    path: { id: 'lane-1', kind: 'lane' },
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
            completedRouteCount: 0,
            conflictingConnectionPairs: [
                {
                    firstConnectionId: 'connection-1',
                    nodeId: 'node-1',
                    secondConnectionId: 'connection-2',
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
        expect(snapshot?.blockingDiagnostics.blockingDependencies).not.toBe(
            source.blockingDiagnostics.blockingDependencies,
        );
        expect(
            snapshot?.blockingDiagnostics.blockingDependencies[0]?.dependencies,
        ).not.toBe(
            source.blockingDiagnostics.blockingDependencies[0]?.dependencies,
        );
    });

    it('returns null when the scene has no registered simulation source', () => {
        expect(inspectDevTrafficSession()).toBeNull();
    });
});
