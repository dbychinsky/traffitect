import { describe, expect, it } from 'vitest';
import { connectRoad } from '#/roads/asymmetricNetwork.fixture';
import { applyLongitudinalMarkingEdit } from '#/roads/markings/roadMarkingConfiguration';
import { distanceToPathPoint } from '#/roads/markings/roadMarkingResolution';
import {
    createRoadNetwork,
    insertRoadSegment,
    removeRoadSection,
    type RoadNetwork,
} from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { createLanesWithConnectivity } from '#/traffic/lanes/laneConnectivity';
import { findLaneChangeDivider } from '#/traffic/lanes/laneChangeMarkingEligibility';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
} from '#/traffic/vehicles/vehiclePath';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { createLaneChangeMarkingSnapshot } from '#/traffic/lanes/laneChangeMarkingSnapshot';

describe('controlled vehicle lane changes', () => {
    it.each(['left', 'right'] as const)(
        'signals %s before lateral movement and revalidates at execution',
        (direction) => {
            const fixture = createFixture(false, direction);
            const simulation = fixture.simulation;
            simulation.advance(1);
            const before = simulation.getVehicle('car')!;
            const originalLane = fixture.graph.lanes.find(
                (lane) => lane.id === before.path?.id,
            )!;
            expect(simulation.requestLaneChange('car', direction, 6)).toEqual({
                success: true,
            });
            expect(simulation.getVehicleSignals().get('car')?.turnSignal).toBe(
                direction,
            );
            expect(simulation.getLaneChange('car')?.phase).toBe('signaling');
            expect(simulation.requestLaneChange('car', direction, 6)).toEqual({
                success: false,
                reason: 'already-active',
            });

            simulation.advance(0.4);
            const signaledVehicle = simulation.getVehicle('car')!;
            const sourceMetrics = createVehiclePathMetrics(
                originalLane.centerline,
            )!;
            const sourcePosition = sampleVehiclePath(
                sourceMetrics,
                distanceToPathPoint(
                    sourceMetrics.points,
                    signaledVehicle.position!,
                ),
            ).position;
            expect(signaledVehicle.position).not.toEqual(before.position);
            expect(signaledVehicle.position!.x).toBeCloseTo(
                sourcePosition.x,
                3,
            );
            expect(signaledVehicle.position!.z).toBeCloseTo(
                sourcePosition.z,
                3,
            );
            expect(simulation.getLaneChange('car')?.progress).toBe(0);
            expect(simulation.getLaneChange('car')?.phase).toBe('signaling');

            simulation.advance(0.1);
            const activeManeuver = simulation.getLaneChange('car')!;
            const actualEntry = sampleVehiclePath(activeManeuver.metrics, 0);
            const actualVehicle = simulation.getVehicle('car')!;
            expect(activeManeuver.phase).toBe('executing');
            expect(actualEntry.position.x).toBeCloseTo(
                actualVehicle.position!.x,
                8,
            );
            expect(actualEntry.position.z).toBeCloseTo(
                actualVehicle.position!.z,
                8,
            );
            expect(actualEntry.headingRadians).toBeCloseTo(
                actualVehicle.headingRadians,
                8,
            );
            expect(simulation.getVehicleSignals().get('car')?.turnSignal).toBe(
                direction,
            );

            const actualDuration: number =
                activeManeuver.metrics.length / actualVehicle.speed;
            for (
                let step = 0;
                step < 100 && simulation.getLaneChange('car') !== null;
                step += 1
            ) {
                simulation.advance(0.1);
            }
            expect(simulation.getLaneChange('car')).toBeNull();
            expect(actualDuration).toBeGreaterThanOrEqual(1.7);
            expect(actualDuration).toBeLessThanOrEqual(2.3);
            expect(simulation.getVehicleSignals().get('car')?.turnSignal).toBe(
                null,
            );
        },
    );

    it.each([
        [false, 'left'],
        [false, 'right'],
        [true, 'left'],
        [true, 'right'],
    ] as const)(
        'executes a curved=%s %s maneuver and preserves its destination',
        (curved, direction) => {
            const fixture = createFixture(curved, direction);
            const simulation = fixture.simulation;
            simulation.advance(1);
            const before = simulation.getVehicle('car')!;
            expect(simulation.requestLaneChange('car', direction, 6)).toEqual({
                success: true,
            });
            const initialManeuver = simulation.getLaneChange('car')!;
            const entry = sampleVehiclePath(initialManeuver.metrics, 0);
            const exit = sampleVehiclePath(
                initialManeuver.metrics,
                initialManeuver.metrics.length,
            );
            const continuation = sampleVehiclePath(
                initialManeuver.continuationPaths[0].metrics,
                0,
            );
            expect(entry.position.x).toBeCloseTo(before.position!.x, 8);
            expect(entry.position.z).toBeCloseTo(before.position!.z, 8);
            expect(entry.headingRadians).toBeCloseTo(before.headingRadians, 8);
            expect(exit.position.x).toBeCloseTo(continuation.position.x, 8);
            expect(exit.position.z).toBeCloseTo(continuation.position.z, 8);
            expect(exit.headingRadians).toBeCloseTo(
                continuation.headingRadians,
                8,
            );
            expect(simulation.spawn('other', fixture.route)).toBeNull();
            expect(simulation.requestLaneChange('car', direction, 6)).toEqual({
                success: false,
                reason: 'already-active',
            });
            let sawIntermediate = false;
            let sawBetweenLanes = false;
            let previous = before;
            for (
                let step = 0;
                step < 100 && simulation.getLaneChange('car') !== null;
                step += 1
            ) {
                const beforeStep = simulation.getLaneChange('car')!;
                simulation.advance(0.1);
                const current = simulation.getVehicle('car')!;
                expect(
                    Math.hypot(
                        current.position!.x - previous.position!.x,
                        current.position!.z - previous.position!.z,
                    ),
                ).toBeLessThan(0.3);
                expect(
                    Math.abs(
                        Math.atan2(
                            Math.sin(
                                current.headingRadians -
                                    previous.headingRadians,
                            ),
                            Math.cos(
                                current.headingRadians -
                                    previous.headingRadians,
                            ),
                        ),
                    ),
                ).toBeLessThan(0.15);
                previous = current;
                const maneuver = simulation.getLaneChange('car');
                if (maneuver === null) {
                    // A shortfall within the distance tolerance snaps to the end.
                    const unusedDistance = Math.max(
                        before.speed * 0.1 -
                            (beforeStep.metrics.length - beforeStep.progress),
                        0,
                    );
                    expect(current.progress).toBeCloseTo(unusedDistance, 6);
                }
                if (maneuver !== null && maneuver.progress > 0) {
                    sawIntermediate = true;
                    expect(maneuver.progress).toBeLessThan(
                        maneuver.metrics.length,
                    );
                    expect(maneuver.continuation.destination).toEqual(
                        fixture.destination,
                    );
                    if (
                        !curved &&
                        maneuver.progress > maneuver.metrics.length * 0.4 &&
                        maneuver.progress < maneuver.metrics.length * 0.6
                    ) {
                        const targetZ = fixture.target.centerline[0].z;
                        const sourceZ = before.position!.z;
                        expect(current.position!.z).toBeGreaterThan(
                            Math.min(sourceZ, targetZ),
                        );
                        expect(current.position!.z).toBeLessThan(
                            Math.max(sourceZ, targetZ),
                        );
                        sawBetweenLanes = true;
                    }
                }
            }
            expect(sawIntermediate).toBe(true);
            if (!curved) expect(sawBetweenLanes).toBe(true);
            const after = simulation.getVehicle('car')!;
            expect(simulation.getLaneChange('car')).toBeNull();
            expect(after.path?.id).toBe(fixture.target.id);
            expect(after.id).toBe(before.id);
            expect(after.speed).toBeCloseTo(before.speed, 6);
            simulation.advance(1);
            expect(simulation.getVehicle('car')!.position).not.toEqual(
                after.position,
            );
            expect(fixture.destination).toEqual(fixture.route.destination);
            for (
                let index = 0;
                index < 4000 &&
                simulation.getVehicle('car')?.movementState !== 'completed';
                index += 1
            ) {
                simulation.advance(0.1);
            }
            const completed = simulation.getVehicle('car')!;
            expect(completed.movementState).toBe('completed');
            expect(completed.path?.id).toBe(fixture.destination.laneId);
        },
    );

    it('pauses and resets an active maneuver', () => {
        const fixture = createFixture(false, 'left');
        fixture.simulation.advance(1);
        expect(
            fixture.simulation.requestLaneChange('car', 'left', 6).success,
        ).toBe(true);
        fixture.simulation.advance(0.5);
        fixture.simulation.pause();
        const paused = fixture.simulation.getVehicle('car');
        const progress = fixture.simulation.getLaneChange('car')!.progress;
        fixture.simulation.advance(3);
        expect(fixture.simulation.getVehicle('car')).toEqual(paused);
        expect(fixture.simulation.getLaneChange('car')!.progress).toBe(
            progress,
        );
        fixture.simulation.resume();
        fixture.simulation.advance(0.2);
        expect(
            fixture.simulation.getLaneChange('car')!.progress,
        ).toBeGreaterThan(progress);
        fixture.simulation.reset();
        expect(fixture.simulation.getLaneChange('car')).toBeNull();
        expect(fixture.simulation.spawn('car', fixture.route)).not.toBeNull();
    });

    it('cancels a signaling maneuver when a new solid marking is applied', () => {
        const fixture = createFixture(false, 'left');
        const simulation = fixture.simulation;
        simulation.advance(1);
        expect(simulation.requestLaneChange('car', 'left', 6).success).toBe(
            true,
        );
        const beforeEdit = simulation.getVehicle('car')!;
        const source = fixture.graph.lanes.find(
            (lane) => lane.id === beforeEdit.path?.id,
        )!;
        const target = fixture.graph.lanes.find(
            (lane) =>
                lane.segmentId === source.segmentId &&
                lane.direction === source.direction &&
                lane.index === source.index + 1,
        )!;
        const divider = findLaneChangeDivider(source, target);
        if (divider === undefined) {
            throw new Error('Expected an editable lane divider.');
        }
        const markedNetwork = applyLongitudinalMarkingEdit(fixture.network, {
            boundary: divider.id,
            configuration: { pattern: 'double-solid' },
            endDistance: 40,
            role: 'lane-divider',
            segmentId: source.segmentId,
            startDistance: 0,
        });
        if (markedNetwork === null) {
            throw new Error('Expected a valid marking edit.');
        }
        const markedGraph = buildLaneGraph(markedNetwork);

        const reconciled = simulation.reconcileLaneGraph(
            markedGraph,
            {},
            createLaneChangeGeometry(markedNetwork, markedGraph),
        );

        expect(reconciled.getVehicle('car')?.position).toEqual(
            beforeEdit.position,
        );
        expect(reconciled.getVehicleRoute('car')?.destination).toEqual(
            fixture.destination,
        );
        expect(reconciled.getLaneChange('car')).toBeNull();
        expect(reconciled.getLaneChangeReservations()).toEqual([]);
        expect(reconciled.requestLaneChange('car', 'left', 6)).toEqual({
            success: false,
            reason: 'prohibited-marking',
        });
    });

    it('keeps an executing vehicle on its trajectory while a disconnected road is built', () => {
        const fixture = createFixture(false, 'left');
        const simulation = fixture.simulation;
        startExecutingLaneChange(fixture);
        const beforeEdit = simulation.getVehicle('car')!;
        const maneuverBeforeEdit = simulation.getLaneChange('car')!;
        const builtNetwork = connectRoad(
            fixture.network,
            { x: 120, z: 120 },
            { x: 160, z: 120 },
            'two-lane',
        );
        const builtGraph = buildLaneGraph(builtNetwork);

        const reconciled = simulation.reconcileLaneGraph(
            builtGraph,
            {},
            createLaneChangeGeometry(builtNetwork, builtGraph),
        );

        expect(reconciled.getVehicle('car')?.position).toEqual(
            beforeEdit.position,
        );
        expect(reconciled.getLaneChange('car')?.progress).toBe(
            maneuverBeforeEdit.progress,
        );
        expect(reconciled.getVehicleRoute('car')?.destination).toEqual(
            fixture.destination,
        );
        reconciled.advance(0.1);
        expect(
            Math.hypot(
                (reconciled.getVehicle('car')?.position?.x ?? 0) -
                    beforeEdit.position!.x,
                (reconciled.getVehicle('car')?.position?.z ?? 0) -
                    beforeEdit.position!.z,
            ),
        ).toBeLessThan(0.3);
    });

    it('preserves an executing trajectory across a marking edit and applies the new marking to later maneuvers', () => {
        const fixture = createFixture(false, 'left');
        const simulation = fixture.simulation;
        startExecutingLaneChange(fixture);
        const beforeEdit = simulation.getVehicle('car')!;
        const maneuverBeforeEdit = simulation.getLaneChange('car')!;
        const source = fixture.graph.lanes.find(
            (lane) => lane.id === beforeEdit.path?.id,
        )!;
        const target = fixture.graph.lanes.find(
            (lane) => lane.id === maneuverBeforeEdit.targetLaneId,
        )!;
        const divider = findLaneChangeDivider(source, target);
        if (divider === undefined) {
            throw new Error('Expected an editable lane divider.');
        }
        const markedNetwork = applyLongitudinalMarkingEdit(fixture.network, {
            boundary: divider.id,
            configuration: { pattern: 'double-solid' },
            endDistance: 40,
            role: 'lane-divider',
            segmentId: source.segmentId,
            startDistance: 0,
        });
        if (markedNetwork === null) {
            throw new Error('Expected a valid marking edit.');
        }
        const markedGraph = buildLaneGraph(markedNetwork);

        const reconciled = simulation.reconcileLaneGraph(
            markedGraph,
            {},
            createLaneChangeGeometry(markedNetwork, markedGraph),
        );

        expect(reconciled.getVehicle('car')?.position).toEqual(
            beforeEdit.position,
        );
        expect(reconciled.getLaneChange('car')?.progress).toBe(
            maneuverBeforeEdit.progress,
        );
        expect(reconciled.getVehicleRoute('car')?.destination).toEqual(
            fixture.destination,
        );
        expect(reconciled.getLaneChangeReservations()).toHaveLength(1);
        runUntilLaneChangeFinishes(reconciled);

        expect(reconciled.getVehicle('car')?.path?.id).toBe(
            maneuverBeforeEdit.targetLaneId,
        );
        expect(reconciled.getLaneChangeReservations()).toEqual([]);
        expect(reconciled.requestLaneChange('car', 'right', 6)).toEqual({
            success: false,
            reason: 'prohibited-marking',
        });
    });

    it('finishes an executing maneuver after a lane connector edit and waits at its target when the route is disconnected', () => {
        const fixture = createFixture(false, 'left');
        const simulation = fixture.simulation;
        startExecutingLaneChange(fixture);
        const beforeEdit = simulation.getVehicle('car')!;
        const targetLaneId = simulation.getLaneChange('car')!.targetLaneId;
        const connectorRemovedGraph: LaneGraph = {
            ...fixture.graph,
            connections: [],
            lanes: createLanesWithConnectivity(fixture.graph.lanes, []),
            trajectories: [],
        };
        const edited = simulation.reconcileLaneGraph(
            connectorRemovedGraph,
            {},
            createLaneChangeGeometry(fixture.network, connectorRemovedGraph),
        );

        expect(edited.getVehicle('car')?.position).toEqual(beforeEdit.position);
        expect(edited.getLaneChange('car')?.phase).toBe('executing');
        expect(edited.getLaneChange('car')?.continuationShouldPause).toBe(true);
        runUntilLaneChangeFinishes(edited);

        expect(edited.getVehicle('car')?.movementState).toBe('paused');
        expect(edited.getVehicle('car')?.path?.id).toBe(targetLaneId);
        expect(edited.getVehicleRoute('car')?.destination).toEqual(
            fixture.destination,
        );
        expect(edited.getLaneChangeReservations()).toEqual([]);

        const restored = edited.reconcileLaneGraph(
            fixture.graph,
            {},
            createLaneChangeGeometry(fixture.network, fixture.graph),
        );
        expect(restored.getVehicle('car')?.movementState).toBe('running');
        expect(restored.getVehicleRoute('car')?.destination).toEqual(
            fixture.destination,
        );
    });

    it('continues when a side road splits the active road and when Undo joins it again', () => {
        const fixture = createFixture(false, 'left', true);
        startExecutingLaneChange(fixture);
        const { network, graph } = buildSideRoad(fixture.network, 30);
        const steps = [
            { graph, network },
            { graph: fixture.graph, network: fixture.network },
        ];
        let simulation = fixture.simulation;

        for (const step of steps) {
            const vehicle = simulation.getVehicle('car')!;
            const maneuver = simulation.getLaneChange('car')!;
            simulation = simulation.reconcileLaneGraph(
                step.graph,
                {},
                createLaneChangeGeometry(step.network, step.graph),
            );

            expect(simulation.getVehicle('car')?.position).toEqual(
                vehicle.position,
            );
            expect(simulation.getVehicle('car')?.speed).toBe(vehicle.speed);
            expect(simulation.getVehicle('car')?.movementState).toBe('running');
            expect(simulation.getLaneChange('car')?.progress).toBe(
                maneuver.progress,
            );
            expect(simulation.getLaneChangeReservations()).toHaveLength(1);
            simulation.advance(0.5);
            expect(
                simulation.getLaneChange('car')?.progress ?? 0,
            ).toBeGreaterThan(maneuver.progress);
        }

        expect(simulation.getVehicleRoute('car')?.destination).toEqual(
            fixture.destination,
        );
        runUntilLaneChangeFinishes(simulation);
        expectTripToEnd(simulation);
    });

    it.each([4, 6, 8, 10])(
        'joins a lane when a junction at %s m cuts the lane change',
        (junctionX) => {
            const fixture = createFixture(false, 'left', true);
            startExecutingLaneChange(fixture);
            fixture.simulation.advance(1);
            expect(fixture.simulation.getLaneChange('car')?.phase).toBe(
                'executing',
            );
            const before = fixture.simulation.getVehicle('car')!;
            const { network, graph } = buildSideRoad(
                fixture.network,
                junctionX,
            );
            const edited = fixture.simulation.reconcileLaneGraph(
                graph,
                {},
                createLaneChangeGeometry(network, graph),
            );
            const vehicle = edited.getVehicle('car')!;

            expect(vehicle.movementState).toBe('running');
            expect(vehicle.speed).toBeCloseTo(before.speed);
            expect(
                Math.hypot(
                    vehicle.position!.x - before.position!.x,
                    vehicle.position!.z - before.position!.z,
                ),
            ).toBeLessThanOrEqual(fixture.target.width / 2 + 0.05);
            expectTripToEnd(edited);
        },
    );

    it('finishes a lane change toward the nearest exit when its destination is removed', () => {
        const fixture = createFixture(false, 'left', true);
        startExecutingLaneChange(fixture);
        const destinationSegmentId = fixture.graph.lanes.find(
            ({ id }) => id === fixture.destination.laneId,
        )?.segmentId;
        expect(destinationSegmentId).not.toBe(fixture.target.segmentId);
        const network = {
            ...fixture.network,
            segments: fixture.network.segments.filter(
                ({ id }) => id !== destinationSegmentId,
            ),
        };
        const graph = buildLaneGraph(network);
        const edited = fixture.simulation.reconcileLaneGraph(
            graph,
            {},
            createLaneChangeGeometry(network, graph),
        );

        expect(edited.getLaneChange('car')?.phase).toBe('executing');
        expect(edited.getVehicle('car')?.movementState).toBe('running');
        runUntilLaneChangeFinishes(edited);
        expect(edited.getVehicle('car')?.movementState).toBe('running');
        expect(edited.getVehicleRoute('car')?.destination).not.toEqual(
            fixture.destination,
        );
    });

    it('removes a vehicle that changes lanes on a removed road', () => {
        const fixture = createFixture(false, 'left');
        startExecutingLaneChange(fixture);
        const removal = removeRoadSection(
            fixture.network,
            fixture.target.segmentId,
            { x: 20, z: 0 },
            100,
        );
        if (!removal.success) {
            throw new Error('Expected the active road to be removable.');
        }
        const graph = buildLaneGraph(removal.network);
        const edited = fixture.simulation.reconcileLaneGraph(
            graph,
            {},
            createLaneChangeGeometry(removal.network, graph),
        );

        expect(edited.getVehicle('car')).toBeNull();
        expect(edited.getLaneChange('car')).toBeNull();
        expect(edited.getLaneChangeReservations()).toEqual([]);
    });

    it('cancels only during signaling and restores the route indicator', () => {
        const fixture = createFixture(false, 'left');
        const control = createFixture(false, 'left');
        const simulation = fixture.simulation;
        simulation.advance(1);
        control.simulation.advance(1);
        const routeSignal = simulation
            .getVehicleSignals()
            .get('car')?.turnSignal;
        const direction = routeSignal === 'left' ? 'right' : 'left';
        const before = simulation.getVehicle('car')!;

        expect(simulation.requestLaneChange('car', direction, 6).success).toBe(
            true,
        );
        expect(simulation.getVehicleSignals().get('car')?.turnSignal).toBe(
            direction,
        );
        simulation.advance(0.2);
        control.simulation.advance(0.2);
        expect(simulation.getVehicle('car')?.position).not.toEqual(
            before.position,
        );
        expect(simulation.cancelLaneChange('car')).toBe(true);
        expect(simulation.getLaneChange('car')).toBeNull();
        expect(simulation.getVehicleSignals().get('car')?.turnSignal).toBe(
            control.simulation.getVehicleSignals().get('car')?.turnSignal,
        );
        expect(simulation.cancelLaneChange('car')).toBe(false);

        expect(simulation.requestLaneChange('car', direction, 6).success).toBe(
            true,
        );
        simulation.advance(0.5);
        expect(simulation.getLaneChange('car')?.phase).toBe('executing');
        expect(simulation.cancelLaneChange('car')).toBe(false);
        expect(simulation.getVehicleSignals().get('car')?.turnSignal).toBe(
            direction,
        );

        simulation.reset();
        expect(simulation.getLaneChange('car')).toBeNull();
        expect(simulation.getVehicleSignals().has('car')).toBe(false);
        expect(simulation.spawn('car', fixture.route)).not.toBeNull();
        expect(simulation.getVehicleSignals().get('car')?.turnSignal).toBe(
            routeSignal,
        );
    });

    it('freezes signaling time and indicator state while paused', () => {
        const fixture = createFixture(true, 'left');
        const simulation = fixture.simulation;
        simulation.advance(1);
        expect(simulation.requestLaneChange('car', 'left', 6).success).toBe(
            true,
        );
        simulation.advance(0.2);
        simulation.pause();
        const pausedVehicle = simulation.getVehicle('car');
        const pausedManeuver = simulation.getLaneChange('car');
        expect(pausedManeuver?.signalRemainingSeconds).toBeCloseTo(0.3, 5);
        expect(simulation.getVehicleSignals().get('car')?.turnSignal).toBe(
            'left',
        );

        simulation.advance(3);
        expect(simulation.getVehicle('car')).toEqual(pausedVehicle);
        expect(simulation.getLaneChange('car')).toEqual(pausedManeuver);
        expect(simulation.getVehicleSignals().get('car')?.turnSignal).toBe(
            'left',
        );

        simulation.resume();
        simulation.advance(0.1);
        expect(
            simulation.getLaneChange('car')!.signalRemainingSeconds,
        ).toBeLessThan(pausedManeuver!.signalRemainingSeconds);
        expect(simulation.getVehicleSignals().get('car')?.turnSignal).toBe(
            'left',
        );
    });

    it('uses deterministic fixed steps across elapsed-time partitions', () => {
        const first = createFixture(true, 'left').simulation;
        const second = createFixture(true, 'left').simulation;
        first.advance(1);
        second.advance(1);
        expect(first.requestLaneChange('car', 'left', 6).success).toBe(true);
        expect(second.requestLaneChange('car', 'left', 6).success).toBe(true);
        first.advance(2);
        for (let index = 0; index < 20; index += 1) second.advance(0.1);
        expect(first.getVehicle('car')).toEqual(second.getVehicle('car'));
        expect(first.getLaneChange('car')).toEqual(second.getLaneChange('car'));
    });

    it('rejects requests without authorization or with multiple vehicles', () => {
        const fixture = createFixture(false, 'left');
        const normal = new VehicleSimulation(fixture.graph);
        expect(normal.spawn('car', fixture.route)).not.toBeNull();
        expect(normal.requestLaneChange('car', 'left', 6)).toEqual({
            success: false,
            reason: 'disabled',
        });
        expect(
            fixture.simulation.spawn('second', fixture.route, 10),
        ).not.toBeNull();
        expect(fixture.simulation.requestLaneChange('car', 'left', 6)).toEqual({
            success: false,
            reason: 'single-vehicle-required',
        });
    });

    it('fails closed without matching effective marking geometry', () => {
        const fixture = createFixture(false, 'left');
        const layout = createRoadRenderLayout(fixture.network);
        const wrongLayout = { ...layout, sections: [] };
        const wrongSnapshot = createLaneChangeMarkingSnapshot(
            fixture.network,
            fixture.graph,
            wrongLayout,
            [],
            'US',
        );
        for (const markings of [undefined, wrongSnapshot]) {
            const simulation = new VehicleSimulation(fixture.graph, null, {
                experimentalLaneChangeLayout: layout,
                experimentalLaneChangeMarkings: markings,
                speed: 2,
            });
            expect(
                simulation.spawn('car', fixture.route, 0, 2, 2),
            ).not.toBeNull();
            expect(simulation.requestLaneChange('car', 'left', 6)).toEqual({
                success: false,
                reason: 'unknown-geometry',
            });
        }
    });

    it('uses detached geometry and does not expose mutable maneuver state', () => {
        const fixture = createFixture(false, 'left');
        const graph = structuredClone(fixture.graph);
        const layout = structuredClone(createRoadRenderLayout(fixture.network));
        const simulation = new VehicleSimulation(graph, null, {
            experimentalLaneChangeLayout: layout,
            experimentalLaneChangeMarkings: createLaneChangeMarkingSnapshot(
                fixture.network,
                graph,
                layout,
                [],
                'US',
            ),
            speed: 2,
        });
        expect(simulation.spawn('car', fixture.route, 0, 2, 2)).not.toBeNull();
        Reflect.set(graph, 'lanes', []);
        Reflect.set(layout, 'sections', []);
        simulation.advance(1);
        expect(simulation.requestLaneChange('car', 'left', 6).success).toBe(
            true,
        );
        const snapshot = simulation.getLaneChange('car')!;
        Reflect.set(snapshot, 'progress', 99);
        expect(simulation.getLaneChange('car')!.progress).toBe(0);
    });

    it('does not redirect a vehicle when the original destination is unreachable', () => {
        const network = connectRoad(
            createRoadNetwork(),
            { x: 0, z: 0 },
            { x: 40, z: 0 },
            'four-lane',
        );
        const graph = buildLaneGraph(network);
        const source = graph.lanes.find(
            (lane) => lane.direction === 'forward' && lane.index === 0,
        )!;
        const route = findShortestRoute(
            graph,
            { laneId: source.id, distance: 5 },
            { laneId: source.id, distance: 35 },
        );
        expect(route.success).toBe(true);
        if (!route.success) return;
        const simulation = new VehicleSimulation(graph, null, {
            experimentalLaneChangeLayout: createRoadRenderLayout(network),
            experimentalLaneChangeMarkings: createLaneChangeMarkingSnapshot(
                network,
                graph,
                createRoadRenderLayout(network),
                [],
                'US',
            ),
        });
        expect(simulation.spawn('car', route.route)).not.toBeNull();
        const before = simulation.getVehicle('car');
        expect(simulation.requestLaneChange('car', 'left', 6)).toEqual({
            success: false,
            reason: 'unreachable-destination',
        });
        expect(simulation.getVehicle('car')).toEqual(before);
        expect(simulation.getLaneChange('car')).toBeNull();
        expect(simulation.requestLaneChange('car', 'right', 6)).toEqual({
            success: false,
            reason: 'no-adjacent-lane',
        });
    });
});

function createFixture(
    curved: boolean,
    direction: 'left' | 'right',
    isDestinationRemote: boolean = false,
) {
    let network: RoadNetwork = createRoadNetwork();
    network = connectRoad(
        network,
        { x: 0, z: 0 },
        { x: 40, z: 0 },
        'four-lane',
        curved ? { x: 20, z: 3 } : undefined,
    );
    for (const z of [-40, 0, 40]) {
        for (const x of [0, 40]) {
            if (z === 0 && x === 0) continue;
            network = connectRoad(
                network,
                { x, z },
                { x: x + 40, z },
                'two-lane',
            );
        }
    }
    for (const x of [0, 40, 80]) {
        for (const z of [-40, 0]) {
            network = connectRoad(
                network,
                { x, z },
                { x, z: z + 40 },
                'two-lane',
            );
        }
    }
    const graph = buildLaneGraph(network);
    const firstSegment = network.segments[0].id;
    const source: Lane = graph.lanes.find(
        (lane) =>
            lane.segmentId === firstSegment &&
            lane.direction === 'forward' &&
            lane.index === (direction === 'left' ? 0 : 1),
    )!;
    const target: Lane = graph.lanes.find(
        (lane) =>
            lane.segmentId === firstSegment &&
            lane.direction === 'forward' &&
            lane.index === (direction === 'left' ? 1 : 0),
    )!;
    for (const candidate of graph.lanes) {
        const isNearFirstRoad: boolean = [
            candidate.startNodeId,
            candidate.endNodeId,
        ].some((id) => [source.startNodeId, source.endNodeId].includes(id));
        if (isDestinationRemote && isNearFirstRoad) continue;
        const distance =
            createVehiclePathMetrics(candidate.centerline)!.length / 2;
        const destination = { laneId: candidate.id, distance };
        const originRoute = findShortestRoute(
            graph,
            { laneId: source.id, distance: 5 },
            destination,
        );
        const targetRoute = findShortestRoute(
            graph,
            { laneId: target.id, distance: 15 },
            destination,
        );
        if (!originRoute.success || !targetRoute.success) continue;
        const route = originRoute.route;
        const simulation = new VehicleSimulation(graph, null, {
            experimentalLaneChangeLayout: createRoadRenderLayout(network),
            experimentalLaneChangeMarkings: createLaneChangeMarkingSnapshot(
                network,
                graph,
                createRoadRenderLayout(network),
                [],
                'US',
            ),
            fixedStepSeconds: 0.1,
            speed: 2,
        });
        expect(simulation.spawn('car', route, 0, 2, 2)).not.toBeNull();
        return { simulation, route, target, destination, graph, network };
    }
    throw new Error('No common fixture destination');
}

function createLaneChangeGeometry(
    network: RoadNetwork,
    graph: ReturnType<typeof buildLaneGraph>,
) {
    const layout = createRoadRenderLayout(network);
    return {
        layout,
        markings: createLaneChangeMarkingSnapshot(
            network,
            graph,
            layout,
            [],
            'US',
        ),
    };
}

function startExecutingLaneChange(
    fixture: ReturnType<typeof createFixture>,
): void {
    fixture.simulation.advance(1);
    expect(fixture.simulation.requestLaneChange('car', 'left', 6).success).toBe(
        true,
    );
    fixture.simulation.advance(0.5);
    expect(fixture.simulation.getLaneChange('car')?.phase).toBe('executing');
}

function buildSideRoad(network: RoadNetwork, x: number) {
    const split = insertRoadSegment(
        network,
        null,
        { x, z: 0 },
        null,
        { x, z: -20 },
        'two-lane',
    );
    if (!split.success) throw new Error(split.error);
    return { graph: buildLaneGraph(split.network), network: split.network };
}

function expectTripToEnd(simulation: VehicleSimulation): void {
    for (
        let index = 0;
        index < 3000 &&
        simulation.getVehicle('car')?.movementState !== 'completed';
        index += 1
    ) {
        simulation.advance(0.1);
    }
    expect(simulation.getVehicle('car')?.movementState).toBe('completed');
}

function runUntilLaneChangeFinishes(simulation: VehicleSimulation): void {
    for (
        let index = 0;
        index < 200 && simulation.getLaneChange('car') !== null;
        index += 1
    ) {
        simulation.advance(0.1);
    }
    expect(simulation.getLaneChange('car')).toBeNull();
}
