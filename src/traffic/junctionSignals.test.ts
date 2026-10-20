import { describe, expect, it } from 'vitest';
import type { RoadNetwork, RoadSegment } from '#/geometry/roadGeometryTypes';
import { deriveLaneGraph } from '#/routing/laneGraph';
import {
    createDefaultSignalPlans,
    getSignalStateAtTime,
    validateJunctionSignalPlan,
    type JunctionSignalPlan,
} from './junctionSignals';

describe('M7 junction signals', () => {
    it('creates deterministic exclusive phases with explicit clearance', () => {
        const graph = createGraph(createTJunctionNetwork());
        const plans = createDefaultSignalPlans(graph);
        const plan = plans.center;

        expect(plan).toBeDefined();
        expect(plan?.phases.every((phase) => phase.durationSeconds > 0)).toBe(
            true,
        );
        expect(plan?.phases.some((phase) => phase.kind === 'clearance')).toBe(
            true,
        );
        expect(validateJunctionSignalPlan(graph, plan!).status).toBe('valid');
        expect(
            plan?.phases
                .filter((phase) => phase.kind === 'green')
                .every((phase) => phase.permittedConnectionIds.length === 1),
        ).toBe(true);
    });

    it('rejects simultaneous movements under conservative conflict policy', () => {
        const graph = createGraph(createTJunctionNetwork());
        const connections = graph.connections
            .filter((connection) => connection.junctionNodeId === 'center')
            .map((connection) => connection.id)
            .slice(0, 2);
        const plan: JunctionSignalPlan = {
            id: 'signal:center',
            junctionNodeId: 'center',
            cycleSeconds: 10,
            phases: [
                {
                    id: 'phase:unsafe',
                    kind: 'green',
                    durationSeconds: 10,
                    permittedConnectionIds: connections,
                },
            ],
        };

        const result = validateJunctionSignalPlan(graph, plan);

        expect(result.status).toBe('rejected');
        expect(result.diagnostics.map((item) => item.code)).toContain(
            'CONFLICTING_MOVEMENTS',
        );
    });

    it('uses half-open phase intervals, cycle wrapping and normalized negative time', () => {
        const graph = createGraph(createTJunctionNetwork());
        const plan = createDefaultSignalPlans(graph).center!;
        const first = plan.phases[0]!;
        const second = plan.phases[1]!;
        const firstAtZero = getSignalStateAtTime(plan, 0);
        const secondAtBoundary = getSignalStateAtTime(
            plan,
            first.durationSeconds,
        );
        const wrapped = getSignalStateAtTime(plan, plan.cycleSeconds);
        const negative = getSignalStateAtTime(plan, -1);

        expect(firstAtZero.status).toBe('controlled');
        expect(secondAtBoundary.status).toBe('controlled');
        expect(wrapped.status).toBe('controlled');
        if (
            firstAtZero.status !== 'controlled' ||
            secondAtBoundary.status !== 'controlled' ||
            wrapped.status !== 'controlled'
        ) {
            throw new Error('Expected controlled signal states.');
        }
        expect(firstAtZero.phaseId).toBe(first.id);
        expect(secondAtBoundary.phaseId).toBe(second.id);
        expect(wrapped.phaseId).toBe(first.id);
        expect(negative.status).toBe('controlled');
        if (negative.status === 'controlled') {
            expect(negative.phaseId).toBeDefined();
        }
    });

    it('represents an uncontrolled junction explicitly and rejects invalid time', () => {
        const graph = createGraph(createTJunctionNetwork());
        const movementIds = graph.connections
            .filter((connection) => connection.junctionNodeId === 'center')
            .map((connection) => connection.id);
        const uncontrolled = getSignalStateAtTime(undefined, 12, movementIds);
        const invalid = getSignalStateAtTime(
            undefined,
            Number.NaN,
            movementIds,
        );

        expect(uncontrolled).toMatchObject({
            status: 'uncontrolled',
            permittedConnectionIds: movementIds,
        });
        expect(invalid.status).toBe('invalid-time');
    });
});

function createGraph(network: RoadNetwork) {
    const result = deriveLaneGraph(network);
    expect(result.status).toBe('valid');
    if (result.status !== 'valid') {
        throw new Error('Expected a valid lane graph fixture.');
    }
    return result.graph;
}

function createTJunctionNetwork(): RoadNetwork {
    const nodes = [
        node('west', -10, 0),
        node('center', 0, 0),
        node('east', 10, 0),
        node('south', 0, 10),
    ];
    const segments = [
        segment('west-center', 'west', 'center'),
        segment('center-east', 'center', 'east'),
        segment('center-south', 'center', 'south'),
    ];
    return {
        nodes: Object.fromEntries(nodes.map((item) => [item.id, item])),
        segments: Object.fromEntries(segments.map((item) => [item.id, item])),
        profiles: { local: { id: 'local', width: 2 } },
    };
}

function node(id: string, x: number, z: number): RoadNetwork['nodes'][string] {
    return { id, position: { x, z } };
}

function segment(
    id: string,
    startNodeId: string,
    endNodeId: string,
): RoadSegment {
    return { id, startNodeId, endNodeId, profileId: 'local' };
}
