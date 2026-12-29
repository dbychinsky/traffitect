import { describe, expect, it } from 'vitest';
import {
    getRoadProfileDescriptor,
    getRoadProfileWithDirection,
    HIGHWAY_SHOULDER_WIDTH,
    isHighwayProfile,
    isOneWayRoadProfile,
} from '#/roads/model';
import { buildLaneUseControlSigns } from '#/roads/laneUseControlSigns';
import { insertRoadSegment, type RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import type { SegmentCrosswalkMarking } from '#/roads/markings/roadMarkingConfiguration';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { proposeDepotPlacement } from '#/roadService/depotPlacement';
import { buildMapCrosswalks } from '#/scene/roads/mapCrosswalks';
import { createRoadsideGeometry } from '#/scene/roads/roadsideRenderGeometry';
import { createHighwayNetwork } from '#/test/fixtures/highwayNetwork';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { createTrafficSignPlacements } from '#/traffic/signs/trafficSignPlacement';

const NETWORK: RoadNetwork = createHighwayNetwork();

describe('highway profile', () => {
    it('is one carriageway with two lanes between shoulders', () => {
        const highway = getRoadProfileDescriptor('highway');
        const street = getRoadProfileDescriptor('one-way-two-lane');

        expect(isHighwayProfile('highway')).toBe(true);
        expect(isHighwayProfile('one-way-two-lane')).toBe(false);
        expect(isOneWayRoadProfile('highway')).toBe(true);
        expect(highway.forwardLaneCenterOffsets).toEqual(
            street.forwardLaneCenterOffsets,
        );
        expect(highway.pavedWidth).toBe(
            street.pavedWidth + 2 * HIGHWAY_SHOULDER_WIDTH,
        );
    });

    it('has no two-way variant', () => {
        expect(getRoadProfileWithDirection('highway', false)).toBe('highway');
        expect(getRoadProfileWithDirection('highway', true)).toBe('highway');
    });

    it('lets traffic drive through a crossing', () => {
        const graph = buildLaneGraph(NETWORK);
        const connected = new Set(
            graph.connections.map(({ sourceLaneId, targetLaneId }) =>
                [sourceLaneId, targetLaneId].join('>'),
            ),
        );

        for (const index of [0, 1]) {
            expect(
                connected.has(
                    `highway-1:forward:${index}>highway-2:forward:${index}`,
                ),
            ).toBe(true);
        }
        expect(graph.trajectoryIssues).toEqual([]);
    });

    it('has no crosswalks at its junctions or on its road', () => {
        const crosswalk: SegmentCrosswalkMarking = {
            distanceAlongSegment: 8,
            id: 'crosswalk-1',
            segmentId: 'highway-1',
        };
        const build = (network: RoadNetwork): number =>
            buildMapCrosswalks(
                network,
                createRoadRenderLayout(network),
                buildLaneGraph(network),
                DEFAULT_ROAD_MARKING_STANDARD,
            ).length;
        const withCrosswalk: RoadNetwork = {
            ...NETWORK,
            markingConfiguration: {
                crosswalks: [],
                segmentCrosswalks: [crosswalk],
            },
        };
        const asStreet = (network: RoadNetwork): RoadNetwork => ({
            ...network,
            segments: network.segments.map((segment) =>
                segment.profile === 'highway'
                    ? { ...segment, profile: 'one-way-two-lane' }
                    : segment,
            ),
        });

        expect(build(withCrosswalk)).toBe(0);
        expect(build(asStreet(withCrosswalk))).toBe(5);
    });

    it.each(['curb', 'sidewalk'] as const)(
        'has no %s, but the street keeps it',
        (treatment) => {
            const position = createRoadsideGeometry(
                createRoadRenderLayout(NETWORK),
                treatment,
            ).getAttribute('position');
            const points = Array.from(
                { length: position.count },
                (_, index) => ({
                    x: position.getX(index),
                    z: position.getZ(index),
                }),
            );

            expect(points.some(({ z }) => Math.abs(z) > 5)).toBe(false);
            expect(points.some(({ x }) => Math.abs(x) > 15)).toBe(true);
        },
    );

    it.each(['curb', 'sidewalk'] as const)(
        'has no %s on the far side of a T-junction',
        (treatment) => {
            const position = createRoadsideGeometry(
                createRoadRenderLayout({
                    ...NETWORK,
                    nodes: NETWORK.nodes.filter(({ id }) => id !== 'west'),
                    segments: NETWORK.segments.filter(
                        ({ id }) => id !== 'street-1',
                    ),
                }),
                treatment,
            ).getAttribute('position');
            const xs = Array.from({ length: position.count }, (_, index) =>
                position.getX(index),
            );

            expect(Math.min(...xs)).toBeGreaterThan(0);
            expect(Math.max(...xs)).toBeGreaterThan(15);
        },
    );

    it('keeps STOP and lane-use signs off the shoulder', () => {
        const graph = buildLaneGraph(NETWORK);
        const signs = [
            ...createTrafficSignPlacements(NETWORK, graph),
            ...buildLaneUseControlSigns(NETWORK, graph).signs,
        ].filter(({ segmentId }) => segmentId === 'highway-1');

        expect(signs.length).toBeGreaterThan(0);
        for (const { position } of signs) {
            expect(position.x).toBeLessThan(-0.9375);
        }
    });

    it('has no depot driveways', () => {
        const build = (profile: 'highway' | 'one-way-two-lane') => {
            const road = insertRoadSegment(
                { nodes: [], segments: [] },
                null,
                { x: -20, z: 0 },
                null,
                { x: 20, z: 0 },
                profile,
            );
            if (!road.success) throw new Error(road.error);

            return proposeDepotPlacement(
                road.network,
                [],
                { x: 0, z: 5 },
                0,
                50,
                'depot-1',
            ).error;
        };

        expect(build('one-way-two-lane')).toBeNull();
        expect(build('highway')).toBe('no-road-access');
    });
});
