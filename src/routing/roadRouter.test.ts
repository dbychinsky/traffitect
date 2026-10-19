import { describe, expect, it } from 'vitest';
import {
    calculateCenterlineLength,
    resolveCenterlineGeometry,
} from '#/geometry/roadCenterlineGeometry';
import type {
    RoadNetwork,
    RoadSegment,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';
import {
    findRouteViaWaypoints,
    findShortestRoute,
    pruneUnavailableSegmentIds,
} from './roadRouter';

describe('source road router', () => {
    it('routes a bidirectional chain and returns a zero-edge route', () => {
        const network = createNetwork(
            [node('a', 0, 0), node('b', 3, 0), node('c', 3, 4)],
            [segment('ab', 'a', 'b'), segment('bc', 'b', 'c')],
        );

        expect(
            findShortestRoute({
                network,
                originNodeId: 'a',
                destinationNodeId: 'c',
            }),
        ).toEqual({
            kind: 'found',
            nodeIds: ['a', 'b', 'c'],
            segmentIds: ['ab', 'bc'],
            totalDistance: 7,
        });
        expect(
            findShortestRoute({
                network,
                originNodeId: 'c',
                destinationNodeId: 'a',
            }),
        ).toMatchObject({
            kind: 'found',
            nodeIds: ['c', 'b', 'a'],
            segmentIds: ['bc', 'ab'],
        });
        expect(
            findShortestRoute({
                network,
                originNodeId: 'b',
                destinationNodeId: 'b',
            }),
        ).toEqual({
            kind: 'found',
            nodeIds: ['b'],
            segmentIds: [],
            totalDistance: 0,
        });
    });

    it('chooses a stable ID tie break independently of record insertion order', () => {
        const first = createNetwork(
            [
                node('start', 0, 0),
                node('left', 1, 1),
                node('right', 1, -1),
                node('finish', 2, 0),
            ],
            [
                segment('start-right', 'start', 'right'),
                segment('right-finish', 'right', 'finish'),
                segment('start-left', 'start', 'left'),
                segment('left-finish', 'left', 'finish'),
            ],
        );
        const second = createNetwork(
            Object.values(first.nodes).reverse(),
            Object.values(first.segments).reverse(),
        );

        expect(
            findShortestRoute({
                network: first,
                originNodeId: 'start',
                destinationNodeId: 'finish',
            }),
        ).toEqual(
            findShortestRoute({
                network: second,
                originNodeId: 'start',
                destinationNodeId: 'finish',
            }),
        );
        expect(
            findShortestRoute({
                network: first,
                originNodeId: 'start',
                destinationNodeId: 'finish',
            }),
        ).toMatchObject({
            nodeIds: ['start', 'left', 'finish'],
            segmentIds: ['start-left', 'left-finish'],
        });
    });

    it('uses cubic arc length instead of the endpoint chord', () => {
        const network = createNetwork(
            [node('a', 0, 0), node('b', 10, 0)],
            [
                {
                    ...segment('curve', 'a', 'b'),
                    geometry: {
                        kind: 'cubic-bezier',
                        startControl: { x: 0, z: 10 },
                        endControl: { x: 10, z: 10 },
                    },
                },
            ],
        );
        const result = findShortestRoute({
            network,
            originNodeId: 'a',
            destinationNodeId: 'b',
        });

        expect(result.kind).toBe('found');
        if (result.kind === 'found') {
            expect(result.totalDistance).toBeGreaterThan(10);
            expect(result.totalDistance).toBeCloseTo(
                calculateCenterlineLength(
                    resolveCenterlineGeometry(
                        network.segments.curve!,
                        network.nodes.a!.position,
                        network.nodes.b!.position,
                    ),
                ),
                8,
            );
        }
    });

    it('composes ordered waypoint legs and preserves a non-adjacent loop', () => {
        const network = createNetwork(
            [node('a', 0, 0), node('b', 0, 4), node('c', 3, 4)],
            [segment('ab', 'a', 'b'), segment('bc', 'b', 'c')],
        );

        expect(
            findRouteViaWaypoints({
                network,
                originNodeId: 'a',
                waypointNodeIds: ['b', 'b'],
                destinationNodeId: 'a',
            }),
        ).toEqual({
            kind: 'found',
            nodeIds: ['a', 'b', 'a'],
            segmentIds: ['ab', 'ab'],
            totalDistance: 8,
        });
    });

    it('reports a failed waypoint leg without returning a partial route', () => {
        const network = createNetwork(
            [node('a', 0, 0), node('b', 1, 0), node('c', 2, 0)],
            [segment('ab', 'a', 'b')],
        );

        expect(
            findRouteViaWaypoints({
                network,
                originNodeId: 'a',
                waypointNodeIds: ['b'],
                destinationNodeId: 'c',
            }),
        ).toEqual({
            kind: 'unreachable',
            originNodeId: 'b',
            destinationNodeId: 'c',
            failedLeg: {
                legIndex: 1,
                originNodeId: 'b',
                destinationNodeId: 'c',
            },
        });
    });

    it('reroutes around a closed segment and restores the direct route when reopened', () => {
        const network = createNetwork(
            [
                node('a', 0, 0),
                node('b', 2, 0),
                node('c', 0, 2),
                node('d', 2, 2),
            ],
            [
                segment('direct', 'a', 'b'),
                segment('ac', 'a', 'c'),
                segment('cd', 'c', 'd'),
                segment('db', 'd', 'b'),
            ],
        );

        expect(
            findShortestRoute({
                network,
                originNodeId: 'a',
                destinationNodeId: 'b',
                unavailableSegmentIds: new Set(['direct']),
            }),
        ).toMatchObject({ kind: 'found', segmentIds: ['ac', 'cd', 'db'] });
        expect(
            findShortestRoute({
                network,
                originNodeId: 'a',
                destinationNodeId: 'b',
            }),
        ).toMatchObject({ kind: 'found', segmentIds: ['direct'] });
    });

    it('keeps disconnected crossings disconnected without a shared source node', () => {
        const network = createNetwork(
            [
                node('west', -2, 0),
                node('east', 2, 0),
                node('south', 0, -2),
                node('north', 0, 2),
            ],
            [
                segment('horizontal', 'west', 'east'),
                segment('vertical', 'south', 'north'),
            ],
        );

        expect(
            findShortestRoute({
                network,
                originNodeId: 'west',
                destinationNodeId: 'north',
            }),
        ).toEqual({
            kind: 'unreachable',
            originNodeId: 'west',
            destinationNodeId: 'north',
        });
    });

    it('returns typed outcomes for unknown stops, invalid closures, and malformed networks', () => {
        const network = createNetwork(
            [node('a', 0, 0), node('b', 1, 0)],
            [segment('ab', 'a', 'b')],
        );

        expect(
            findShortestRoute({
                network,
                originNodeId: 'missing',
                destinationNodeId: 'b',
            }),
        ).toEqual({
            kind: 'unknown-origin',
            originNodeId: 'missing',
            destinationNodeId: 'b',
        });
        expect(
            findShortestRoute({
                network,
                originNodeId: 'a',
                destinationNodeId: 'missing',
            }),
        ).toEqual({
            kind: 'unknown-destination',
            originNodeId: 'a',
            destinationNodeId: 'missing',
        });
        expect(
            findRouteViaWaypoints({
                network,
                originNodeId: 'a',
                waypointNodeIds: ['missing'],
                destinationNodeId: 'b',
            }),
        ).toMatchObject({
            kind: 'unknown-waypoint',
            waypointNodeId: 'missing',
        });
        expect(
            findShortestRoute({
                network,
                originNodeId: 'a',
                destinationNodeId: 'b',
                unavailableSegmentIds: new Set(['stale']),
            }),
        ).toEqual({ kind: 'invalid-closure', invalidSegmentIds: ['stale'] });
        expect(
            findShortestRoute({
                network: {
                    ...network,
                    segments: {
                        broken: segment('broken', 'a', 'missing'),
                    },
                },
                originNodeId: 'a',
                destinationNodeId: 'b',
            }),
        ).toMatchObject({ kind: 'invalid-network' });
    });

    it('prunes unavailable IDs deterministically at the editor boundary', () => {
        const network = createNetwork(
            [node('a', 0, 0), node('b', 1, 0)],
            [segment('ab', 'a', 'b')],
        );

        expect(
            pruneUnavailableSegmentIds(network, new Set(['stale', 'ab'])),
        ).toEqual(new Set(['ab']));
    });
});

function createNetwork(
    nodes: readonly RoadNodeFixture[],
    segments: readonly RoadSegment[],
): RoadNetwork {
    return {
        nodes: Object.fromEntries(
            nodes.map((roadNode) => [roadNode.id, roadNode]),
        ),
        segments: Object.fromEntries(
            segments.map((roadSegment) => [roadSegment.id, roadSegment]),
        ),
        profiles: { local: { id: 'local', width: 2 } },
    };
}

interface RoadNodeFixture {
    readonly id: string;
    readonly position: WorldPoint;
}

function node(id: string, x: number, z: number): RoadNodeFixture {
    return { id, position: { x, z } };
}

function segment(
    id: string,
    startNodeId: string,
    endNodeId: string,
): RoadSegment {
    return { id, startNodeId, endNodeId, profileId: 'local' };
}
