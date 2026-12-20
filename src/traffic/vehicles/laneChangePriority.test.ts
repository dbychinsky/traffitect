import { describe, expect, it } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';

describe('combined lane change priorities', () => {
    it('prefers traffic distribution over overtaking when both are enabled', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'traffic-queue-avoidance',
        );
        const leader = getRuntime(fixture.simulation, 'B');
        if (leader === undefined) throw new Error('Expected leader.');
        leader.currentVehicle = { ...leader.currentVehicle, speed: 0.5 };
        leader.previousVehicle = leader.currentVehicle;
        const simulation = fixture.simulation.reconcileLaneGraph(
            fixture.graph,
            {
                experimentalOvertaking: true,
                experimentalTrafficDistribution: true,
            },
        );
        simulation.resume();
        let sawChange = false;
        for (let step = 0; step < 100; step += 1) {
            simulation.advance(0.1);
            const runtime = getRuntime(simulation, 'A');
            if (
                runtime?.laneChange !== null &&
                runtime?.laneChange !== undefined
            ) {
                sawChange = true;
                expect(runtime.overtaking).toBeNull();
                expect(
                    runtime.discretionaryLaneChangeCooldownSeconds,
                ).toBeGreaterThan(0);
                break;
            }
        }
        expect(sawChange).toBe(true);
    });

    it('allows queue avoidance with a distant intended turn', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'traffic-queue-avoidance',
        );
        const turnFixture = createLaneChangeFixture(
            'one-way-four-lane',
            'mandatory-left',
        );
        const intent = getRuntime(
            turnFixture.simulation,
            'A',
        )?.mandatoryTurnIntent;
        if (intent === null || intent === undefined) {
            throw new Error('Expected intended turn.');
        }
        const simulation = fixture.simulation.reconcileLaneGraph(
            fixture.graph,
            {
                experimentalOvertaking: true,
                experimentalTrafficDistribution: true,
            },
        );
        expect(simulation.setExperimentalMandatoryTurnRoute('A', intent)).toBe(
            true,
        );
        simulation.resume();
        let sawChange = false;
        for (let step = 0; step < 100; step += 1) {
            simulation.advance(0.1);
            const runtime = getRuntime(simulation, 'A');
            if (
                runtime?.laneChange !== null &&
                runtime?.laneChange !== undefined
            ) {
                sawChange = true;
                expect(runtime.overtaking).toBeNull();
                expect(runtime.mandatoryTurnIntent?.destination).toEqual(
                    intent.destination,
                );
                break;
            }
        }
        expect(sawChange).toBe(true);
        for (let step = 0; step < 1800; step += 1) {
            simulation.advance(0.1);
            if (simulation.getVehicle('A')?.movementState === 'completed')
                break;
        }
        expect(simulation.getVehicle('A')?.movementState).toBe('completed');
        expect(simulation.getVehicle('A')?.path?.id).toBe(
            intent.destination?.laneId,
        );
    });

    it('prefers queue avoidance over a pending return after passing', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'traffic-queue-avoidance',
        );
        const simulation = fixture.simulation.reconcileLaneGraph(
            fixture.graph,
            {
                experimentalOvertaking: true,
                experimentalTrafficDistribution: true,
            },
        );
        const runtime = getRuntime(simulation, 'A');
        const laneId = runtime?.currentVehicle.path?.id;
        if (runtime === undefined || laneId === undefined) {
            throw new Error('Expected controlled vehicle on a lane.');
        }
        runtime.overtaking = {
            leaderId: 'already-passed',
            passingLaneId: laneId,
            phase: 'passing',
            retrySeconds: 0,
            sourceLaneId: 'previous-lane',
        };
        simulation.resume();
        simulation.advance(0.1);
        expect(runtime.laneChange).not.toBeNull();
        expect(runtime.overtaking).toBeNull();
        expect(runtime.discretionaryLaneChangeCooldownSeconds).toBeGreaterThan(
            0,
        );
    });

    it('releases a cancelled outbound pass after its cooldown', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'overtake-slow-leader',
        );
        const runtime = getRuntime(fixture.simulation, 'A');
        const laneId = runtime?.currentVehicle.path?.id;
        if (runtime === undefined || laneId === undefined) {
            throw new Error('Expected controlled vehicle on a lane.');
        }
        runtime.overtaking = {
            leaderId: 'B',
            passingLaneId: 'unreached-lane',
            phase: 'passing',
            retrySeconds: 0,
            sourceLaneId: laneId,
        };
        fixture.simulation.resume();
        fixture.simulation.advance(0.02);
        expect(runtime.overtaking?.phase).toBe('cooldown');
        expect(runtime.overtaking?.retrySeconds).toBeGreaterThan(0);
    });

    it('returns to passing state when a return signal is cancelled', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'overtake-slow-leader',
        );
        const runtime = getRuntime(fixture.simulation, 'A');
        const laneId = runtime?.currentVehicle.path?.id;
        if (runtime === undefined || laneId === undefined) {
            throw new Error('Expected controlled vehicle on a lane.');
        }
        runtime.overtaking = {
            leaderId: 'already-passed',
            passingLaneId: laneId,
            phase: 'returning',
            retrySeconds: 0,
            sourceLaneId: 'previous-lane',
        };
        fixture.simulation.resume();
        fixture.simulation.advance(0.02);
        expect(runtime.overtaking?.phase).toBe('passing');
    });

    it('does not cross a solid divider when all discretionary mechanisms are enabled', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'overtake-solid-divider',
        );
        const turnFixture = createLaneChangeFixture(
            'one-way-four-lane',
            'mandatory-left',
        );
        const intent = getRuntime(
            turnFixture.simulation,
            'A',
        )?.mandatoryTurnIntent;
        if (intent === null || intent === undefined) {
            throw new Error('Expected intended turn.');
        }
        const simulation = fixture.simulation.reconcileLaneGraph(
            fixture.graph,
            {
                experimentalOvertaking: true,
                experimentalTrafficDistribution: true,
            },
        );
        expect(simulation.setExperimentalMandatoryTurnRoute('A', intent)).toBe(
            true,
        );
        const originalLane = simulation.getVehicle('A')?.path?.id;
        simulation.resume();
        for (let step = 0; step < 120; step += 1) {
            simulation.advance(0.1);
            expect(simulation.getVehicle('A')?.path?.id).toBe(originalLane);
            expect(simulation.getLaneChange('A')).toBeNull();
        }
    });

    it('cancels a conflicting signal when a mandatory turn becomes imminent', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'mandatory-left',
        );
        const intent = getRuntime(fixture.simulation, 'A')?.mandatoryTurnIntent;
        if (intent?.destination === undefined)
            throw new Error('Expected intended turn.');
        const lane = fixture.graph.lanes.find(
            (candidate) =>
                candidate.segmentId === fixture.network.segments[0].id &&
                candidate.direction === 'forward' &&
                candidate.index === 1,
        );
        if (lane === undefined) throw new Error('Expected source lane.');
        const route = findShortestRoute(
            fixture.graph,
            { laneId: lane.id, distance: 45 },
            intent.destination,
        );
        if (!route.success) throw new Error('Expected route.');
        const simulation = new VehicleSimulation(fixture.graph, null, {
            experimentalLaneChangeLayout: fixture.layout,
            experimentalLaneChangeMarkings: fixture.markingSnapshot,
            experimentalMultiVehicleLaneChanges: true,
            experimentalOvertaking: true,
            experimentalTrafficDistribution: true,
        });
        expect(simulation.spawn('car', route.route, 0, 1, 1)).not.toBeNull();
        expect(
            simulation.setExperimentalMandatoryTurnRoute('car', intent),
        ).toBe(true);
        expect(simulation.requestLaneChange('car', 'right', 5).success).toBe(
            true,
        );
        expect(simulation.getLaneChange('car')?.direction).toBe('right');

        simulation.advance(0.1);

        expect(simulation.getLaneChange('car')?.direction).not.toBe('right');
        expect(simulation.getVehicle('car')?.path?.id).toBe(lane.id);
        expect(
            getRuntime(simulation, 'car')?.mandatoryTurnIntent?.destination,
        ).toEqual(intent.destination);
    });
});

function getRuntime(
    simulation: VehicleSimulation,
    vehicleId: string,
): VehicleRuntime | undefined {
    const vehicles = Reflect.get(simulation, 'vehicles') as Map<
        string,
        VehicleRuntime
    >;
    return vehicles.get(vehicleId);
}
