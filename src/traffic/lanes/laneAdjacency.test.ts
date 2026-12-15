import { describe, expect, it } from 'vitest';
import type { RoadProfile } from '#/roads/model';
import { addRoadSegment, createRoadNetwork } from '#/roads/network';
import { findAdjacentLane } from '#/traffic/lanes/laneAdjacency';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';

describe('physical lane adjacency', () => {
    it.each([
        ['four-lane', 'forward'],
        ['four-lane', 'backward'],
        ['one-way-four-lane', 'forward'],
        ['asymmetric-2-forward-3-backward', 'forward'],
        ['asymmetric-2-forward-3-backward', 'backward'],
    ] as const)(
        'resolves left and right from the driver direction on %s %s lanes',
        (profile, direction) => {
            const graph: LaneGraph = createGraph(profile);
            const lanes: readonly Lane[] = graph.lanes.filter(
                (lane) => lane.direction === direction,
            );
            expect(findAdjacentLane(graph, lanes[0].id, 'left')?.id).toBe(
                lanes[1].id,
            );
            expect(findAdjacentLane(graph, lanes[1].id, 'right')?.id).toBe(
                lanes[0].id,
            );
            expect(findAdjacentLane(graph, lanes[0].id, 'right')).toBeNull();
        },
    );

    it('never returns an opposing lane or crosses a segment boundary', () => {
        const graph: LaneGraph = createGraph('four-lane');
        const source: Lane = graph.lanes.find(
            (lane) => lane.direction === 'forward' && lane.index === 1,
        )!;
        expect(findAdjacentLane(graph, source.id, 'left')).toBeNull();
        expect(findAdjacentLane(graph, 'missing', 'left')).toBeNull();
        const otherSegmentGraph: LaneGraph = {
            ...graph,
            lanes: graph.lanes.map((lane) =>
                lane.direction === 'forward' && lane.index === 0
                    ? { ...lane, segmentId: 'other-segment' }
                    : lane,
            ),
        };
        expect(
            findAdjacentLane(otherSegmentGraph, source.id, 'right'),
        ).toBeNull();
    });
});

function createGraph(profile: RoadProfile): LaneGraph {
    const result = addRoadSegment(
        createRoadNetwork(),
        null,
        { x: 0, z: 0 },
        null,
        { x: 40, z: 0 },
        profile,
    );
    if (!result.success) {
        throw new Error('Expected a valid road segment.');
    }
    return buildLaneGraph(result.network);
}
