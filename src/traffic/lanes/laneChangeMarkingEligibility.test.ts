import { describe, expect, it } from 'vitest';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import {
    applyLongitudinalMarkingEdit,
    setSegmentCrosswalkMarking,
} from '#/roads/markings/roadMarkingConfiguration';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { buildRoadMarkings } from '#/roads/markings/roadMarkings';
import type { RoadProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { buildMapCrosswalks } from '#/scene/roads/mapCrosswalks';
import {
    evaluateLaneChangeMarkingEligibility,
    type LaneChangeMarkingEligibilityRequest,
} from '#/traffic/lanes/laneChangeMarkingEligibility';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

describe('semantic lane-change marking eligibility', () => {
    it.each([
        ['four-lane', 'forward', 0, 'divider:1'],
        ['four-lane', 'backward', 0, 'divider:0'],
        ['one-way-four-lane', 'forward', 0, 'divider:2'],
        ['one-way-four-lane', 'forward', 1, 'divider:1'],
        ['one-way-four-lane', 'forward', 2, 'divider:0'],
        ['asymmetric-1-forward-2-backward', 'backward', 0, 'divider:0'],
        ['asymmetric-2-forward-1-backward', 'forward', 0, 'divider:0'],
        ['asymmetric-2-forward-3-backward', 'backward', 1, 'divider:1'],
        ['asymmetric-3-forward-2-backward', 'forward', 1, 'divider:1'],
    ] as const)(
        'resolves %s %s lane %i to %s in both crossing directions',
        (profile, direction, index, boundary) => {
            const network = edit(
                createNetwork(profile),
                boundary,
                'solid',
                8,
                12,
            );
            for (const [source, target] of [
                [index, index + 1],
                [index + 1, index],
            ]) {
                const request = createRequest(
                    network,
                    direction,
                    source,
                    target,
                );
                expect(evaluateLaneChangeMarkingEligibility(request)).toEqual({
                    permitted: false,
                    reason: 'prohibited-marking',
                });
                expect(
                    evaluateLaneChangeMarkingEligibility({
                        ...request,
                        segmentDistance: 20,
                    }),
                ).toEqual({ permitted: true });
            }
        },
    );

    it.each(['dashed', 'disabled', 'solid', 'double-solid'] as const)(
        'applies the %s policy and only to the edited interval',
        (pattern) => {
            const network = edit(
                createNetwork('one-way-two-lane'),
                'divider:0',
                pattern,
                8,
                12,
            );
            const request = createRequest(network, 'forward', 0, 1);
            expect(evaluateLaneChangeMarkingEligibility(request)).toEqual(
                pattern === 'dashed' || pattern === 'disabled'
                    ? { permitted: true }
                    : { permitted: false, reason: 'prohibited-marking' },
            );
            expect(
                evaluateLaneChangeMarkingEligibility({
                    ...request,
                    segmentDistance: 20,
                }),
            ).toEqual({ permitted: true });
        },
    );

    it('prohibits a transition shared by dashed and solid intervals', () => {
        const network = edit(
            createNetwork('one-way-two-lane'),
            'divider:0',
            'solid',
            8,
            12,
        );
        const request = createRequest(network, 'forward', 0, 1);
        for (const segmentDistance of [8, 12]) {
            expect(
                evaluateLaneChangeMarkingEligibility({
                    ...request,
                    segmentDistance,
                }),
            ).toEqual({ permitted: false, reason: 'prohibited-marking' });
        }
    });

    it('resolves curved segment distances with the existing marking pipeline', () => {
        const network = edit(
            createNetwork('one-way-two-lane', true),
            'divider:0',
            'double-solid',
            8,
            12,
        );
        const request = createRequest(network, 'forward', 0, 1);
        expect(evaluateLaneChangeMarkingEligibility(request)).toEqual({
            permitted: false,
            reason: 'prohibited-marking',
        });
        expect(
            evaluateLaneChangeMarkingEligibility({
                ...request,
                segmentDistance: 20,
            }),
        ).toEqual({ permitted: true });
    });

    it('uses the automatic solid approach and respects a dashed override', () => {
        const network = PERPENDICULAR_T_JUNCTION_NETWORK;
        const initial = createRequest(network, 'forward', 0, 1, 'main-west');
        const section = initial.layout.sections.find(
            (candidate) => candidate.id === 'main-west',
        );
        expect(section).toBeDefined();
        const markings = buildRoadMarkings(initial.layout, {
            crosswalks: initial.crosswalks,
            laneGraph: initial.graph,
        });
        const solid = markings.markings.find(
            (marking) =>
                marking.id.startsWith(
                    'section:main-west:lane-divider:1:approach',
                ) && marking.kind === 'solid-line',
        );
        if (solid?.kind !== 'solid-line' || section === undefined) {
            throw new Error('Expected an automatic solid approach.');
        }
        const approach = {
            ...initial,
            segmentDistance:
                section.startPoint.x +
                12 +
                ((solid.path.startDistance + solid.path.endDistance) /
                    2 /
                    calculateRoadPathLength(solid.path.points)) *
                    calculateRoadPathLength(section.pathPoints),
        };
        expect(evaluateLaneChangeMarkingEligibility(approach)).toEqual({
            permitted: false,
            reason: 'prohibited-marking',
        });
        const configured = edit(
            network,
            'divider:1',
            'dashed',
            0,
            12,
            'main-west',
        );
        const overridden = createRequest(
            configured,
            'forward',
            0,
            1,
            'main-west',
        );
        expect(
            evaluateLaneChangeMarkingEligibility({
                ...overridden,
                segmentDistance: approach.segmentDistance,
            }),
        ).toEqual({ permitted: true });
    });

    it('fails closed at a mid-block crosswalk even when the line is disabled', () => {
        const base = createNetwork('one-way-two-lane');
        const withCrosswalk = setSegmentCrosswalkMarking(base, 'road', 20);
        expect(withCrosswalk).not.toBeNull();
        const network = edit(withCrosswalk!, 'divider:0', 'disabled', 5, 35);
        const request = createRequest(network, 'forward', 0, 1);
        expect(
            evaluateLaneChangeMarkingEligibility({
                ...request,
                segmentDistance: 20,
            }),
        ).toEqual({ permitted: false, reason: 'unknown-geometry' });
        expect(evaluateLaneChangeMarkingEligibility(request)).toEqual({
            permitted: true,
        });
        expect(
            evaluateLaneChangeMarkingEligibility({
                ...request,
                segmentDistance: 36,
            }),
        ).toEqual({ permitted: true });
    });

    it('uses the automatic pattern when a stored override is not permitted by the standard', () => {
        const network = applyLongitudinalMarkingEdit(
            createNetwork('one-way-two-lane'),
            {
                boundary: 'divider:0',
                configuration: { pattern: 'solid-dashed', solidSide: 'left' },
                endDistance: 12,
                role: 'lane-divider',
                segmentId: 'road',
                startDistance: 8,
            },
        );
        if (network === null) throw new Error('Expected a stored override.');
        expect(
            evaluateLaneChangeMarkingEligibility(
                createRequest(network, 'forward', 0, 1),
            ),
        ).toEqual({ permitted: true });
    });

    it('does not mutate the supplied network, graph or marking geometry', () => {
        const request = createRequest(
            edit(
                createNetwork('one-way-two-lane'),
                'divider:0',
                'disabled',
                8,
                12,
            ),
            'forward',
            0,
            1,
        );
        const before = structuredClone(request);
        expect(evaluateLaneChangeMarkingEligibility(request)).toEqual({
            permitted: true,
        });
        expect(request).toEqual(before);
    });

    it('rejects opposing, non-adjacent, missing and out-of-range geometry', () => {
        const request = createRequest(
            createNetwork('four-lane'),
            'forward',
            0,
            1,
        );
        expect(
            evaluateLaneChangeMarkingEligibility({
                ...request,
                targetLaneId: 'road:backward:0',
            }),
        ).toEqual({ permitted: false, reason: 'non-adjacent-lanes' });
        expect(
            evaluateLaneChangeMarkingEligibility({
                ...request,
                targetLaneId: 'missing',
            }),
        ).toEqual({ permitted: false, reason: 'non-adjacent-lanes' });
        for (const segmentDistance of [-1, 41, Number.NaN]) {
            expect(
                evaluateLaneChangeMarkingEligibility({
                    ...request,
                    segmentDistance,
                }),
            ).toEqual({ permitted: false, reason: 'unknown-geometry' });
        }
        expect(
            evaluateLaneChangeMarkingEligibility({
                ...request,
                layout: { sections: [], junctions: [] },
            }),
        ).toEqual({ permitted: false, reason: 'unknown-geometry' });
        const section = request.layout.sections[0];
        expect(
            evaluateLaneChangeMarkingEligibility({
                ...request,
                layout: {
                    ...request.layout,
                    sections: [
                        {
                            ...section,
                            startPoint: { x: Number.NaN, z: 0 },
                        },
                    ],
                },
            }),
        ).toEqual({ permitted: false, reason: 'unknown-geometry' });
    });
});

function createNetwork(
    profile: RoadProfile,
    curved: boolean = false,
): RoadNetwork {
    return {
        nodes: [
            { id: 'a', point: { x: 0, z: 0 } },
            { id: 'b', point: { x: 40, z: 0 } },
        ],
        segments: [
            {
                id: 'road',
                startNodeId: 'a',
                endNodeId: 'b',
                profile,
                ...(curved ? { controlPoint: { x: 20, z: 8 } } : {}),
            },
        ],
    };
}

function edit(
    network: RoadNetwork,
    boundary: `divider:${number}`,
    pattern: 'dashed' | 'disabled' | 'solid' | 'double-solid',
    startDistance: number,
    endDistance: number,
    segmentId: string = 'road',
): RoadNetwork {
    const updated = applyLongitudinalMarkingEdit(network, {
        boundary,
        configuration: { pattern },
        endDistance,
        role: 'lane-divider',
        segmentId,
        startDistance,
    });
    if (updated === null) throw new Error('Expected a valid marking edit.');
    return updated;
}

function createRequest(
    network: RoadNetwork,
    direction: 'forward' | 'backward',
    source: number,
    target: number,
    segmentId: string = 'road',
): LaneChangeMarkingEligibilityRequest {
    const graph = buildLaneGraph(network);
    const layout = createRoadRenderLayout(network);
    return {
        crosswalks: buildMapCrosswalks(
            network,
            layout,
            graph,
            DEFAULT_ROAD_MARKING_STANDARD,
        ),
        graph,
        layout,
        network,
        segmentDistance: 10,
        sourceLaneId: `${segmentId}:${direction}:${source}`,
        standardId: 'US',
        targetLaneId: `${segmentId}:${direction}:${target}`,
    };
}
