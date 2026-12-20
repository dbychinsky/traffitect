import { describe, expect, it } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import {
    preservesRouteMovements,
    type RouteMovement,
} from '#/traffic/vehicles/laneTrafficDelay';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';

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
