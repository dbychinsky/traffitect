import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import {
    buildLaneGraph,
    type LaneConnection,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { createDemoVehicleRoute } from './demoRoute';
import type { VehicleRoute } from './vehicleModel';
import { VehicleSimulation } from './vehicleSimulation';

const NODES = [
    { id: 'west', point: { x: -10, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 10, z: 0 } },
    { id: 'north', point: { x: 0, z: 10 } },
    { id: 'south', point: { x: 0, z: -10 } },
    { id: 'far-east', point: { x: 20, z: 0 } },
    { id: 'far-north', point: { x: -10, z: 10 } },
] as const;

describe('VehicleSimulation', () => {
    it('spawns on the first directed lane of a valid route', () => {
        const graph: LaneGraph = createStraightGraph();
        const simulation = createSimulation(
            graph,
            createLaneRoute('road:forward:0'),
        );

        const vehicle = simulation.spawn('vehicle-1');

        expect(vehicle?.path).toEqual({ id: 'road:forward:0', kind: 'lane' });
        expect(vehicle?.position).toEqual({ x: -10, z: 0.3125 });
        expect(vehicle?.movementState).toBe('running');
    });

    it('advances only in fixed simulation steps', () => {
        const simulation = createSimulation(
            createStraightGraph(),
            createLaneRoute('road:forward:0'),
            2,
        );

        simulation.spawn('vehicle-1');
        simulation.advance(0.09);
        expect(simulation.getVehicle()?.position?.x).toBe(-10);

        simulation.advance(0.01);
        expect(simulation.getVehicle()?.position?.x).toBeCloseTo(-9.8);
    });

    it('maintains arc-length speed on a curved lane', () => {
        const graph = buildLaneGraph(
            createNetwork([
                createSegment('curve', 'west', 'east', 'two-lane', {
                    x: 0,
                    z: 6,
                }),
            ]),
        );
        const simulation = createSimulation(
            graph,
            createLaneRoute('curve:forward:0'),
            2,
        );

        simulation.spawn('vehicle-1');
        simulation.advance(0.1);
        const firstProgress: number | undefined =
            simulation.getVehicle()?.progress;
        simulation.advance(0.1);
        const secondProgress: number | undefined =
            simulation.getVehicle()?.progress;

        expect(firstProgress).toBeCloseTo(0.2);
        expect(secondProgress).toBeCloseTo(0.4);
    });

    it('calculates position and heading from the lane tangent', () => {
        const simulation = createSimulation(
            createStraightGraph(),
            createLaneRoute('road:forward:0'),
        );

        simulation.spawn('vehicle-1');

        expect(simulation.getVehicle()?.headingRadians).toBeCloseTo(0);
        expect(simulation.getVehicle()?.position?.z).toBeCloseTo(0.3125);
    });

    it('transitions from a lane to its actual junction trajectory', () => {
        const graph: LaneGraph = createTurnGraph();
        const connection: LaneConnection = findConnection(
            graph,
            'north-road:backward:0',
            'west-road:backward:0',
        );
        const simulation = createSimulation(
            graph,
            createRoute(
                'north-road:backward:0',
                connection.id,
                'west-road:backward:0',
            ),
        );

        simulation.spawn('vehicle-1');
        simulation.advance(5.1);

        expect(simulation.getVehicle()?.path).toEqual({
            id: connection.id,
            kind: 'connection',
        });
        expect(
            Math.abs(simulation.getVehicle()?.headingRadians ?? 0),
        ).toBeGreaterThan(0.1);
    });

    it('continues from a junction trajectory onto its destination lane', () => {
        const graph: LaneGraph = createTurnGraph();
        const connection: LaneConnection = findConnection(
            graph,
            'north-road:backward:0',
            'west-road:backward:0',
        );
        const simulation = createSimulation(
            graph,
            createRoute(
                'north-road:backward:0',
                connection.id,
                'west-road:backward:0',
            ),
        );

        simulation.spawn('vehicle-1');
        simulation.advance(6);

        expect(simulation.getVehicle()?.path).toEqual({
            id: 'west-road:backward:0',
            kind: 'lane',
        });
        expect(simulation.getVehicle()?.position?.x).toBeLessThan(0);
    });

    it('traverses two consecutive valid junction connections', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('north-road', 'center', 'north'),
                createSegment('west-road', 'west', 'center'),
                createSegment('north-west-road', 'west', 'far-north'),
            ]),
        );
        const firstConnection: LaneConnection = findConnection(
            graph,
            'north-road:backward:0',
            'west-road:backward:0',
        );
        const secondConnection: LaneConnection = findConnection(
            graph,
            'west-road:backward:0',
            'north-west-road:forward:0',
        );
        const simulation = createSimulation(
            graph,
            createRoute(
                'north-road:backward:0',
                firstConnection.id,
                'west-road:backward:0',
                secondConnection.id,
                'north-west-road:forward:0',
            ),
            20,
        );

        simulation.spawn('vehicle-1');
        simulation.advance(1.6);

        expect(simulation.getVehicle()?.path).toEqual({
            id: 'north-west-road:forward:0',
            kind: 'lane',
        });
    });

    it('keeps position and heading continuous across a valid path transition', () => {
        const graph: LaneGraph = createTurnGraph();
        const connection: LaneConnection = findConnection(
            graph,
            'north-road:backward:0',
            'west-road:backward:0',
        );
        const simulation = new VehicleSimulation(
            graph,
            createRoute(
                'north-road:backward:0',
                connection.id,
                'west-road:backward:0',
            ),
            { fixedStepSeconds: 0.02, speed: 2 },
        );

        simulation.spawn('vehicle-1');
        let previousPosition = simulation.getVehicle()?.position;
        let previousHeading = simulation.getVehicle()?.headingRadians ?? 0;
        let sawConnection = false;
        let sawTargetLane = false;

        for (let step: number = 0; step < 360; step += 1) {
            simulation.advance(0.02);
            const vehicle = simulation.getVehicle();

            if (vehicle?.position !== null && vehicle?.position !== undefined) {
                const positionDelta = Math.hypot(
                    vehicle.position.x -
                        (previousPosition?.x ?? vehicle.position.x),
                    vehicle.position.z -
                        (previousPosition?.z ?? vehicle.position.z),
                );
                const headingDelta = Math.abs(
                    Math.atan2(
                        Math.sin(vehicle.headingRadians - previousHeading),
                        Math.cos(vehicle.headingRadians - previousHeading),
                    ),
                );

                expect(positionDelta).toBeLessThanOrEqual(0.041);
                expect(headingDelta).toBeLessThan(0.5);
                previousPosition = vehicle.position;
                previousHeading = vehicle.headingRadians;
            }

            sawConnection ||= vehicle?.path?.id === connection.id;
            sawTargetLane ||= vehicle?.path?.id === 'west-road:backward:0';
        }

        expect(sawConnection).toBe(true);
        expect(sawTargetLane).toBe(true);
    });

    it('keeps a calculated partial route smooth through a junction', () => {
        const graph = createTurnGraph();
        const result = findShortestRoute(
            graph,
            { distance: 1, laneId: 'west-road:forward:0' },
            { distance: 5, laneId: 'north-road:forward:0' },
        );

        expect(result.success).toBe(true);

        if (!result.success) {
            return;
        }

        const simulation = new VehicleSimulation(
            graph,
            {
                destination: result.route.destination,
                start: result.route.start,
                steps: result.route.steps,
            },
            { fixedStepSeconds: 0.02, speed: 2 },
        );

        simulation.spawn('vehicle-1');
        let previousPosition = simulation.getVehicle()?.position;
        let previousHeading = simulation.getVehicle()?.headingRadians ?? 0;

        for (let step: number = 0; step < 360; step += 1) {
            simulation.advance(0.02);
            const vehicle = simulation.getVehicle();

            if (vehicle?.position === null || vehicle?.position === undefined) {
                continue;
            }

            expect(
                Math.hypot(
                    vehicle.position.x -
                        (previousPosition?.x ?? vehicle.position.x),
                    vehicle.position.z -
                        (previousPosition?.z ?? vehicle.position.z),
                ),
            ).toBeLessThanOrEqual(0.041);
            expect(
                Math.abs(
                    Math.atan2(
                        Math.sin(vehicle.headingRadians - previousHeading),
                        Math.cos(vehicle.headingRadians - previousHeading),
                    ),
                ),
            ).toBeLessThan(0.1);

            previousPosition = vehicle.position;
            previousHeading = vehicle.headingRadians;
        }
    });

    it('turns continuously from a straight lane onto a curved lane', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('west-road', 'west', 'center'),
                createSegment('north-curve', 'center', 'north', 'two-lane', {
                    x: 2,
                    z: 2,
                }),
            ]),
        );
        const connection: LaneConnection = findConnection(
            graph,
            'west-road:forward:0',
            'north-curve:forward:0',
        );
        const simulation = new VehicleSimulation(
            graph,
            createRoute(
                'west-road:forward:0',
                connection.id,
                'north-curve:forward:0',
            ),
            { fixedStepSeconds: 0.02, speed: 2 },
        );

        simulation.spawn('vehicle-1');
        let previousHeading: number =
            simulation.getVehicle()?.headingRadians ?? 0;
        let sawCurvedLane: boolean = false;

        for (let step: number = 0; step < 600; step += 1) {
            simulation.advance(0.02);
            const vehicle = simulation.getVehicle();
            const heading: number = vehicle?.headingRadians ?? previousHeading;
            const headingDelta: number = Math.abs(
                Math.atan2(
                    Math.sin(heading - previousHeading),
                    Math.cos(heading - previousHeading),
                ),
            );

            expect(headingDelta).toBeLessThan(0.1);
            previousHeading = heading;
            sawCurvedLane ||= vehicle?.path?.id === 'north-curve:forward:0';
        }

        expect(sawCurvedLane).toBe(true);
    });

    it('keeps one-way routes on their directed lanes', () => {
        const graph: LaneGraph = buildLaneGraph(
            createNetwork([
                createSegment('one-way', 'west', 'east', 'one-way-two-lane'),
            ]),
        );
        const simulation = createSimulation(
            graph,
            createLaneRoute('one-way:forward:0'),
        );

        simulation.spawn('vehicle-1');
        simulation.advance(0.1);

        expect(simulation.getVehicle()?.position?.x).toBeGreaterThan(-10);
        expect(
            graph.lanes.some((lane) => lane.id === 'one-way:backward:0'),
        ).toBe(false);
    });

    it('uses the right side of two-way roads and rejects wrong-way route steps', () => {
        const graph: LaneGraph = createStraightGraph();
        const forwardLane = graph.lanes.find(
            (lane) => lane.id === 'road:forward:0',
        );
        const backwardLane = graph.lanes.find(
            (lane) => lane.id === 'road:backward:0',
        );
        const invalidSimulation = createSimulation(
            graph,
            createLaneRoute('road:missing:0'),
        );

        expect(forwardLane?.centerline[0].z).toBeGreaterThan(0);
        expect(backwardLane?.centerline[0].z).toBeLessThan(0);
        expect(invalidSimulation.spawn('vehicle-1')).toBeNull();
        expect(invalidSimulation.getVehicle()?.movementState).toBe(
            'unavailable',
        );
    });

    it('completes safely at a dead end without changing direction', () => {
        const simulation = createSimulation(
            createStraightGraph(),
            createLaneRoute('road:forward:0'),
            20,
        );

        simulation.spawn('vehicle-1');
        simulation.advance(2);

        expect(simulation.getVehicle()?.movementState).toBe('completed');
        expect(simulation.getVehicle()?.position?.x).toBeCloseTo(10);
        expect(simulation.getVehicle()?.headingRadians).toBeCloseTo(0);
    });

    it('spawns and stops precisely at selected positions inside a lane', () => {
        const simulation = createSimulation(
            createStraightGraph(),
            {
                destination: { distance: 8, laneId: 'road:forward:0' },
                start: { distance: 2, laneId: 'road:forward:0' },
                steps: [{ id: 'road:forward:0', kind: 'lane' }],
            },
            20,
        );

        expect(simulation.spawn('vehicle-1')?.position).toEqual({
            x: -8,
            z: 0.3125,
        });

        simulation.advance(1);

        expect(simulation.getVehicle()?.movementState).toBe('completed');
        expect(simulation.getVehicle()?.position).toEqual({
            x: -2,
            z: 0.3125,
        });
    });

    it('does not create a route through a connection with trajectory issues', () => {
        const graph: LaneGraph = createTurnGraph();
        const connection: LaneConnection = findConnection(
            graph,
            'west-road:forward:0',
            'north-road:forward:0',
        );
        const invalidGraph: LaneGraph = {
            ...graph,
            trajectories: graph.trajectories.filter(
                (trajectory) => trajectory.connectionId !== connection.id,
            ),
            trajectoryIssues: [
                ...graph.trajectoryIssues,
                { connectionId: connection.id, reason: 'invalid-lane-tangent' },
            ],
        };

        expect(createDemoVehicleRoute(invalidGraph)?.steps).not.toContainEqual({
            id: connection.id,
            kind: 'connection',
        });
        expect(
            createSimulation(
                invalidGraph,
                createRoute(
                    'west-road:forward:0',
                    connection.id,
                    'north-road:forward:0',
                ),
            ).spawn('vehicle-1'),
        ).toBeNull();
    });

    it('pauses, resumes, and resets deterministically', () => {
        const simulation = createSimulation(
            createStraightGraph(),
            createLaneRoute('road:forward:0'),
        );

        simulation.spawn('vehicle-1');
        simulation.pause();
        simulation.advance(1);
        expect(simulation.getVehicle()?.position?.x).toBe(-10);

        simulation.resume();
        simulation.advance(0.1);
        expect(simulation.getVehicle()?.position?.x).toBeGreaterThan(-10);

        simulation.reset();
        expect(simulation.getVehicle()).toBeNull();
    });

    it('reports an active route as invalid after a road network change', () => {
        const graph: LaneGraph = createStraightGraph();
        const simulation = createSimulation(
            graph,
            createLaneRoute('road:forward:0'),
        );

        simulation.spawn('vehicle-1');

        expect(simulation.isRouteValid(buildLaneGraph(createNetwork([])))).toBe(
            false,
        );

        simulation.reset();
        expect(simulation.getVehicle()).toBeNull();
    });
});

function createSimulation(
    graph: LaneGraph,
    route: VehicleRoute,
    speed: number = 2,
): VehicleSimulation {
    return new VehicleSimulation(graph, route, {
        fixedStepSeconds: 0.1,
        speed,
    });
}

function createStraightGraph(): LaneGraph {
    return buildLaneGraph(
        createNetwork([createSegment('road', 'west', 'east')]),
    );
}

function createTurnGraph(): LaneGraph {
    return buildLaneGraph(
        createNetwork([
            createSegment('west-road', 'west', 'center'),
            createSegment('north-road', 'center', 'north'),
        ]),
    );
}

function createNetwork(segments: readonly RoadSegment[]): RoadNetwork {
    return { nodes: NODES, segments };
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
    profile: RoadProfile = 'two-lane',
    controlPoint?: RoadPoint,
): RoadSegment {
    return {
        id,
        startNodeId,
        endNodeId,
        profile,
        ...(controlPoint === undefined ? {} : { controlPoint }),
    };
}

function createLaneRoute(laneId: string): VehicleRoute {
    return { steps: [{ id: laneId, kind: 'lane' }] };
}

function createRoute(
    sourceLaneId: string,
    connectionId: string,
    targetLaneId: string,
    nextConnectionId?: string,
    nextTargetLaneId?: string,
): VehicleRoute {
    return {
        steps: [
            { id: sourceLaneId, kind: 'lane' },
            { id: connectionId, kind: 'connection' },
            { id: targetLaneId, kind: 'lane' },
            ...(nextConnectionId === undefined || nextTargetLaneId === undefined
                ? []
                : [
                      { id: nextConnectionId, kind: 'connection' as const },
                      { id: nextTargetLaneId, kind: 'lane' as const },
                  ]),
        ],
    };
}

function findConnection(
    graph: LaneGraph,
    sourceLaneId: string,
    targetLaneId: string,
): LaneConnection {
    const connection: LaneConnection | undefined = graph.connections.find(
        (candidate) =>
            candidate.sourceLaneId === sourceLaneId &&
            candidate.targetLaneId === targetLaneId,
    );

    if (connection === undefined) {
        throw new Error(
            `Expected connection from ${sourceLaneId} to ${targetLaneId}`,
        );
    }

    return connection;
}
