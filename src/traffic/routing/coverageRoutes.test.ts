import { describe, expect, it } from 'vitest';
import { createAsymmetricGeometryFixtures } from '#/roads/asymmetricGeometryFixtures';
import { createAsymmetricFixtureLaneGraph } from '#/traffic/lanes/asymmetricFixtureLanes';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import { createConnectionCoverageRoutes } from '#/traffic/routing/coverageRoutes';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type { CalculatedRoute } from '#/traffic/routing/model';

const REJECTED_CONNECTION_ID: string =
    'asymmetric-t-junction:t-west:forward:0:t-north:forward:0:right';

function createGraph(): LaneGraph {
    return createAsymmetricFixtureLaneGraph(createAsymmetricGeometryFixtures());
}

function getRouteConnectionIds(
    routes: readonly CalculatedRoute[],
): ReadonlySet<string> {
    return new Set(
        routes.flatMap((route) =>
            route.steps
                .filter((step) => step.kind === 'connection')
                .map((step) => step.id),
        ),
    );
}

describe('fixture lane graph', () => {
    it('contains every validated automatic connection of the three junctions', () => {
        const graph: LaneGraph = createGraph();

        expect(graph.connections).toHaveLength(34);
        expect(graph.trajectories).toHaveLength(34);
        expect(graph.trajectoryIssues).toEqual([]);
        expect(new Set(graph.lanes.map((lane) => lane.id)).size).toBe(
            graph.lanes.length,
        );
    });

    it('keeps asymmetric profile definitions on the lanes', () => {
        const profiles: ReadonlySet<string> = new Set(
            createGraph().lanes.map((lane) => lane.roadProfile),
        );

        for (const profile of [
            'asymmetric-1-forward-2-backward',
            'asymmetric-2-forward-1-backward',
            'asymmetric-2-forward-3-backward',
            'asymmetric-3-forward-2-backward',
        ]) {
            expect(profiles.has(profile)).toBe(true);
        }
    });
});

describe('connection coverage routes', () => {
    it('traverses all 34 effective connections', () => {
        const graph: LaneGraph = createGraph();
        const routeConnectionIds: ReadonlySet<string> = getRouteConnectionIds(
            createConnectionCoverageRoutes(graph),
        );

        expect(routeConnectionIds.size).toBe(34);
        expect(routeConnectionIds).toEqual(
            new Set(graph.connections.map((connection) => connection.id)),
        );
    });

    it('covers every lane of both asymmetric orientations', () => {
        const graph: LaneGraph = createGraph();
        const routeLaneIds: ReadonlySet<string> = new Set(
            createConnectionCoverageRoutes(graph).flatMap((route) =>
                route.steps
                    .filter((step) => step.kind === 'lane')
                    .map((step) => step.id),
            ),
        );

        expect(routeLaneIds).toEqual(
            new Set(graph.lanes.map((lane) => lane.id)),
        );
        expect(graph.lanes.some((lane) => lane.direction === 'forward')).toBe(
            true,
        );
        expect(graph.lanes.some((lane) => lane.direction === 'backward')).toBe(
            true,
        );
    });

    it('starts at a lane start, ends at a lane end and is deterministic', () => {
        const graph: LaneGraph = createGraph();
        const routes: readonly CalculatedRoute[] =
            createConnectionCoverageRoutes(graph);

        expect(createConnectionCoverageRoutes(createGraph())).toEqual(routes);

        for (const route of routes) {
            const firstStep = route.steps[0];
            const lastStep = route.steps.at(-1)!;

            expect(route.start.distance).toBe(0);
            expect(firstStep).toEqual({
                id: route.start.laneId,
                kind: 'lane',
            });
            expect(lastStep).toEqual({
                id: route.destination.laneId,
                kind: 'lane',
            });
        }
    });

    it('routes only over effective connections with a validated trajectory', () => {
        const graph: LaneGraph = createGraph();
        const trajectoryIds: ReadonlySet<string> = new Set(
            graph.trajectories.map((trajectory) => trajectory.connectionId),
        );

        for (const connectionId of getRouteConnectionIds(
            createConnectionCoverageRoutes(graph),
        )) {
            expect(trajectoryIds.has(connectionId)).toBe(true);
        }
    });

    it('excludes a connection whose trajectory is invalid', () => {
        const graph: LaneGraph = createGraph();
        const connectionId: string = graph.connections[0].id;
        const invalidGraph: LaneGraph = {
            ...graph,
            trajectories: graph.trajectories.filter(
                (trajectory) => trajectory.connectionId !== connectionId,
            ),
            trajectoryIssues: [
                { connectionId, reason: 'unsafe-vehicle-footprint' },
            ],
        };
        const routes: readonly CalculatedRoute[] =
            createConnectionCoverageRoutes(invalidGraph);
        const connection = graph.connections[0];

        expect(getRouteConnectionIds(routes).has(connectionId)).toBe(false);
        expect(getRouteConnectionIds(routes).size).toBe(33);
        expect(
            findShortestRoute(
                invalidGraph,
                { distance: 0, laneId: connection.sourceLaneId },
                { distance: 1, laneId: connection.targetLaneId },
            ),
        ).toEqual({ reason: 'unreachable', success: false });
        expect(
            routes.some((route) =>
                route.steps.some(
                    (step) =>
                        step.kind === 'lane' &&
                        step.id === connection.targetLaneId,
                ),
            ),
        ).toBe(true);
    });

    it('has no rejected automatic connection in the fixtures', () => {
        expect(
            getRouteConnectionIds(
                createConnectionCoverageRoutes(createGraph()),
            ).has(REJECTED_CONNECTION_ID),
        ).toBe(true);
    });
});
