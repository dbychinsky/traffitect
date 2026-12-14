import { describe, expect, it } from 'vitest';
import {
    ASYMMETRIC_ROAD_PROFILES,
    createAsymmetricTJunctionNetwork,
} from '#/roads/asymmetricNetwork.fixture';
import {
    isAsymmetricRoadProfile,
    reverseAsymmetricRoadProfile,
} from '#/roads/model';
import { buildRoadCrosswalks } from '#/roads/markings/crosswalkMarkings';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import {
    buildPedestrianCrossingSignAssemblies,
    type PedestrianCrossingSignAssembly,
} from '#/roads/pedestrianCrossingSigns';
import { createTrafficSignPlacements } from '#/traffic/signs/trafficSignPlacement';
import {
    getPedestrianSignClearanceRadius,
    getStopYieldSignClearanceRadius,
} from '#/roads/trafficSignDimensions';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

describe('pedestrian crossing sign placement', () => {
    it('keeps reversed asymmetric approach signs on their original roadside', () => {
        const network = createAsymmetricTJunctionNetwork();
        const reversedNetwork = {
            ...network,
            segments: network.segments.map((segment, index) =>
                index === 0
                    ? {
                          ...segment,
                          endNodeId: segment.startNodeId,
                          profile: isAsymmetricRoadProfile(segment.profile)
                              ? reverseAsymmetricRoadProfile(segment.profile)
                              : segment.profile,
                          startNodeId: segment.endNodeId,
                      }
                    : segment,
            ),
        };
        const graph = buildLaneGraph(reversedNetwork);
        const crosswalks = buildRoadCrosswalks(
            createRoadRenderLayout(reversedNetwork),
            graph,
            {
                roadsideTreatment: 'sidewalk',
                standard: DEFAULT_ROAD_MARKING_STANDARD,
            },
        );
        const signs = buildPedestrianCrossingSignAssemblies(
            crosswalks,
            new Map(
                reversedNetwork.segments.map((segment) => [
                    segment.id,
                    segment.profile,
                ]),
            ),
            'US',
        );

        expect(signs.length).toBeGreaterThan(0);
        expect(
            signs.every(
                (sign) =>
                    Number.isFinite(sign.position.x) &&
                    Number.isFinite(sign.position.z) &&
                    Number.isFinite(sign.headingRadians),
            ),
        ).toBe(true);
    });

    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'preserves clearance from traffic signs for %s',
        (profile) => {
            const baseNetwork = createAsymmetricTJunctionNetwork();
            const network = {
                ...baseNetwork,
                segments: baseNetwork.segments.map((segment) =>
                    segment.id === baseNetwork.segments[0]?.id
                        ? { ...segment, profile }
                        : segment,
                ),
            };
            const graph = buildLaneGraph(network);
            const crosswalks = buildRoadCrosswalks(
                createRoadRenderLayout(network),
                graph,
                {
                    roadsideTreatment: 'sidewalk',
                    standard: DEFAULT_ROAD_MARKING_STANDARD,
                },
            );
            const profiles = new Map(
                network.segments.map((segment) => [
                    segment.id,
                    segment.profile,
                ]),
            );
            const preferred = buildPedestrianCrossingSignAssemblies(
                crosswalks,
                profiles,
                'US',
            );
            const obstacles = preferred.map((sign) => sign.position);
            const placed = buildPedestrianCrossingSignAssemblies(
                crosswalks,
                profiles,
                'US',
                obstacles,
            );

            expect(placed).toHaveLength(preferred.length);
            for (const sign of placed) {
                const hasClearance: boolean = obstacles.every(
                    (obstacle) =>
                        Math.hypot(
                            sign.position.x - obstacle.x,
                            sign.position.z - obstacle.z,
                        ) >=
                        getPedestrianSignClearanceRadius() +
                            getStopYieldSignClearanceRadius(),
                );
                expect(hasClearance).toBe(true);
            }

            const reversed: readonly PedestrianCrossingSignAssembly[] =
                buildPedestrianCrossingSignAssemblies(
                    [...crosswalks].reverse(),
                    profiles,
                    'US',
                    obstacles,
                );
            expect(reversed).toEqual(placed);

            const trafficControlPositions = createTrafficSignPlacements(
                network,
                graph,
            );
            expect(trafficControlPositions).toHaveLength(
                new Set(
                    trafficControlPositions.map(
                        (placement) =>
                            `${placement.nodeId}|${placement.segmentId}`,
                    ),
                ).size,
            );
        },
    );
});
