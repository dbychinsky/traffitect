import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { PINE_CREEK } from '#/gameplay/pineCreek';
import { isHighwayProfile } from '#/roads/model';
import { overlapsRoad } from '#/roadService/roadsidePlacement';
import { resolveDutyPosts } from '#/traffic/emergency/dutyPosts';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

describe('resolveDutyPosts', () => {
    it.each([
        ['New Town', NEW_TOWN],
        ['Pine Creek', PINE_CREEK],
    ])('finds posts off the streets of %s', (_, scenario) => {
        const { initialNetwork: network, initialScenery } = scenario;
        const graph = buildLaneGraph(network);
        const posts = resolveDutyPosts(network, graph, initialScenery);

        expect(posts.length).toBeGreaterThan(0);
        for (const { arrival, departures, place } of posts) {
            const { pose } = place.spaces[0];
            const lane = graph.lanes.find(({ id }) => id === arrival.laneId);
            const segment = network.segments.find(
                ({ id }) => id === lane?.segmentId,
            );

            expect(segment && isHighwayProfile(segment.profile)).toBe(false);
            const [ahead, across] = departures;
            expect(ahead.laneId).toBe(arrival.laneId);
            expect(ahead.distance).toBeGreaterThan(arrival.distance);
            // A dead end needs the way back across the street.
            expect(across.laneId).not.toBe(arrival.laneId);
            expect(
                overlapsRoad(
                    network,
                    {
                        position: pose.position,
                        rotationRadians: -pose.headingRadians,
                    },
                    { depth: 0.34, width: 0.84 },
                ),
            ).toBe(false);
        }
    });

    it('leaves out a post at which an object stands', () => {
        const { initialNetwork: network } = NEW_TOWN;
        const graph = buildLaneGraph(network);
        const all = resolveDutyPosts(network, graph, []);
        // A tree at every post takes all of them away.
        const trees = all.map(({ place }, index) => ({
            id: `tree-${index}`,
            kind: 'birch-tree' as const,
            position: place.spaces[0].pose.position,
            rotationRadians: 0,
            variant: 0,
        }));

        expect(resolveDutyPosts(network, graph, trees).length).toBeLessThan(
            all.length,
        );
    });
});
