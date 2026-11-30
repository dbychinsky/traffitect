import { describe, expect, it } from 'vitest';
import {
    insertRoadSegment,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import { buildIntersectionConflicts } from '#/traffic/intersections/intersectionConflicts';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    generateAutomaticSignalProgram,
    getEffectiveTrafficSignalControllers,
    validateTrafficSignalController,
    type JunctionTrafficSignalController,
} from '#/traffic/signals/trafficSignalProgram';

const NODES: RoadNetwork['nodes'] = [
    { id: 'west', point: { x: -12, z: 0 } },
    { id: 'center', point: { x: 0, z: 0 } },
    { id: 'east', point: { x: 12, z: 0 } },
    { id: 'north', point: { x: 0, z: 12 } },
    { id: 'south', point: { x: 0, z: -12 } },
];

describe('traffic signal program generation', () => {
    it.each([
        [
            'T-junction',
            [
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
            ],
        ],
        [
            'four-way intersection',
            [
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
                createSegment('south-road', 'center', 'south'),
            ],
        ],
    ])('creates deterministic conflict-free phases for a %s', (_, segments) => {
        const graph = buildLaneGraph({ nodes: NODES, segments });
        const result = generateAutomaticSignalProgram(graph, 'center');

        expect(result.success).toBe(true);
        if (!result.success) {
            return;
        }

        expect(validateTrafficSignalController(graph, result.controller)).toBe(
            null,
        );
        expect(generateAutomaticSignalProgram(graph, 'center')).toEqual(result);
        const nodeConnectionIds = graph.connections
            .filter((connection) => connection.nodeId === 'center')
            .map((connection) => connection.id)
            .sort();
        const configuredIds = result.controller.phases
            .flatMap((phase) => phase.movementConnectionIds)
            .sort();
        expect(configuredIds).toEqual(nodeConnectionIds);

        const conflicts = buildIntersectionConflicts(graph).conflicts;
        for (const phase of result.controller.phases) {
            expect(
                conflicts.some(
                    (conflict) =>
                        conflict.nodeId === 'center' &&
                        phase.movementConnectionIds.includes(
                            conflict.firstConnectionId,
                        ) &&
                        phase.movementConnectionIds.includes(
                            conflict.secondConnectionId,
                        ),
                ),
            ).toBe(false);
        }
    });

    it('rejects a phase that gives conflicting movements protected green', () => {
        const graph = buildLaneGraph({
            nodes: NODES,
            segments: [
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
                createSegment('south-road', 'center', 'south'),
            ],
        });
        const generated = generateAutomaticSignalProgram(graph, 'center');
        expect(generated.success).toBe(true);
        if (!generated.success) {
            return;
        }
        const conflictingPair = buildIntersectionConflicts(graph).conflicts[0];
        const unsafe: JunctionTrafficSignalController = {
            ...generated.controller,
            phases: [
                {
                    ...generated.controller.phases[0],
                    movementConnectionIds: [
                        conflictingPair.firstConnectionId,
                        conflictingPair.secondConnectionId,
                    ],
                },
                ...generated.controller.phases.slice(1),
            ],
        };

        expect(validateTrafficSignalController(graph, unsafe)).toBe(
            'invalid-phase',
        );
    });

    it('does not generate a program for movements without validated trajectories', () => {
        const graph = buildLaneGraph({
            nodes: [
                { id: 'near', point: { x: -0.3, z: 0 } },
                { id: 'center', point: { x: 0, z: 0 } },
                { id: 'far', point: { x: 0.3, z: 0.3 } },
            ],
            segments: [
                createSegment('in', 'near', 'center'),
                createSegment('out', 'center', 'far'),
            ],
        });

        expect(generateAutomaticSignalProgram(graph, 'center')).toEqual({
            success: false,
            error: 'unresolved-movements',
        });
    });

    it('keeps network configuration across a road edit but does not activate stale groups', () => {
        const graph = buildLaneGraph({
            nodes: NODES,
            segments: [
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
            ],
        });
        const generated = generateAutomaticSignalProgram(graph, 'center');
        if (!generated.success) {
            throw new Error('Expected the junction to support signals.');
        }
        const network = {
            nodes: NODES,
            segments: [
                createSegment('west-road', 'west', 'center'),
                createSegment('east-road', 'center', 'east'),
                createSegment('north-road', 'center', 'north'),
            ],
            trafficSignalControllers: [generated.controller],
        };
        const split = insertRoadSegment(
            network,
            'center',
            { x: 0, z: 0 },
            null,
            { x: 8, z: 8 },
        );
        if (!split.success) {
            throw new Error(
                `Expected road insertion to succeed: ${split.error}`,
            );
        }

        expect(split.network.trafficSignalControllers).toEqual([
            generated.controller,
        ]);
        expect(
            getEffectiveTrafficSignalControllers(
                buildLaneGraph(split.network),
                split.network.trafficSignalControllers,
            ),
        ).toEqual([]);
    });
});

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
): RoadSegment {
    return {
        endNodeId,
        id,
        profile: 'two-lane',
        startNodeId,
    };
}
