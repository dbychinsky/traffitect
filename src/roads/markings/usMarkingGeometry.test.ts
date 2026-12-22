import { describe, expect, it } from 'vitest';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import {
    createRoadRenderLayout,
    triangulateRoadPolygon,
} from '#/roads/roadGeometry';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { buildRoadMarkings } from '#/roads/markings/roadMarkings';
import { MARKING_SCENE_UNITS_PER_METRE } from '#/roads/markings/usMarkingReference';
import { createThroughArrowOutline } from '#/roads/markings/pavementSymbolGeometry';
import {
    buildRoadCrosswalks,
    createCrosswalkStripeMarkings,
} from '#/roads/markings/crosswalkMarkings';
import { buildTrafficControlMarkings } from '#/roads/markings/trafficControlMarkings';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { createTrafficSignPlacements } from '#/traffic/signs/trafficSignPlacement';
import { getLaneEndTangent } from '#/traffic/lanes/laneTangents';
import { PAVEMENT_WORD_TEMPLATES } from '#/roads/markings/pavementMarkingCatalog';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

const standard = DEFAULT_ROAD_MARKING_STANDARD;
const scale: number = MARKING_SCENE_UNITS_PER_METRE;

describe('US pavement marking dimensions', () => {
    it('uses one physical scale for longitudinal and transverse paint', () => {
        expect(standard.lineWidth / scale).toBeCloseTo(0.1016);
        expect(standard.dashLength / scale).toBeCloseTo(3.048);
        expect(standard.dashGap / scale).toBeCloseTo(9.144);
        expect(standard.dashGap / standard.dashLength).toBeCloseTo(3);
        expect(standard.trafficControl.stopLineWidth / scale).toBeCloseTo(
            0.6096,
        );
        expect(standard.doubleSolidLineGap).toBeGreaterThan(standard.lineWidth);
        expect(standard.crosswalk.controlMarkingGap / scale).toBeCloseTo(
            1.2192,
        );
    });

    it('paints at least three full-length longitudinal bars on each crossing', () => {
        const network = PERPENDICULAR_T_JUNCTION_NETWORK;
        const crosswalks = buildRoadCrosswalks(
            createRoadRenderLayout(network),
            buildLaneGraph(network),
            { roadsideTreatment: 'sidewalk', standard },
        );
        const stripes = createCrosswalkStripeMarkings(crosswalks, standard);
        expect(crosswalks.length).toBeGreaterThan(0);
        for (const crosswalk of crosswalks) {
            expect(
                (crosswalk.nearEdgeDistance - crosswalk.farEdgeDistance) /
                    scale,
            ).toBeCloseTo(1.8288);
            expect(
                stripes.filter(
                    ({ crosswalkId }) => crosswalkId === crosswalk.id,
                ).length,
            ).toBeGreaterThanOrEqual(3);
        }
        expect(standard.crosswalk.stripeWidth / scale).toBeCloseTo(0.4572);
        expect(standard.crosswalk.stripeGap / scale).toBeCloseTo(0.6096);
    });

    it.each([true, false])(
        'ends lane lines at the stop line only on signed approaches (signed: %s)',
        (isSigned) => {
            const network = PERPENDICULAR_T_JUNCTION_NETWORK;
            const layout = createRoadRenderLayout(network);
            const graph = buildLaneGraph(network);
            const crosswalks = buildRoadCrosswalks(layout, graph, {
                roadsideTreatment: 'sidewalk',
                standard,
            });
            const trafficSigns = isSigned
                ? createTrafficSignPlacements(network, graph).map(
                      (placement, index) => ({
                          ...placement,
                          id: `sign-${index}`,
                          type: 'stop' as const,
                      }),
                  )
                : [];
            const markings = buildRoadMarkings(layout, {
                crosswalks,
                laneGraph: graph,
                trafficSigns,
            }).markings;
            const gap = isSigned ? standard.crosswalk.controlMarkingGap : 0;
            let checkedApproaches = 0;

            for (const section of layout.sections) {
                const length = calculateRoadPathLength(section.pathPoints);
                const dividers = markings.filter(
                    (marking) =>
                        marking.id.startsWith(
                            `section:${section.id}:lane-divider:`,
                        ) &&
                        (marking.kind === 'dashed-line' ||
                            marking.kind === 'solid-line'),
                );

                for (const crosswalk of crosswalks) {
                    const hasSign = trafficSigns.some(
                        (sign) =>
                            sign.nodeId === crosswalk.approach.nodeId &&
                            sign.segmentId === crosswalk.approach.segmentId,
                    );

                    if (
                        crosswalk.approach.segmentId !== section.id ||
                        hasSign !== isSigned
                    ) {
                        continue;
                    }

                    const limit = crosswalk.nearEdgeDistance + gap;
                    const isEnd =
                        section.endJunctionId === crosswalk.approach.nodeId;

                    for (const divider of dividers) {
                        if (
                            divider.kind !== 'dashed-line' &&
                            divider.kind !== 'solid-line'
                        ) {
                            continue;
                        }

                        if (isEnd) {
                            expect(
                                divider.path.endDistance,
                            ).toBeLessThanOrEqual(length - limit + 1e-6);
                        } else {
                            expect(
                                divider.path.startDistance,
                            ).toBeGreaterThanOrEqual(limit - 1e-6);
                        }
                    }
                    if (dividers.some(({ kind }) => kind === 'solid-line')) {
                        checkedApproaches += 1;
                    }
                }
            }

            expect(checkedApproaches).toBeGreaterThan(0);
        },
    );

    it('keeps YIELD triangles at a 1.5 height-to-base ratio pointing upstream', () => {
        const network = PERPENDICULAR_T_JUNCTION_NETWORK;
        const graph = buildLaneGraph(network);
        const placement = createTrafficSignPlacements(network, graph)[0];
        const lane = graph.lanes.find(
            ({ endNodeId, segmentId }) =>
                endNodeId === placement.nodeId &&
                segmentId === placement.segmentId,
        );
        if (lane === undefined) {
            throw new Error('Missing signed approach lane.');
        }
        const tangent = getLaneEndTangent(lane);
        if (tangent === null) {
            throw new Error('Missing approach tangent.');
        }
        const [marking] = buildTrafficControlMarkings(
            graph,
            [{ ...placement, id: 'yield', type: 'yield' }],
            standard,
        );
        if (marking?.kind !== 'yield-line') {
            throw new Error('Missing YIELD line.');
        }
        for (const triangle of marking.triangles) {
            const base: number = Math.hypot(
                triangle.rightBase.x - triangle.leftBase.x,
                triangle.rightBase.z - triangle.leftBase.z,
            );
            const dx: number =
                triangle.tip.x -
                (triangle.leftBase.x + triangle.rightBase.x) / 2;
            const dz: number =
                triangle.tip.z -
                (triangle.leftBase.z + triangle.rightBase.z) / 2;
            expect(base / scale).toBeCloseTo(0.4572);
            expect(Math.hypot(dx, dz) / base).toBeCloseTo(1.5);
            expect(dx * tangent.x + dz * tangent.z).toBeLessThan(0);
        }
    });

    it('preserves the concave SHS arrow shoulders and rotates the whole outline', () => {
        const points = createThroughArrowOutline(
            { x: 0, z: 0 },
            { x: 0, z: 1 },
        );
        const rotated = createThroughArrowOutline(
            { x: 3, z: 4 },
            { x: 1, z: 0 },
        );
        expect(points).toHaveLength(7);
        expect(triangulateRoadPolygon(points)).toHaveLength(15);
        expect(
            (Math.max(...points.map(({ z }) => z)) -
                Math.min(...points.map(({ z }) => z))) /
                scale,
        ).toBeCloseTo(2.8956);
        expect(points[3].z).toBeGreaterThan(points[2].z);
        expect(points[6].z).toBeGreaterThan(points[0].z);
        for (const [index, point] of points.entries()) {
            expect(rotated[index].x).toBeCloseTo(3 + point.z);
            expect(rotated[index].z).toBeCloseTo(4 - point.x);
        }
    });

    it('keeps future word order and marks the alphabet as approximate', () => {
        expect(PAVEMENT_WORD_TEMPLATES.STOP_AHEAD.wordsInTravelOrder).toEqual([
            'STOP',
            'AHEAD',
        ]);
        for (const template of Object.values(PAVEMENT_WORD_TEMPLATES)) {
            expect(template.outlineStatus).toBe('approximate-stroke-font');
            expect(template.minimumHeightMetres).toBeCloseTo(1.8288);
            expect(template.selectedHeightMetres).toBeGreaterThanOrEqual(
                template.minimumHeightMetres,
            );
            expect(template.alphabetSource).toContain('/SHSe/Pavement.pdf');
        }
    });
});
