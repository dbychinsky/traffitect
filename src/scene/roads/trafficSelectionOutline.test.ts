import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { findTrafficObjectAtPoint } from '#/scene/roads/trafficObjectPicking';
import { createTrafficSelectionOutline } from '#/scene/roads/trafficSelectionOutline';
import type { TrafficObjectSelection } from '#/state/hudStore';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

const ROAD_NETWORK: RoadNetwork = {
    nodes: [
        { id: 'west', point: { x: -10, z: 0 } },
        { id: 'east', point: { x: 10, z: 0 } },
    ],
    segments: [
        {
            endNodeId: 'east',
            id: 'road',
            profile: 'asymmetric-1-forward-2-backward',
            startNodeId: 'west',
        },
    ],
};
const ROAD: TrafficObjectSelection = {
    category: 'roads',
    id: 'road',
    kind: 'road',
    point: { x: 0, z: 0 },
};

describe('traffic selection', () => {
    it('surrounds the road, a direction, or a lane', () => {
        const whole = readBounds(null);
        const forward = readBounds('road:forward');
        const backward = readBounds('road:backward');
        const outerLane = readBounds('road:backward:0');
        const innerLane = readBounds('road:backward:1');

        expect(forward.maximum).toBeCloseTo(whole.maximum);
        expect(backward.minimum).toBeCloseTo(whole.minimum);
        expect(backward.maximum).toBeCloseTo(forward.minimum);
        expect(outerLane.minimum).toBeCloseTo(backward.minimum);
        expect(outerLane.maximum).toBeCloseTo(innerLane.minimum);
        expect(innerLane.maximum).toBeCloseTo(backward.maximum);
        // A lane that no longer exists falls back to the road.
        expect(readBounds('road:backward:7')).toEqual(whole);
    });

    it('prefers the intersection over its roads and ignores empty ground', () => {
        const layout = createRoadRenderLayout(PERPENDICULAR_T_JUNCTION_NETWORK);
        const find = (x: number, z: number) =>
            findTrafficObjectAtPoint(PERPENDICULAR_T_JUNCTION_NETWORK, layout, {
                x,
                z,
            });

        const junction = find(0, 0);
        expect(junction).toMatchObject({ id: 'junction', kind: 'junction' });
        expect(find(0, 8)).toMatchObject({ id: 'side-north', kind: 'road' });
        expect(find(6, 8)).toBeNull();
        if (junction === null) throw new Error('Expected an intersection.');
        expect(
            createTrafficSelectionOutline(layout, [], junction, null)?.length,
        ).toBeGreaterThan(3);
    });
});

function readBounds(elementId: string | null): {
    readonly maximum: number;
    readonly minimum: number;
} {
    const outline = createTrafficSelectionOutline(
        createRoadRenderLayout(ROAD_NETWORK),
        buildLaneGraph(ROAD_NETWORK).lanes,
        ROAD,
        elementId === null ? null : { id: elementId, kind: 'lanes' },
    );
    if (outline === null) throw new Error('Expected an outline.');
    const offsets = outline.map(([, , z]) => z);
    return { maximum: Math.max(...offsets), minimum: Math.min(...offsets) };
}
