import { describe, expect, it } from 'vitest';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import {
    resolveScenarioTrafficLocationPresentations,
    type ScenarioTrafficLocationPresentation,
} from '#/gameplay/scenarioTrafficPresentation';
import type { RoadNetwork } from '#/roads/network';
import {
    SMALL_TOWN_LOCATIONS,
    SMALL_TOWN_NETWORK,
    SMALL_TOWN_PLACES,
} from '#/traffic/parking/smallTown.fixture';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';

describe('scenario traffic location presentation', () => {
    it('resolves all scenario locations and access markers from network references', () => {
        const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const graph: LaneGraph = buildLaneGraph(network);
        const presentations: readonly ScenarioTrafficLocationPresentation[] =
            resolveScenarioTrafficLocationPresentations(
                network,
                graph,
                NORTH_VILLAGE.trafficLocations,
                NORTH_VILLAGE.initialNetwork,
            );

        expect(presentations.map(({ location }) => location.id)).toEqual([
            'residential',
            'employment',
            'west-connection',
            'east-connection',
        ]);
        expect(
            presentations.map(({ accessMarkers }) => accessMarkers.length),
        ).toEqual([2, 2, 1, 1]);
        expect(presentations.every(({ isAvailable }) => isAvailable)).toBe(
            true,
        );
        expect(
            presentations
                .flatMap(({ accessMarkers }) => accessMarkers)
                .every(
                    (marker) =>
                        marker.arrivalAvailable && marker.departureAvailable,
                ),
        ).toBe(true);
    });

    it('labels buildings in their middle without access markers', () => {
        const resolve = (network: RoadNetwork) =>
            resolveScenarioTrafficLocationPresentations(
                network,
                buildLaneGraph(network),
                SMALL_TOWN_LOCATIONS,
                SMALL_TOWN_NETWORK,
                SMALL_TOWN_PLACES,
            );
        const [homes] = resolve(SMALL_TOWN_NETWORK);

        expect(homes.accessMarkers).toEqual([]);
        expect(homes.isAvailable).toBe(true);
        expect(homes.labelPosition?.x).toBeCloseTo(-19.38);
        expect(resolve({ nodes: [], segments: [] })[0].isAvailable).toBe(false);
    });

    it('moves marker positions with current road nodes without changing location identity', () => {
        const initialNetwork: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const movedNetwork: RoadNetwork = {
            ...initialNetwork,
            nodes: initialNetwork.nodes.map((node) =>
                node.id === 'residential-north'
                    ? {
                          ...node,
                          point: {
                              x: node.point.x - 3,
                              z: node.point.z + 1,
                          },
                      }
                    : node,
            ),
        };
        const presentations = resolveScenarioTrafficLocationPresentations(
            movedNetwork,
            buildLaneGraph(movedNetwork),
            NORTH_VILLAGE.trafficLocations,
            initialNetwork,
        );
        const residential = presentations.find(
            ({ location }) => location.id === 'residential',
        );

        expect(residential?.location.id).toBe('residential');
        expect(
            residential?.accessMarkers.find(
                (marker) => marker.nodeId === 'residential-north',
            )?.position,
        ).toEqual({ x: -13, z: -8 });
    });

    it('marks a removed access unavailable without showing an active direction', () => {
        const initialNetwork: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const editedNetwork: RoadNetwork = {
            ...initialNetwork,
            segments: initialNetwork.segments.filter(
                (segment) => segment.id !== 'residential-north-road',
            ),
        };
        const presentations = resolveScenarioTrafficLocationPresentations(
            editedNetwork,
            buildLaneGraph(editedNetwork),
            NORTH_VILLAGE.trafficLocations,
            initialNetwork,
        );
        const residential = presentations.find(
            ({ location }) => location.id === 'residential',
        );
        const removedAccess = residential?.accessMarkers.find(
            (marker) => marker.segmentId === 'residential-north-road',
        );

        expect(residential?.isAvailable).toBe(true);
        expect(removedAccess).toMatchObject({
            arrivalAvailable: false,
            departureAvailable: false,
            nodeId: 'residential-north',
            position: { x: -10, z: -9 },
        });
    });

    it('keeps an unavailable marker at its scenario reference when its node is removed', () => {
        const initialNetwork: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const editedNetwork: RoadNetwork = {
            ...initialNetwork,
            nodes: initialNetwork.nodes.filter(
                (node) => node.id !== 'residential-north',
            ),
            segments: initialNetwork.segments.filter(
                (segment) => segment.id !== 'residential-north-road',
            ),
        };
        const presentations = resolveScenarioTrafficLocationPresentations(
            editedNetwork,
            buildLaneGraph(editedNetwork),
            NORTH_VILLAGE.trafficLocations,
            initialNetwork,
        );
        const residential = presentations.find(
            ({ location }) => location.id === 'residential',
        );
        const removedAccess = residential?.accessMarkers.find(
            (marker) => marker.segmentId === 'residential-north-road',
        );

        expect(removedAccess?.position).toEqual({ x: -10, z: -9 });
        expect(removedAccess?.arrivalAvailable).toBe(false);
        expect(removedAccess?.departureAvailable).toBe(false);
    });
});
