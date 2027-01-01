import { describe, expect, it } from 'vitest';
import type { RoadProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { buildIntersectionConflicts } from '#/traffic/intersections/intersectionConflicts';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { DEFAULT_FIXED_STEP_SECONDS } from '#/traffic/vehicles/fixedStep';
import {
    auditVehicleCollisionStep,
    createVehicleCollisionAudit,
} from '#/traffic/vehicles/vehicleCollisionAudit';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { createTrafficSignalPlacements } from '#/traffic/signals/trafficSignalPlacement';
import { getDisplayedSignalIndication } from '#/traffic/signals/trafficSignalPresentation';
import {
    generateAutomaticSignalProgram,
    validateTrafficSignalController,
} from '#/traffic/signals/trafficSignalProgram';
import { TrafficSignalRuntime } from '#/traffic/signals/trafficSignalRuntime';

const NODES: RoadNetwork['nodes'] = [
    { id: 'west', point: { x: -12, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 12, z: 0 } },
    { id: 'north', point: { x: 0, z: 12 } },
    { id: 'south', point: { x: 0, z: -12 } },
];

function makeNetwork(profile: RoadProfile): RoadNetwork {
    return {
        nodes: NODES,
        segments: [
            {
                id: 'west-road',
                startNodeId: 'west',
                endNodeId: 'center',
                profile,
            },
            {
                id: 'east-road',
                startNodeId: 'center',
                endNodeId: 'east',
                profile,
            },
            {
                id: 'north-road',
                startNodeId: 'center',
                endNodeId: 'north',
                profile,
            },
            {
                id: 'south-road',
                startNodeId: 'south',
                endNodeId: 'center',
                profile,
            },
        ],
    };
}

const TWO_LANE = makeNetwork('two-lane');
const FIXTURES: readonly [string, RoadNetwork][] = [
    ['two-lane crossing', TWO_LANE],
    ['four-lane crossing', makeNetwork('four-lane')],
    ['T junction', { ...TWO_LANE, segments: TWO_LANE.segments.slice(0, 3) }],
    ['one-way crossing', makeNetwork('one-way-one-lane')],
    ['asymmetric 1+2 crossing', makeNetwork('asymmetric-1-forward-2-backward')],
    ['asymmetric 2+1 crossing', makeNetwork('asymmetric-2-forward-1-backward')],
    ['asymmetric 2+3 crossing', makeNetwork('asymmetric-2-forward-3-backward')],
    ['asymmetric 3+2 crossing', makeNetwork('asymmetric-3-forward-2-backward')],
    [
        'mixed profile crossing',
        {
            ...TWO_LANE,
            segments: TWO_LANE.segments.map((segment, index) => ({
                ...segment,
                profile: index % 2 === 0 ? 'four-lane' : 'two-lane',
            })),
        },
    ],
    [
        'angled crossing',
        {
            ...TWO_LANE,
            nodes: NODES.map((node) =>
                node.id === 'north'
                    ? { ...node, point: { x: 5, z: 12 } }
                    : node,
            ),
        },
    ],
    [
        'restricted lane',
        {
            ...TWO_LANE,
            markingConfiguration: {
                crosswalks: [],
                laneMovements: [
                    {
                        nodeId: 'center',
                        segmentId: 'west-road',
                        direction: 'forward',
                        laneIndex: 0,
                        mode: 'custom',
                        allowedMovements: ['straight'],
                        arrowVisibility: 'visible',
                    },
                ],
            },
        },
    ],
    [
        'explicit lane connector',
        {
            ...TWO_LANE,
            markingConfiguration: {
                crosswalks: [],
                laneMovements: [
                    {
                        nodeId: 'center',
                        segmentId: 'west-road',
                        direction: 'forward',
                        laneIndex: 0,
                        mode: 'explicit',
                        destinations: [
                            {
                                segmentId: 'east-road',
                                direction: 'forward',
                                laneIndex: 0,
                            },
                        ],
                        arrowVisibility: 'visible',
                    },
                ],
            },
        },
    ],
    [
        'short segment between junctions',
        {
            ...TWO_LANE,
            nodes: [
                ...NODES,
                { id: 'middle', point: { x: 5, z: 0 } },
                { id: 'side', point: { x: 5, z: 10 } },
            ],
            segments: [
                ...TWO_LANE.segments.filter(
                    (segment) => segment.id !== 'east-road',
                ),
                {
                    id: 'middle-road',
                    startNodeId: 'center',
                    endNodeId: 'middle',
                    profile: 'two-lane',
                },
                {
                    id: 'east-road',
                    startNodeId: 'middle',
                    endNodeId: 'east',
                    profile: 'two-lane',
                },
                {
                    id: 'side-road',
                    startNodeId: 'middle',
                    endNodeId: 'side',
                    profile: 'two-lane',
                },
            ],
        },
    ],
];

describe('automatic traffic signal audit fixtures', () => {
    it('shares a green between lanes that merge, and the lane nearer to the centre gives way', () => {
        const fixture = FIXTURES.find(
            ([name]) => name === 'mixed profile crossing',
        );
        if (fixture === undefined) throw new Error('Expected mixed fixture.');
        // The player keeps the inner lane going straight into the one lane.
        const graph = buildLaneGraph({
            ...fixture[1],
            markingConfiguration: {
                crosswalks: [],
                laneMovements: [
                    {
                        nodeId: 'center',
                        segmentId: 'west-road',
                        direction: 'forward',
                        laneIndex: 1,
                        mode: 'custom',
                        allowedMovements: ['straight', 'left'],
                        arrowVisibility: 'visible',
                    },
                ],
            },
        });
        const result = generateAutomaticSignalProgram(graph, 'center');
        if (!result.success) throw new Error('Expected signal program.');
        const lanesById = new Map(graph.lanes.map((lane) => [lane.id, lane]));
        const kindByLaneIndex = graph.connections
            .filter(({ id, movement, sourceLaneId }) => {
                const lane = lanesById.get(sourceLaneId);
                return (
                    movement === 'straight' &&
                    lane?.segmentId === 'west-road' &&
                    result.controller.phases.some((phase) =>
                        phase.movementConnectionIds.includes(id),
                    )
                );
            })
            .map(({ id, sourceLaneId }) => [
                lanesById.get(sourceLaneId)?.index,
                result.controller.movementPermissions?.find(
                    ({ connectionId }) => connectionId === id,
                )?.kind,
            ]);

        expect(result.controller.phases).toHaveLength(2);
        expect(kindByLaneIndex.sort()).toEqual([
            [0, 'protected'],
            [1, 'permissive'],
        ]);
        expect(
            validateTrafficSignalController(graph, result.controller),
        ).toBeNull();
    });

    it.each([
        [
            'wide sides that face each other',
            'asymmetric-3-forward-2-backward',
            'asymmetric-2-forward-3-backward',
        ],
        [
            'a road that narrows behind the junction',
            'asymmetric-3-forward-2-backward',
            'two-lane',
        ],
    ] as const)(
        'moves traffic without a collision through signals with %s',
        (_name, west, east) => {
            const crossing = makeNetwork('two-lane');
            const network: RoadNetwork = {
                ...crossing,
                segments: crossing.segments.map((segment) => ({
                    ...segment,
                    profile:
                        segment.id === 'west-road'
                            ? west
                            : segment.id === 'east-road'
                              ? east
                              : segment.profile,
                })),
            };
            const graph = buildLaneGraph(network);
            const result = generateAutomaticSignalProgram(graph, 'center');
            if (!result.success) throw new Error('Expected signal program.');
            const simulation = new VehicleSimulation(graph, null, {
                trafficSignalControllers: [result.controller],
            });
            const generator = new AutomaticTrafficGenerator(graph, {
                maximumActiveVehicleCount: 20,
                seed: 7,
                spawnIntervalSeconds: 1.2,
            });
            const seenIds = new Set<string>();
            let audit = createVehicleCollisionAudit();

            for (
                let step: number = 0;
                step < 90 / DEFAULT_FIXED_STEP_SECONDS;
                step += 1
            ) {
                generator.advance(DEFAULT_FIXED_STEP_SECONDS, simulation);
                simulation.advance(DEFAULT_FIXED_STEP_SECONDS);
                const vehicles = simulation.getVehicles();
                audit = auditVehicleCollisionStep(audit, vehicles, step);
                for (const { id } of vehicles) seenIds.add(id);
            }

            expect(result.controller.phases).toHaveLength(2);
            expect(audit.physicalOverlapCount).toBe(0);
            expect(
                simulation.getTrafficDiagnostics().deadlockedVehicleIds,
            ).toEqual([]);
            expect(
                seenIds.size - simulation.getVehicles().length,
            ).toBeGreaterThan(20);
        },
        60_000,
    );

    it('honors explicit lane connector destinations without restoring excluded movements', () => {
        const fixture = FIXTURES.find(
            ([name]) => name === 'explicit lane connector',
        );
        if (fixture === undefined)
            throw new Error('Expected connector fixture.');
        const graph = buildLaneGraph(fixture[1]);
        const effective = graph.connections.filter(
            (connection) => connection.sourceLaneId === 'west-road:forward:0',
        );
        expect(effective).toHaveLength(1);
        expect(effective[0].targetLaneId).toBe('east-road:forward:0');
        const result = generateAutomaticSignalProgram(graph, 'center');
        if (!result.success) throw new Error('Expected signal program.');
        const generatedIds = result.controller.phases.flatMap(
            (phase) => phase.movementConnectionIds,
        );
        expect(generatedIds).toContain(effective[0].id);
        expect(
            graph.excludedByMovementRestrictionConnectionIds?.some((id) =>
                generatedIds.includes(id),
            ),
        ).toBe(false);
    });
    it('does not depend on graph collection order or world-axis rotation', () => {
        const network: RoadNetwork = {
            ...TWO_LANE,
            nodes: TWO_LANE.nodes.map((node) => ({
                ...node,
                point: {
                    x: (node.point.x - node.point.z) / Math.SQRT2,
                    z: (node.point.x + node.point.z) / Math.SQRT2,
                },
            })),
        };
        const graph = buildLaneGraph(network);
        const result = generateAutomaticSignalProgram(graph, 'center');
        expect(result.success).toBe(true);
        if (!result.success) throw new Error('Expected signal program.');
        expect(result.controller.phases).toHaveLength(2);
        expect(
            generateAutomaticSignalProgram(
                {
                    ...graph,
                    lanes: [...graph.lanes].reverse(),
                    connections: [...graph.connections].reverse(),
                    trajectories: [...graph.trajectories].reverse(),
                },
                'center',
            ),
        ).toEqual(result);
    });
    it('keeps advancing after the last vehicle completes its route', () => {
        const graph = buildLaneGraph(TWO_LANE);
        const generated = generateAutomaticSignalProgram(graph, 'center');
        if (!generated.success) throw new Error('Expected signal program.');
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [generated.controller],
        });
        expect(
            simulation.spawn('vehicle', {
                steps: [{ kind: 'lane', id: 'west-road:forward:0' }],
            }),
        ).not.toBeNull();
        simulation.advance(25);
        expect(simulation.getVehicle('vehicle')?.movementState).toBe(
            'completed',
        );
        expect(simulation.getTrafficSignalSnapshot('center')).toMatchObject({
            phaseIndex: 1,
            interval: 'green',
            remainingSeconds: 15,
        });
    });

    it('advances signal timing without vehicles and freezes it while paused', () => {
        const graph = buildLaneGraph(TWO_LANE);
        const generated = generateAutomaticSignalProgram(graph, 'center');
        if (!generated.success) throw new Error('Expected signal program.');
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [generated.controller],
        });
        simulation.advance(2);
        expect(
            simulation.getTrafficSignalSnapshot('center')?.remainingSeconds,
        ).toBeCloseTo(16);
        simulation.pause();
        simulation.advance(3);
        expect(
            simulation.getTrafficSignalSnapshot('center')?.remainingSeconds,
        ).toBeCloseTo(16);
        simulation.resume();
        simulation.advance(1);
        expect(
            simulation.getTrafficSignalSnapshot('center')?.remainingSeconds,
        ).toBeCloseTo(15);
    });

    it('uses the restricted lane connections instead of the automatic candidates', () => {
        const fixture = FIXTURES.find(([name]) => name === 'restricted lane');
        if (fixture === undefined)
            throw new Error('Expected restricted fixture.');
        const graph = buildLaneGraph(fixture[1]);
        const movements = graph.connections.filter(
            (connection) => connection.sourceLaneId === 'west-road:forward:0',
        );
        expect(movements.map((connection) => connection.movement)).toEqual([
            'straight',
        ]);
        expect(
            graph.excludedByMovementRestrictionConnectionIds?.length,
        ).toBeGreaterThan(0);
    });

    it('freezes the signal clock while the simulation is paused', () => {
        const graph = buildLaneGraph(TWO_LANE);
        const generated = generateAutomaticSignalProgram(graph, 'center');
        if (!generated.success) throw new Error('Expected signal program.');
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [generated.controller],
        });
        expect(
            simulation.spawn('vehicle', {
                steps: [{ kind: 'lane', id: 'west-road:forward:0' }],
            }),
        ).not.toBeNull();
        simulation.advance(2);
        const beforePause = simulation.getTrafficSignalSnapshot('center');
        simulation.pause();
        simulation.advance(30);
        expect(simulation.getTrafficSignalSnapshot('center')).toEqual(
            beforePause,
        );
        simulation.resume();
        simulation.advance(1);
        expect(
            simulation.getTrafficSignalSnapshot('center')?.remainingSeconds,
        ).toBeCloseTo((beforePause?.remainingSeconds ?? 0) - 1);
    });

    it('holds a green movement until its blocked receiving lane clears', () => {
        const graph = buildLaneGraph(TWO_LANE);
        const generated = generateAutomaticSignalProgram(graph, 'center');
        if (!generated.success) throw new Error('Expected signal program.');
        const connection = graph.connections.find((movement) =>
            generated.controller.phases[0].movementConnectionIds.includes(
                movement.id,
            ),
        );
        if (connection === undefined)
            throw new Error('Expected green movement.');
        const simulation = new VehicleSimulation(graph, null, {
            fixedStepSeconds: 0.02,
            trafficSignalControllers: [generated.controller],
        });
        expect(
            simulation.spawn(
                'blocker',
                { steps: [{ kind: 'lane', id: connection.targetLaneId }] },
                0.8,
                0,
                0,
            ),
        ).not.toBeNull();
        expect(
            simulation.spawn('approach', {
                steps: [
                    { kind: 'lane', id: connection.sourceLaneId },
                    { kind: 'connection', id: connection.id },
                    { kind: 'lane', id: connection.targetLaneId },
                ],
            }),
        ).not.toBeNull();
        simulation.advance(10);
        expect(simulation.getVehicle('approach')?.path?.kind).toBe('lane');
        expect(
            simulation.getJunctionMetrics().blockedExitAdmissionDenials,
        ).toBeGreaterThan(0);
        simulation.setVehicleDesiredSpeed('blocker', 2);
        simulation.advance(150);
        expect(simulation.getVehicle('approach')?.movementState).toBe(
            'completed',
        );
    });

    it('uses two phases for the straight-only symmetric crossing', () => {
        const completeGraph = buildLaneGraph(TWO_LANE);
        const graph = {
            ...completeGraph,
            connections: completeGraph.connections.filter(
                (connection) => connection.movement === 'straight',
            ),
        };
        const generated = generateAutomaticSignalProgram(graph, 'center');
        expect(generated.success).toBe(true);
        if (generated.success)
            expect(generated.controller.phases).toHaveLength(2);
    });

    it.each(FIXTURES)(
        'covers and displays effective movements at a %s',
        (_name, network) => {
            const graph = buildLaneGraph(network);
            const movements = graph.connections.filter(
                (connection) => connection.nodeId === 'center',
            );
            const conflictGraph = buildIntersectionConflicts(graph);
            const generated = generateAutomaticSignalProgram(graph, 'center');
            expect(generated.success).toBe(true);
            if (!generated.success) return;
            expect(conflictGraph.unresolvedMovements).toEqual([]);
            expect(generateAutomaticSignalProgram(graph, 'center')).toEqual(
                generated,
            );
            expect(
                validateTrafficSignalController(graph, generated.controller),
            ).toBeNull();
            const placements = createTrafficSignalPlacements(
                {
                    ...network,
                    trafficSignalControllers: [generated.controller],
                },
                graph,
            );
            expect(
                placements
                    .flatMap((placement) => placement.connectionIds)
                    .sort(),
            ).toEqual(movements.map((movement) => movement.id).sort());
            const runtime = new TrafficSignalRuntime(generated.controller);
            const cycle = generated.controller.phases.reduce(
                (seconds, phase) =>
                    seconds +
                    phase.greenSeconds +
                    generated.controller.yellowSeconds +
                    generated.controller.allRedSeconds,
                0,
            );
            const seenGreen = new Set<string>();
            for (let second = 0; second < cycle * 3; second += 1) {
                const snapshot = runtime.getSnapshot();
                for (const placement of placements) {
                    for (const connectionId of placement.connectionIds) {
                        expect(runtime.getIndication(connectionId)).toBe(
                            getDisplayedSignalIndication(
                                generated.controller,
                                snapshot,
                                placement.connectionId,
                            ),
                        );
                    }
                }
                for (const movement of movements) {
                    const indication = runtime.getIndication(movement.id);
                    const phase =
                        generated.controller.phases[snapshot?.phaseIndex ?? 0];
                    const expected =
                        phase.movementConnectionIds.includes(movement.id) &&
                        snapshot?.interval !== 'all-red'
                            ? snapshot?.interval
                            : 'red';
                    expect(indication).toBe(expected);
                    expect(
                        getDisplayedSignalIndication(
                            generated.controller,
                            snapshot,
                            movement.id,
                        ),
                    ).toBe(indication);
                    if (indication === 'green') seenGreen.add(movement.id);
                }
                runtime.advance(1);
            }
            expect([...seenGreen].sort()).toEqual(
                movements.map((movement) => movement.id).sort(),
            );
        },
    );
});
