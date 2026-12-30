import { describe, expect, it } from 'vitest';
import {
    ASYMMETRIC_ROAD_PROFILES,
    createAsymmetricTJunctionNetwork,
    createMixedFourWayNetwork,
    connectRoad,
} from '#/roads/asymmetricNetwork.fixture';
import { buildLaneUseControlSigns } from '#/roads/laneUseControlSigns';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { resolveLaneUseArrowMarkings } from '#/roads/markings/laneUseArrowMarkings';
import {
    createSegmentRoadCrosswalk,
    buildRoadCrosswalks,
} from '#/roads/markings/crosswalkMarkings';
import { buildPedestrianCrossingSignAssemblies } from '#/roads/pedestrianCrossingSigns';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { resolveTrafficControlMarkings } from '#/roads/markings/trafficControlMarkings';
import {
    createTrafficSignApproachAnchor,
    createTrafficSignPlacements,
} from '#/traffic/signs/trafficSignPlacement';
import { createRoadNetwork } from '#/roads/network';
import { getStopYieldSignClearanceRadius } from '#/roads/trafficSignDimensions';

const ASYMMETRIC_APPROACH_NETWORKS = ASYMMETRIC_ROAD_PROFILES.map(
    (profile, index) => {
        const center = { x: 0, z: 0 };
        const profileNetwork = connectRoad(
            createRoadNetwork(),
            { x: -10, z: 0 },
            center,
            profile,
        );
        return connectRoad(
            profileNetwork,
            center,
            { x: 0, z: 10 },
            index % 2 === 0 ? 'two-lane' : 'four-lane',
        );
    },
);

describe('asymmetric road infrastructure', () => {
    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'builds manual crossings and signs from the signed edges of %s',
        (profile) => {
            const path = [
                { x: -10, z: 0 },
                { x: 10, z: 0 },
            ] as const;
            const crossing = createSegmentRoadCrosswalk(
                'crossing',
                'road',
                profile,
                path,
                10,
                DEFAULT_ROAD_MARKING_STANDARD,
            );
            if (crossing === null) {
                throw new Error('Expected a valid segment crossing.');
            }
            const signs = buildPedestrianCrossingSignAssemblies(
                [crossing],
                new Map([['road', profile]]),
                'US',
            );

            expect(
                crossing.roadEdgeOffsets[1] - crossing.roadEdgeOffsets[0],
            ).toBeCloseTo((profile.includes('3-') ? 5 : 3) * 0.625);
            expect(signs).toHaveLength(2);
            expect(signs[0]?.position.z).toBeGreaterThan(
                crossing.roadEdgeOffsets[1],
            );
            expect(signs[1]?.position.z).toBeLessThan(
                crossing.roadEdgeOffsets[0],
            );
        },
    );

    it('places one warning sign on each incoming asymmetric junction crossing', () => {
        const network = createAsymmetricTJunctionNetwork();
        const graph = buildLaneGraph(network);
        const crossings = buildRoadCrosswalks(
            createRoadRenderLayout(network),
            graph,
            {
                roadsideTreatment: 'sidewalk',
                standard: DEFAULT_ROAD_MARKING_STANDARD,
            },
        );
        const signs = buildPedestrianCrossingSignAssemblies(
            crossings,
            new Map(
                network.segments.map((segment) => [
                    segment.id,
                    segment.profile,
                ]),
            ),
            'US',
        );

        expect(crossings.length).toBeGreaterThan(0);
        expect(signs).toHaveLength(crossings.length);
        expect(signs.every((sign) => sign.crosswalkId !== '')).toBe(true);
    });

    it.each([...ASYMMETRIC_APPROACH_NETWORKS, createMixedFourWayNetwork()])(
        'resolves traffic-control lines using only incoming physical lanes',
        (network) => {
            const graph = buildLaneGraph(network);
            const placements = createTrafficSignPlacements(network, graph);
            expect(
                createTrafficSignPlacements(network, {
                    ...graph,
                    lanes: [...graph.lanes].reverse(),
                }),
            ).toEqual(placements);
            const signs = placements.map((placement, index) => ({
                ...placement,
                id: `test-sign:${index}`,
                type: index % 2 === 0 ? ('stop' as const) : ('yield' as const),
            }));
            const markings = resolveTrafficControlMarkings(
                graph,
                signs,
                DEFAULT_ROAD_MARKING_STANDARD,
            );

            expect(markings.length).toBeGreaterThan(0);
            for (const resolved of markings) {
                const approachLanes = graph.lanes.filter(
                    (lane) =>
                        lane.endNodeId === resolved.nodeId &&
                        lane.segmentId === resolved.segmentId,
                );
                expect(approachLanes.length).toBeGreaterThan(0);
                if (resolved.marking.kind === 'stop-line') {
                    expect(resolved.marking.path.points).toHaveLength(2);
                    const sign = signs.find(
                        (candidate) =>
                            candidate.nodeId === resolved.nodeId &&
                            candidate.segmentId === resolved.segmentId,
                    );
                    const anchor =
                        sign === undefined
                            ? null
                            : createTrafficSignApproachAnchor(graph, sign);
                    if (anchor === null) {
                        throw new Error('Expected the signed approach anchor.');
                    }
                    const normal = {
                        x: -anchor.tangent.z,
                        z: anchor.tangent.x,
                    };
                    const expectedOffsets = anchor.lanes.map(
                        ({ lane, point }) =>
                            (point.x - anchor.center.x) * normal.x +
                            (point.z - anchor.center.z) * normal.z +
                            lane.width / 2,
                    );
                    // The line does not touch the lines beside the lanes.
                    const endGap: number =
                        DEFAULT_ROAD_MARKING_STANDARD.edgeInset +
                        DEFAULT_ROAD_MARKING_STANDARD.lineWidth * 1.5;
                    const actualOffsets = resolved.marking.path.points.map(
                        (point) =>
                            (point.x - anchor.center.x) * normal.x +
                            (point.z - anchor.center.z) * normal.z,
                    );
                    expect(Math.min(...actualOffsets)).toBeCloseTo(
                        Math.min(
                            ...anchor.lanes.map(
                                ({ lane, point }) =>
                                    (point.x - anchor.center.x) * normal.x +
                                    (point.z - anchor.center.z) * normal.z -
                                    lane.width / 2 +
                                    endGap,
                            ),
                        ),
                    );
                    expect(Math.max(...actualOffsets)).toBeCloseTo(
                        Math.max(...expectedOffsets) - endGap,
                    );
                } else {
                    expect(resolved.marking.triangles.length).toBeGreaterThan(
                        0,
                    );
                }
            }
        },
    );

    it('moves a new STOP/YIELD placement clear of an existing sign assembly', () => {
        const network = ASYMMETRIC_APPROACH_NETWORKS[0];
        if (network === undefined) {
            throw new Error('Expected an asymmetric approach network.');
        }
        const graph = buildLaneGraph(network);
        const placements = createTrafficSignPlacements(network, graph);
        const existingPlacement = placements[0];
        const blockedPlacement = placements[1];
        if (existingPlacement === undefined || blockedPlacement === undefined) {
            throw new Error('Expected two approach placements.');
        }
        const networkWithExistingSign = {
            ...network,
            trafficSigns: [
                {
                    ...existingPlacement,
                    id: 'existing-stop-sign',
                    position: blockedPlacement.position,
                    type: 'stop' as const,
                },
            ],
        };
        const alternative = createTrafficSignPlacements(
            networkWithExistingSign,
            graph,
        ).find(
            (placement) =>
                placement.nodeId === blockedPlacement.nodeId &&
                placement.segmentId === blockedPlacement.segmentId,
        );

        expect(alternative).toBeDefined();
        if (alternative === undefined) return;
        expect(
            Math.hypot(
                alternative.position.x - blockedPlacement.position.x,
                alternative.position.z - blockedPlacement.position.z,
            ),
        ).toBeGreaterThanOrEqual(getStopYieldSignClearanceRadius() * 2);
    });

    it('derives lane-use sign layouts from connected lanes on asymmetric approaches', () => {
        const network = createMixedFourWayNetwork();
        const graph = buildLaneGraph(network);
        const resolution = buildLaneUseControlSigns(network, graph);

        expect(resolution.signs.length).toBeGreaterThan(0);
        for (const sign of resolution.signs) {
            const incomingLaneCount = graph.lanes.filter(
                (lane) =>
                    lane.endNodeId === sign.nodeId &&
                    lane.segmentId === sign.segmentId,
            ).length;
            expect(sign.lanes.length).toBeLessThanOrEqual(incomingLaneCount);
            expect(sign.lanes.every((movements) => movements.length > 0)).toBe(
                true,
            );
        }
    });

    it.each(ASYMMETRIC_APPROACH_NETWORKS)(
        'generates lane-use arrows only for connected physical lanes',
        (network) => {
            const graph = buildLaneGraph(network);
            const markings = resolveLaneUseArrowMarkings(
                graph,
                network.markingConfiguration?.laneMovements ?? [],
                DEFAULT_ROAD_MARKING_STANDARD,
                [],
                [],
            );
            const sourceLaneIds = new Set(
                graph.connections.map((connection) => connection.sourceLaneId),
            );

            expect(markings.length).toBeGreaterThan(0);
            for (const marking of markings) {
                const sourceLaneId = marking.id
                    .replace('lane-use-arrow:', '')
                    .split(':')
                    .slice(1)
                    .join(':');
                expect(sourceLaneIds.has(sourceLaneId)).toBe(true);
                expect(marking.polygons.length).toBeGreaterThan(0);
            }
        },
    );
});
