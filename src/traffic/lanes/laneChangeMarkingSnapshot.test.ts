import { describe, expect, it, vi } from 'vitest';
import * as markings from '#/roads/markings/roadMarkings';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    createLaneChangeMarkingSnapshot,
    evaluateLaneChangeMarkingTrajectory,
    laneChangeMarkingsMatchGeometry,
    type LaneChangeMarkingSnapshot,
} from '#/traffic/lanes/laneChangeMarkingSnapshot';
import type { RoadNetwork } from '#/roads/network';

describe('lane-change marking trajectory validation', () => {
    const trajectory = [
        { x: 2, z: -1 },
        { x: 5, z: 0 },
        { x: 8, z: 1 },
    ];

    it('rejects a narrow solid interval crossed between trajectory samples', () => {
        const snapshot = divider('prohibited', 4.99, 5.01);
        expect(
            evaluateLaneChangeMarkingTrajectory(
                snapshot,
                'A',
                'B',
                trajectory,
                0.8,
                0.3,
            ),
        ).toBe('prohibited-marking');
    });

    it('includes the vehicle footprint even when its center misses the solid interval', () => {
        const snapshot = divider('prohibited', 5.3, 5.4);
        const shortTrajectory = [
            { x: 2, z: -1 },
            { x: 5, z: 0.05 },
            { x: 5.1, z: 1 },
        ];
        expect(
            evaluateLaneChangeMarkingTrajectory(
                snapshot,
                'A',
                'B',
                shortTrajectory,
                0.8,
                0.3,
            ),
        ).toBe('prohibited-marking');
    });

    it('fails closed for unknown intervals, missing snapshots and boundaries', () => {
        expect(
            evaluateLaneChangeMarkingTrajectory(
                divider('unknown', 4.99, 5.01),
                'A',
                'B',
                trajectory,
                0.8,
                0.3,
            ),
        ).toBe('unknown-geometry');
        expect(
            evaluateLaneChangeMarkingTrajectory(
                null,
                'A',
                'B',
                trajectory,
                0.8,
                0.3,
            ),
        ).toBe('unknown-geometry');
        expect(
            evaluateLaneChangeMarkingTrajectory(
                divider('permitted', 4, 6),
                'A',
                'C',
                trajectory,
                0.8,
                0.3,
            ),
        ).toBe('unknown-geometry');
    });

    it('permits a fully dashed crossing', () => {
        expect(
            evaluateLaneChangeMarkingTrajectory(
                divider('permitted', 4, 6),
                'B',
                'A',
                trajectory,
                0.8,
                0.3,
            ),
        ).toBe('permitted');
    });

    it('fails closed when the trajectory crosses beyond a section endpoint', () => {
        expect(
            evaluateLaneChangeMarkingTrajectory(
                divider('permitted', 4, 6),
                'A',
                'B',
                [
                    { x: -2, z: -1 },
                    { x: -2, z: 1 },
                    { x: 4, z: 0 },
                ],
                0.8,
                0.3,
            ),
        ).toBe('unknown-geometry');
    });

    it('builds effective markings once and reuses the detached snapshot', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'a', point: { x: 0, z: 0 } },
                { id: 'b', point: { x: 40, z: 0 } },
            ],
            segments: [
                {
                    id: 'road',
                    startNodeId: 'a',
                    endNodeId: 'b',
                    profile: 'one-way-two-lane',
                },
            ],
        };
        const graph = buildLaneGraph(network);
        const layout = createRoadRenderLayout(network);
        const spy = vi.spyOn(markings, 'resolveSectionLaneDividerIntervals');
        const snapshot = createLaneChangeMarkingSnapshot(
            network,
            graph,
            layout,
            [],
            'US',
        );
        expect(spy).toHaveBeenCalledTimes(1);
        expect(laneChangeMarkingsMatchGeometry(snapshot, graph, layout)).toBe(
            true,
        );
        expect(
            laneChangeMarkingsMatchGeometry(snapshot, graph, {
                ...layout,
                sections: [],
            }),
        ).toBe(false);
        const staleNetwork = {
            ...network,
            nodes: network.nodes.map((node) =>
                node.id === 'a' ? { ...node, point: { x: 0, z: 5 } } : node,
            ),
        };
        expect(
            createLaneChangeMarkingSnapshot(
                staleNetwork,
                graph,
                layout,
                [],
                'US',
            ).boundaries,
        ).toEqual([]);
        const lanes = graph.lanes.map((lane) => lane.id);
        for (let i = 0; i < 50; i += 1) {
            evaluateLaneChangeMarkingTrajectory(
                snapshot,
                lanes[0],
                lanes[1],
                trajectory,
                0.8,
                0.3,
            );
        }
        expect(spy).toHaveBeenCalledTimes(2);
        spy.mockRestore();
    });
});

function divider(
    policy: 'permitted' | 'prohibited' | 'unknown',
    from: number,
    to: number,
): LaneChangeMarkingSnapshot {
    const point = (x: number) => ({ x, z: 0 });
    return {
        geometryKey: '',
        boundaries: [
            {
                laneIds: ['A', 'B'],
                start: point(0),
                end: point(10),
                pieces: [
                    { start: point(0), end: point(from), policy: 'permitted' },
                    { start: point(from), end: point(to), policy },
                    { start: point(to), end: point(10), policy: 'permitted' },
                ],
            },
        ],
    };
}
