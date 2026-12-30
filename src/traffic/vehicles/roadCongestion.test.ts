import { describe, expect, it } from 'vitest';
import type { RoadProfile } from '#/roads/model';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    RoadCongestion,
    type CongestionVehicle,
} from '#/traffic/vehicles/roadCongestion';

const LANE_ID: string = 'road:forward:0';

describe('RoadCongestion', () => {
    it('estimates a delay from standing vehicles and forgets it later', () => {
        const congestion = new RoadCongestion(createGraph('two-lane'));
        advanceSeconds(congestion, createVehicles(8, 0), 60);
        const queueDelay: number = congestion.getLaneDelaySeconds(LANE_ID);

        expect(queueDelay).toBeGreaterThan(15);
        expect(congestion.getLaneDelaySeconds('road:backward:0')).toBe(0);

        advanceSeconds(congestion, [], 60);
        expect(congestion.getLaneDelaySeconds(LANE_ID)).toBeLessThan(
            queueDelay / 100,
        );
    });

    it('ignores vehicles that drive at the speed limit', () => {
        const graph: LaneGraph = createGraph('two-lane');
        const congestion = new RoadCongestion(graph);
        advanceSeconds(
            congestion,
            createVehicles(8, graph.lanes[0].speedLimit),
            60,
        );

        expect(congestion.getLaneDelaySeconds(LANE_ID)).toBe(0);
    });

    it('shares a queue between the lanes of one direction', () => {
        const narrow = new RoadCongestion(createGraph('two-lane'));
        const wide = new RoadCongestion(createGraph('four-lane'));
        for (const congestion of [narrow, wide]) {
            advanceSeconds(congestion, createVehicles(8, 0), 60);
        }

        expect(wide.getLaneDelaySeconds(LANE_ID)).toBeCloseTo(
            narrow.getLaneDelaySeconds(LANE_ID) / 2,
        );
        expect(wide.getLaneDelaySeconds('road:forward:1')).toBe(
            wide.getLaneDelaySeconds(LANE_ID),
        );
    });

    it('reacts little to a short stop', () => {
        const congestion = new RoadCongestion(createGraph('two-lane'));
        advanceSeconds(congestion, createVehicles(8, 0), 1);

        expect(congestion.getLaneDelaySeconds(LANE_ID)).toBeCloseTo(2);
    });

    it('keeps the estimates of unchanged roads and clears them on reset', () => {
        const previous = new RoadCongestion(createGraph('two-lane'));
        advanceSeconds(previous, createVehicles(8, 0), 60);
        const next = new RoadCongestion(createGraph('two-lane'));
        next.restoreFrom(previous);

        expect(next.getLaneDelaySeconds(LANE_ID)).toBe(
            previous.getLaneDelaySeconds(LANE_ID),
        );

        next.reset();
        expect(next.getLaneDelaySeconds(LANE_ID)).toBe(0);
    });
});

function createGraph(profile: RoadProfile): LaneGraph {
    return buildLaneGraph({
        nodes: [
            { id: 'west', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 40, z: 0 } },
        ],
        segments: [
            { endNodeId: 'east', id: 'road', profile, startNodeId: 'west' },
        ],
    });
}

function createVehicles(
    count: number,
    speed: number,
): readonly CongestionVehicle[] {
    return Array.from({ length: count }, () => ({
        movementState: 'running',
        path: { id: LANE_ID, kind: 'lane' },
        speed,
    }));
}

function advanceSeconds(
    congestion: RoadCongestion,
    vehicles: readonly CongestionVehicle[],
    seconds: number,
): void {
    for (let second: number = 0; second < seconds; second += 1) {
        congestion.advance(vehicles, 1);
    }
}
