import { describe, expect, it } from 'vitest';
import { createAsymmetricGeometryFixtures } from '#/roads/asymmetricGeometryFixtures';
import type { RoadNetwork } from '#/roads/network';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { createConnectionCoverageRoutes } from '#/traffic/routing/coverageRoutes';
import type { CalculatedRoute } from '#/traffic/routing/model';
import {
    createAsymmetricFixtureTraffic,
    type AsymmetricFixtureTraffic,
} from '#/traffic/vehicles/asymmetricFixtureTraffic';
import { DEFAULT_FIXED_STEP_SECONDS } from '#/traffic/vehicles/fixedStep';
import { RoutePlanTrafficSession } from '#/traffic/vehicles/routePlanTrafficSession';
import {
    auditVehicleCollisionStep,
    createVehicleCollisionAudit,
    type VehicleCollisionAuditReport,
} from '#/traffic/vehicles/vehicleCollisionAudit';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';

const STEP_SECONDS: number = DEFAULT_FIXED_STEP_SECONDS;
/** A coarser fixed step keeps the long compatibility run fast. */
const COMPATIBILITY_STEP_SECONDS: number = 0.05;
const COMPATIBILITY_SECONDS: number = 150;

function createTraffic(): AsymmetricFixtureTraffic {
    return createAsymmetricFixtureTraffic(createAsymmetricGeometryFixtures());
}

function advanceSeconds(
    session: RoutePlanTrafficSession,
    seconds: number,
): void {
    const stepCount: number = Math.round(seconds / STEP_SECONDS);

    for (let step: number = 0; step < stepCount; step += 1) {
        session.advance(STEP_SECONDS);
    }
}

interface VehiclePose {
    readonly headingRadians: number;
    readonly id: string;
    readonly position: Vehicle['position'];
    readonly progress: number;
}

function getPoses(session: RoutePlanTrafficSession): readonly VehiclePose[] {
    return session.getVehicles().map((vehicle) => ({
        headingRadians: vehicle.headingRadians,
        id: vehicle.id,
        position: vehicle.position,
        progress: vehicle.progress,
    }));
}

describe('route plan traffic session', () => {
    it('stays idle and empty until traffic starts', () => {
        const { session } = createTraffic();

        advanceSeconds(session, 10);

        expect(session.getStatus()).toBe('idle');
        expect(session.getActiveVehicleCount()).toBe(0);
        expect(session.getCompletedVehicleCount()).toBe(0);
    });

    it('spawns vehicles after start up to the active vehicle limit', () => {
        const { session } = createTraffic();

        session.start();
        advanceSeconds(session, 60);

        expect(session.getStatus()).toBe('running');
        expect(session.getActiveVehicleCount()).toBeGreaterThan(0);
        expect(session.getActiveVehicleCount()).toBeLessThanOrEqual(12);
    });

    it('freezes vehicles and spawning while paused and continues on resume', () => {
        const { session } = createTraffic();

        session.start();
        advanceSeconds(session, 20);
        const beforePause: readonly VehiclePose[] = getPoses(session);
        const completedBeforePause: number = session.getCompletedVehicleCount();

        session.pause();
        advanceSeconds(session, 15);

        expect(beforePause.length).toBeGreaterThan(0);
        expect(session.getStatus()).toBe('paused');
        expect(getPoses(session)).toEqual(beforePause);
        expect(session.getCompletedVehicleCount()).toBe(completedBeforePause);

        session.resume();
        advanceSeconds(session, 15);

        expect(session.getStatus()).toBe('running');
        expect(getPoses(session)).not.toEqual(beforePause);
    });

    it('resumes from the exact paused state', () => {
        const paused: AsymmetricFixtureTraffic = createTraffic();
        const uninterrupted: AsymmetricFixtureTraffic = createTraffic();

        paused.session.start();
        uninterrupted.session.start();
        advanceSeconds(paused.session, 20);
        advanceSeconds(uninterrupted.session, 20);
        paused.session.pause();
        advanceSeconds(paused.session, 30);
        paused.session.resume();
        advanceSeconds(paused.session, 20);
        advanceSeconds(uninterrupted.session, 20);

        expect(paused.session.getVehicles()).toEqual(
            uninterrupted.session.getVehicles(),
        );
        expect(paused.session.getCompletedVehicleCount()).toBe(
            uninterrupted.session.getCompletedVehicleCount(),
        );
    });

    it('ignores pause when idle and resume when running', () => {
        const { session } = createTraffic();

        session.pause();
        expect(session.getStatus()).toBe('idle');

        session.start();
        session.resume();
        expect(session.getStatus()).toBe('running');
    });

    it('removes every vehicle on reset and repeats the same traffic after a new start', () => {
        const { session } = createTraffic();

        session.start();
        advanceSeconds(session, 40);
        const firstRun: readonly Vehicle[] = session.getVehicles();
        const firstCompleted: number = session.getCompletedVehicleCount();

        expect(firstRun.length).toBeGreaterThan(0);

        session.reset();

        expect(session.getStatus()).toBe('idle');
        expect(session.getActiveVehicleCount()).toBe(0);
        expect(session.getCompletedVehicleCount()).toBe(0);

        advanceSeconds(session, 10);
        expect(session.getActiveVehicleCount()).toBe(0);

        session.start();
        advanceSeconds(session, 40);

        expect(session.getVehicles()).toEqual(firstRun);
        expect(session.getCompletedVehicleCount()).toBe(firstCompleted);
    });

    it('can be reset while paused', () => {
        const { session } = createTraffic();

        session.start();
        advanceSeconds(session, 20);
        session.pause();
        session.reset();

        expect(session.getStatus()).toBe('idle');
        expect(session.getActiveVehicleCount()).toBe(0);

        session.start();
        advanceSeconds(session, 20);

        expect(session.getActiveVehicleCount()).toBeGreaterThan(0);
    });
});

describe('symmetric and one-way compatibility', () => {
    const network: RoadNetwork = {
        nodes: [
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'west', point: { x: -20, z: 0 } },
            { id: 'east', point: { x: 20, z: 0 } },
            { id: 'north', point: { x: 0, z: -20 } },
            { id: 'south', point: { x: 0, z: 20 } },
        ],
        segments: [
            {
                id: 'west-road',
                startNodeId: 'west',
                endNodeId: 'center',
                profile: 'four-lane',
            },
            {
                id: 'east-road',
                startNodeId: 'center',
                endNodeId: 'east',
                profile: 'four-lane',
            },
            {
                id: 'north-road',
                startNodeId: 'north',
                endNodeId: 'center',
                profile: 'one-way-two-lane',
            },
            {
                id: 'south-road',
                startNodeId: 'center',
                endNodeId: 'south',
                profile: 'two-lane',
            },
        ],
    };

    it('drives every connection of a network built from supported profiles', () => {
        const graph: LaneGraph = buildLaneGraph(network);
        const routePlan: readonly CalculatedRoute[] =
            createConnectionCoverageRoutes(graph);
        const session: RoutePlanTrafficSession = new RoutePlanTrafficSession(
            graph,
            routePlan,
            { fixedStepSeconds: COMPATIBILITY_STEP_SECONDS },
        );
        const traversedConnectionIds: Set<string> = new Set();
        let audit: VehicleCollisionAuditReport = createVehicleCollisionAudit();

        session.start();

        for (
            let step: number = 0;
            step < COMPATIBILITY_SECONDS / COMPATIBILITY_STEP_SECONDS;
            step += 1
        ) {
            session.advance(COMPATIBILITY_STEP_SECONDS);
            audit = auditVehicleCollisionStep(
                audit,
                session.getVehicles(),
                step,
            );

            for (const vehicle of session.getVehicles()) {
                if (vehicle.path?.kind === 'connection') {
                    traversedConnectionIds.add(vehicle.path.id);
                }
            }
        }

        expect(graph.connections.length).toBeGreaterThan(0);
        expect(traversedConnectionIds).toEqual(
            new Set(
                graph.trajectories.map((trajectory) => trajectory.connectionId),
            ),
        );
        expect(audit.physicalOverlapCount).toBe(0);
        expect(session.getCompletedVehicleCount()).toBeGreaterThan(0);
        expect(
            session.getSimulation().getTrafficDiagnostics()
                .deadlockedVehicleIds,
        ).toEqual([]);
    });
});
