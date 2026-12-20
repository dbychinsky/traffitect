import { describe, expect, it } from 'vitest';
import type { RoadProfile } from '#/roads/model';
import type { RoadSegment } from '#/roads/network';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { resolveVehicleRoutePaths } from '#/traffic/vehicles/routePaths';
import { createVehicleRouteSnapshot } from '#/traffic/vehicles/vehicleSpawning';
import type { VehicleRoute, Vehicle } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { RoutingResult } from '#/traffic/routing/model';

const NODES = [
    { id: 'west', point: { x: -10, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 10, z: 0 } },
    { id: 'north', point: { x: 0, z: 10 } },
    { id: 'south', point: { x: 0, z: -10 } },
] as const;
const WAIT_SECONDS: number = 5;
const STEP_SECONDS: number = 0.1;
const WEST_LANE: string = 'west-road:forward:0';
const EAST_LANE: string = 'east-road:forward:0';

describe('VehicleSimulation detours', () => {
    it('keeps waiting before the wait time has elapsed', () => {
        const { simulation } = createBlockedScenario();

        advance(simulation, WAIT_SECONDS - 1);

        expect(simulation.getRerouteCount()).toBe(0);
        expect(simulation.getVehicle('waiting')?.path?.id).toBe(WEST_LANE);
    });

    it('takes an alternate turn while preserving the original destination', () => {
        const { graph, simulation } = createBlockedScenario();
        const blockedConnectionId: string = getDirectConnectionId(graph);

        advance(simulation, WAIT_SECONDS + 2);

        expect(simulation.getRerouteCount()).toBe(1);

        expect(simulation.getVehicleRoute('waiting')?.destination).toEqual({
            distance: 5,
            laneId: EAST_LANE,
        });
        simulation.setVehicleDesiredSpeed('blocker', 2);
        advance(simulation, 150);

        const waiting: Vehicle | null = simulation.getVehicle('waiting');

        expect(waiting?.movementState).toBe('completed');
        expect(waiting?.path?.id).toBe(EAST_LANE);
        expect(simulation.getRerouteCount()).toBe(1);
        expect(blockedConnectionId).not.toBe('');
    });

    it('waits instead of choosing another exit when no route reaches the destination', () => {
        const graph = createXIntersectionGraph();
        const simulation = createSimulation(graph);
        const route = createDirectRoute(graph);
        expect(
            simulation.spawn(
                'blocker',
                { steps: [{ id: EAST_LANE, kind: 'lane' }] },
                0.3,
                0,
                0,
            ),
        ).not.toBeNull();
        expect(simulation.spawn('waiting', route, 7, 2, 2)).not.toBeNull();
        advance(simulation, WAIT_SECONDS * 3);

        expect(simulation.getRerouteCount()).toBe(0);
        expect(simulation.getVehicle('waiting')?.path?.id).toBe(WEST_LANE);
        expect(simulation.getVehicleRoute('waiting')?.destination).toEqual(
            route.destination,
        );
        simulation.setVehicleDesiredSpeed('blocker', 2);
        advance(simulation, 30);
        expect(simulation.getVehicle('waiting')?.movementState).toBe(
            'completed',
        );
        expect(simulation.getVehicle('waiting')?.path?.id).toBe(EAST_LANE);
    });

    it('does not change the route of a vehicle that is not blocked', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const simulation: VehicleSimulation = createSimulation(graph);

        simulation.spawn('free', createDirectRoute(graph), 0, 2, 2);
        advance(simulation, 30);

        expect(simulation.getRerouteCount()).toBe(0);
        expect(simulation.getVehicle('free')?.movementState).toBe('completed');
    });

    it('does not reroute a vehicle stopped on purpose', () => {
        const graph: LaneGraph = createXIntersectionGraph();
        const simulation: VehicleSimulation = createSimulation(graph);

        simulation.spawn('stopped', createDirectRoute(graph), 0, 2, 2);
        simulation.setVehicleDesiredSpeed('stopped', 0);
        advance(simulation, WAIT_SECONDS * 3);

        expect(simulation.getRerouteCount()).toBe(0);
    });

    it('lets only the front vehicle of a queue look for a detour', () => {
        const { graph, simulation } = createBlockedScenario();

        advance(simulation, 3);
        expect(
            simulation.spawn('follower', createDirectRoute(graph), 2, 2, 2),
        ).not.toBeNull();

        for (
            let step: number = 0;
            step < 200 && simulation.getRerouteCount() === 0;
            step += 1
        ) {
            simulation.advance(STEP_SECONDS);
        }

        // The front vehicle left on a detour while the follower still queues.
        expect(simulation.getRerouteCount()).toBe(1);
        expect(simulation.getVehicle('follower')?.path?.id).toBe(WEST_LANE);
    });

    it('forgets given-up connections once the vehicle leaves the lane', () => {
        const { graph, simulation } = createBlockedScenario();
        const blockedConnectionId: string = getDirectConnectionId(graph);

        for (
            let step: number = 0;
            step < 200 && simulation.getRerouteCount() === 0;
            step += 1
        ) {
            simulation.advance(STEP_SECONDS);
        }

        expect(simulation.getRerouteCount()).toBe(1);
        expect(simulation.getAvoidedConnectionIds('waiting')).toEqual(
            new Set([blockedConnectionId]),
        );

        for (
            let step: number = 0;
            step < 100 &&
            simulation.getVehicle('waiting')?.path?.kind === 'lane';
            step += 1
        ) {
            simulation.advance(STEP_SECONDS);
        }

        expect(simulation.getVehicle('waiting')?.path?.kind).toBe('connection');
        expect(simulation.getAvoidedConnectionIds('waiting').size).toBe(0);
    });

    it('does not reroute while the tail of the vehicle is still in the previous junction', () => {
        const graph: LaneGraph = createShortLinkGraph();
        const simulation: VehicleSimulation = createSimulation(graph);
        const result: RoutingResult = findShortestRoute(
            graph,
            { distance: 0, laneId: WEST_LANE },
            { distance: 5, laneId: EAST_LANE },
        );

        if (!result.success) {
            throw new Error('Expected a route over the short link.');
        }

        const route: VehicleRoute = createVehicleRouteSnapshot(result.route);
        const linkStartDistance: number = resolveVehicleRoutePaths(graph, route)
            .slice(0, 2)
            .reduce((distance, path) => distance + path.metrics.length, 0);

        const waitingStart: number = linkStartDistance + 0.05;

        // A vehicle stopped on purpose inside the second junction sits just one
        // following distance ahead.
        // The waiting vehicle cannot move, so it stands with its tail inside
        // the first junction.
        // Its leader is in a connection, not on the same lane, so only the tail
        // check can keep it from rerouting.
        expect(
            simulation.spawn('blocker', route, waitingStart + 1.15, 0, 0),
        ).not.toBeNull();
        expect(simulation.getVehicle('blocker')?.path?.kind).toBe('connection');
        expect(
            simulation.spawn('waiting', route, waitingStart, 0, 2),
        ).not.toBeNull();

        advance(simulation, WAIT_SECONDS * 3);

        const waiting: Vehicle | null = simulation.getVehicle('waiting');

        expect(waiting?.path?.id).toBe('link:forward:0');
        expect(waiting?.progress ?? 1).toBeLessThan((waiting?.length ?? 0) / 3);
        expect(simulation.getRerouteCount()).toBe(0);
    });

    it('resets the reroute counter with the fleet', () => {
        const { simulation } = createBlockedScenario();

        advance(simulation, WAIT_SECONDS + 2);
        expect(simulation.getRerouteCount()).toBe(1);

        simulation.reset();

        expect(simulation.getRerouteCount()).toBe(0);
    });
});

function createBlockedScenario(): {
    readonly graph: LaneGraph;
    readonly simulation: VehicleSimulation;
} {
    const graph: LaneGraph = createReroutableIntersectionGraph();
    const simulation: VehicleSimulation = createSimulation(graph);
    const route: VehicleRoute = createDirectRoute(graph);

    // A stopped vehicle at the start of the receiving lane blocks the turn.
    expect(
        simulation.spawn(
            'blocker',
            { steps: [{ id: EAST_LANE, kind: 'lane' }] },
            0.3,
            0,
            0,
        ),
    ).not.toBeNull();
    expect(simulation.spawn('waiting', route, 7, 2, 2)).not.toBeNull();

    return { graph, simulation };
}

function createReroutableIntersectionGraph(): LaneGraph {
    return buildLaneGraph({
        nodes: [
            ...NODES,
            { id: 'north-east', point: { x: 30, z: 20 } },
            { id: 'south-east', point: { x: 30, z: -20 } },
        ],
        segments: [
            createSegment('west-road', 'west', 'center'),
            createSegment('east-road', 'center', 'east'),
            createSegment('south-road', 'south', 'center'),
            createSegment('north-road', 'center', 'north'),
            createSegment('loop-north', 'north', 'north-east'),
            createSegment('loop-east', 'north-east', 'south-east'),
            createSegment('loop-south', 'south-east', 'south'),
        ],
    });
}

function createSimulation(graph: LaneGraph): VehicleSimulation {
    return new VehicleSimulation(graph, null, {
        fixedStepSeconds: STEP_SECONDS,
        rerouteWaitSeconds: WAIT_SECONDS,
        speed: 2,
    });
}

function createDirectRoute(graph: LaneGraph): VehicleRoute {
    const result: RoutingResult = findShortestRoute(
        graph,
        { distance: 0, laneId: WEST_LANE },
        { distance: 5, laneId: EAST_LANE },
    );

    if (!result.success) {
        throw new Error('Expected a route through the intersection.');
    }

    return createVehicleRouteSnapshot(result.route);
}

function getDirectConnectionId(graph: LaneGraph): string {
    return createDirectRoute(graph).steps[1].id;
}

function advance(simulation: VehicleSimulation, seconds: number): void {
    const stepCount: number = Math.ceil(seconds / STEP_SECONDS);

    for (let step: number = 0; step < stepCount; step += 1) {
        simulation.advance(STEP_SECONDS);
    }
}

function createXIntersectionGraph(): LaneGraph {
    return buildLaneGraph({
        nodes: NODES,
        segments: [
            createSegment('west-road', 'west', 'center'),
            createSegment('east-road', 'center', 'east'),
            createSegment('south-road', 'south', 'center'),
            createSegment('north-road', 'center', 'north'),
        ],
    });
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
    profile: RoadProfile = 'two-lane',
): RoadSegment {
    return { id, startNodeId, endNodeId, profile };
}

/**
 * Builds two junctions joined by a link lane of about 0.3 units, shorter than
 * the stop distance, so a vehicle waiting on the link keeps its tail in the
 * first junction.
 * The second junction offers a left turn as a detour.
 */
function createShortLinkGraph(): LaneGraph {
    return buildLaneGraph({
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'first', point: { x: 0, z: 0 } },
            { id: 'second', point: { x: 1.5, z: 0 } },
            { id: 'east', point: { x: 11.5, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
            { id: 'south', point: { x: 1.5, z: -10 } },
        ],
        segments: [
            createSegment('west-road', 'west', 'first'),
            createSegment('link', 'first', 'second'),
            createSegment('east-road', 'second', 'east'),
            createSegment('north-road', 'first', 'north'),
            createSegment('south-road', 'second', 'south'),
        ],
    });
}
