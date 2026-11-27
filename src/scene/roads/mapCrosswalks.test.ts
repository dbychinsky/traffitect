import { describe, expect, it } from 'vitest';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    buildMapCrosswalks,
    createCrossingStops,
} from '#/scene/roads/mapCrosswalks';
import { createTrafficSignPlacements } from '#/traffic/signs/trafficSignPlacement';
import { buildTrafficControlMarkings } from '#/roads/markings/trafficControlMarkings';
import { getLaneEndTangent } from '#/traffic/lanes/laneTangents';
import { setCrosswalkMarkingOverride } from '#/roads/markings/roadMarkingConfiguration';

describe('map crosswalks', () => {
    it.each(['stop', 'yield'] as const)(
        'places the simulation stop before the actual %s paint, including its depth',
        (type) => {
            const network = PERPENDICULAR_T_JUNCTION_NETWORK;
            const graph = buildLaneGraph(network);
            const standard = DEFAULT_ROAD_MARKING_STANDARD;
            const crosswalks = buildMapCrosswalks(
                network,
                createRoadRenderLayout(network),
                graph,
                standard,
            );
            const placement = createTrafficSignPlacements(network, graph)[0];
            const sign = { ...placement, id: 'control', type };
            const stops = createCrossingStops(
                crosswalks,
                graph,
                [sign],
                standard,
            );
            const stop = stops.find(
                ({ nodeId, segmentId }) =>
                    nodeId === sign.nodeId && segmentId === sign.segmentId,
            );
            const lane = graph.lanes.find(
                ({ endNodeId, segmentId }) =>
                    endNodeId === sign.nodeId && segmentId === sign.segmentId,
            );
            const [marking] = buildTrafficControlMarkings(
                graph,
                [sign],
                standard,
                crosswalks,
            );
            if (
                stop === undefined ||
                lane === undefined ||
                (marking?.kind !== 'stop-line' &&
                    marking?.kind !== 'yield-line')
            ) {
                throw new Error('Missing controlled approach.');
            }
            const end = lane.centerline.at(-1);
            const tangent = getLaneEndTangent(lane);
            if (end === undefined || tangent === null) {
                throw new Error('Missing approach endpoint.');
            }
            const vertices =
                marking.kind === 'stop-line'
                    ? marking.path.points
                    : marking.triangles.flatMap(
                          ({ leftBase, rightBase, tip }) => [
                              leftBase,
                              rightBase,
                              tip,
                          ],
                      );
            const paintEdge =
                Math.max(
                    ...vertices.map(
                        (point) =>
                            (end.x - point.x) * tangent.x +
                            (end.z - point.z) * tangent.z,
                    ),
                ) + (marking.kind === 'stop-line' ? marking.width / 2 : 0);
            expect(stop.distance).toBeCloseTo(paintEdge);
            const crossing = crosswalks.find(
                ({ approach }) =>
                    approach.nodeId === sign.nodeId &&
                    approach.segmentId === sign.segmentId,
            );
            expect(crossing).toBeDefined();
            expect(
                stop.distance - (crossing?.nearEdgeDistance ?? 0),
            ).toBeGreaterThanOrEqual(standard.crosswalk.controlMarkingGap);
        },
    );

    it('gives traffic a stop position at the road-side edge of every painted crosswalk', () => {
        const crosswalks = buildMapCrosswalks(
            PERPENDICULAR_T_JUNCTION_NETWORK,
            createRoadRenderLayout(PERPENDICULAR_T_JUNCTION_NETWORK),
            buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK),
            DEFAULT_ROAD_MARKING_STANDARD,
        );

        expect(crosswalks.length).toBeGreaterThan(0);
        expect(
            createCrossingStops(
                crosswalks,
                buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK),
            ),
        ).toEqual(
            crosswalks.map((crosswalk) => ({
                distance: crosswalk.nearEdgeDistance,
                nodeId: crosswalk.approach.nodeId,
                segmentId: crosswalk.approach.segmentId,
            })),
        );
    });

    it('removes rendered and simulation crossing stops for a disabled road mouth', () => {
        const network = PERPENDICULAR_T_JUNCTION_NETWORK;
        const graph = buildLaneGraph(network);
        const layout = createRoadRenderLayout(network);
        const automatic = buildMapCrosswalks(
            network,
            layout,
            graph,
            DEFAULT_ROAD_MARKING_STANDARD,
        );
        const crosswalk = automatic[0];

        if (crosswalk === undefined) {
            throw new Error('Expected a generated crosswalk.');
        }

        const disabled = setCrosswalkMarkingOverride(
            network,
            crosswalk.approach,
            'disabled',
        );
        if (disabled === null) {
            throw new Error('Expected a valid crosswalk owner.');
        }

        const effective = buildMapCrosswalks(
            disabled,
            createRoadRenderLayout(disabled),
            buildLaneGraph(disabled),
            DEFAULT_ROAD_MARKING_STANDARD,
        );

        expect(effective.map((candidate) => candidate.id)).not.toContain(
            crosswalk.id,
        );
        expect(
            createCrossingStops(effective, buildLaneGraph(disabled)).some(
                (stop) =>
                    stop.nodeId === crosswalk.approach.nodeId &&
                    stop.segmentId === crosswalk.approach.segmentId,
            ),
        ).toBe(false);
    });
});
