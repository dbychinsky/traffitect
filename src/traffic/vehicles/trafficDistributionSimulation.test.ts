import { describe, expect, it } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import {
    estimateLaneTrafficDelaySeconds,
    preservesRouteMovements,
    type RouteMovement,
} from '#/traffic/vehicles/laneTrafficDelay';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';
import type { RoadPoint } from '#/roads/model';

describe('experimental traffic distribution', () => {
    it('moves around a queue only when the adjacent route has less delay', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'traffic-queue-avoidance',
        );
        fixture.simulation.resume();
        let changedLane: boolean = false;

        for (let step = 0; step < 120; step += 1) {
            fixture.simulation.advance(0.1);
            changedLane ||= getCurrentLaneIndex(fixture, 'A') === 1;
        }

        expect(changedLane).toBe(true);
    });

    it('moves a stopped vehicle around a queue when the predicted gaps are safe', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'traffic-stopped-subject-queue-avoidance',
        );
        const runtime: VehicleRuntime = getRuntime(fixture, 'A');
        expect(runtime.currentVehicle.speed).toBe(0);
        expect(runtime.currentVehicle.desiredSpeed).toBeGreaterThan(0);
        const initialLaneId: string | undefined =
            runtime.currentVehicle.path?.id;
        if (initialLaneId === undefined) {
            throw new Error('The stopped vehicle has no starting lane.');
        }
        fixture.simulation.resume();
        let changedLane: boolean = false;

        for (let step = 0; step < 120; step += 1) {
            fixture.simulation.advance(0.1);
            changedLane ||=
                fixture.simulation.getVehicle('A')?.path?.id !== initialLaneId;
        }

        expect(
            changedLane,
            JSON.stringify({
                decision:
                    fixture.simulation.getTrafficDistributionDecision('A'),
                laneChange: fixture.simulation.getLaneChange('A'),
            }),
        ).toBe(true);
    });

    it('does not change lanes when the predicted time saving is insignificant', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'traffic-no-benefit',
        );
        fixture.simulation.resume();

        for (let step = 0; step < 120; step += 1) {
            fixture.simulation.advance(0.1);
            expect(getCurrentLaneIndex(fixture, 'A')).toBe(2);
        }
    });

    it('does not use a turn-only lane when its movements differ from the route', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'traffic-turn-only-lane',
        );
        const controlledRuntime: VehicleRuntime = getRuntime(fixture, 'A');
        const currentRouteMovement = getCurrentRouteMovements(
            fixture,
            controlledRuntime,
        );
        const restrictedTargetLane = fixture.graph.lanes.find(
            (lane) =>
                lane.segmentId === fixture.graph.lanes[0].segmentId &&
                lane.direction === 'forward' &&
                lane.index === 1,
        );
        expect(restrictedTargetLane).toBeDefined();
        const restrictedMovement = fixture.graph.connections.find(
            (connection) =>
                connection.sourceLaneId === restrictedTargetLane?.id,
        )?.movement;
        expect(restrictedMovement).toBe('left');
        expect(currentRouteMovement).not.toContainEqual(
            expect.objectContaining({ movement: 'left' }),
        );

        fixture.simulation.resume();
        for (let step = 0; step < 120; step += 1) {
            fixture.simulation.advance(0.1);
            expect(getCurrentLaneIndex(fixture, 'A')).toBe(0);
        }
    });

    it('requires an alternative lane to preserve all planned turn movements', () => {
        const currentMovements: readonly RouteMovement[] = [
            { nodeId: 'junction-1', movement: 'straight' },
            { nodeId: 'junction-2', movement: 'right' },
        ];
        const restrictedMovements: readonly RouteMovement[] = [
            { nodeId: 'junction-1', movement: 'left' },
            { nodeId: 'junction-2', movement: 'right' },
        ];

        expect(
            preservesRouteMovements(currentMovements, restrictedMovements),
        ).toBe(false);
    });

    it('projects the subject onto a curved candidate lane before estimating delay', () => {
        const fixture = createLaneChangeFixture('curved');
        const sourceRuntime: VehicleRuntime = getRuntime(
            fixture,
            fixture.vehicleIds[0],
        );
        const candidateLaneId: string = 'candidate-lane';
        const curvedLaneCenterline: readonly RoadPoint[] = [
            { x: 0, z: 0 },
            { x: 10, z: 0 },
            { x: 20, z: 10 },
            { x: 30, z: 10 },
        ];
        const subjectRuntime: VehicleRuntime = createRuntimeAtLanePosition(
            sourceRuntime,
            'subject',
            'source-lane',
            { x: 10, z: 0 },
            20,
            2,
        );
        const stoppedCandidate: VehicleRuntime = createRuntimeAtLanePosition(
            sourceRuntime,
            'candidate',
            candidateLaneId,
            { x: 14, z: 4 },
            15,
            0,
        );

        const delaySeconds: number = estimateLaneTrafficDelaySeconds({
            laneCenterline: curvedLaneCenterline,
            laneId: candidateLaneId,
            subject: subjectRuntime,
            vehicles: [subjectRuntime, stoppedCandidate],
            lookaheadDistance: 40,
        });

        expect(delaySeconds).toBeGreaterThan(20);
    });

    it('backs off after congested traffic has no route-compatible lane', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'traffic-turn-only-lane',
        );
        fixture.simulation.resume();

        fixture.simulation.advance(0.1);

        expect(
            getRuntime(fixture, 'A').discretionaryLaneChangeCooldownSeconds,
        ).toBeGreaterThan(0);
    });
});

function getCurrentLaneIndex(
    fixture: ReturnType<typeof createLaneChangeFixture>,
    vehicleId: string,
): number | null {
    const vehicle = fixture.simulation.getVehicle(vehicleId);
    return (
        fixture.graph.lanes.find((lane) => lane.id === vehicle?.path?.id)
            ?.index ?? null
    );
}

function getRuntime(
    fixture: ReturnType<typeof createLaneChangeFixture>,
    vehicleId: string,
): VehicleRuntime {
    const runtime = (
        Reflect.get(fixture.simulation, 'vehicles') as Map<
            string,
            VehicleRuntime
        >
    ).get(vehicleId);
    if (runtime === undefined) throw new Error('Missing fixture runtime.');
    return runtime;
}

function getCurrentRouteMovements(
    fixture: ReturnType<typeof createLaneChangeFixture>,
    runtime: VehicleRuntime,
): readonly RouteMovement[] {
    return runtime.routePaths
        .slice(runtime.routeStepIndex + 1)
        .flatMap((path) => {
            if (path.step.kind !== 'connection') return [];
            const connection = fixture.graph.connections.find(
                (candidate) => candidate.id === path.step.id,
            );
            return connection === undefined
                ? []
                : [
                      {
                          movement: connection.movement,
                          nodeId: connection.nodeId,
                      },
                  ];
        });
}

function createRuntimeAtLanePosition(
    sourceRuntime: VehicleRuntime,
    vehicleId: string,
    laneId: string,
    position: RoadPoint,
    progress: number,
    speed: number,
): VehicleRuntime {
    return {
        ...sourceRuntime,
        route: null,
        routePaths: [],
        routeStepIndex: 0,
        currentVehicle: {
            ...sourceRuntime.currentVehicle,
            desiredSpeed: 2,
            id: vehicleId,
            path: { id: laneId, kind: 'lane' },
            position,
            progress,
            speed,
        },
    };
}
