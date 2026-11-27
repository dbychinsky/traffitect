import { describe, expect, it } from 'vitest';
import {
    CURVED_MAIN_DOUBLE_YELLOW_JUNCTION_NETWORK,
    PERPENDICULAR_T_JUNCTION_NETWORK,
    SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK,
} from '#/roads/junctionRounding.fixture';
import {
    getCrosswalkMarkingOverrides,
    getSegmentCrosswalkMarkings,
    getTrafficControlMarkingOverride,
    getTrafficControlMarkingOverrides,
    hasOnlyMarkingConfigurationChanged,
    removeSegmentCrosswalkMarking,
    removeTrafficControlMarkingOverride,
    setCrosswalkMarkingOverride,
    setSegmentCrosswalkMarking,
    setTrafficControlMarkingOverride,
    type CustomTrafficControlMarkingOverride,
    type TrafficControlMarkingApproach,
    type TrafficControlMarkingOverride,
} from '#/roads/markings/roadMarkingConfiguration';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import {
    evaluateTrafficControlMarkingPlacement,
    resolveTrafficControlMarkings,
    type ResolvedTrafficControlMarking,
    type TrafficControlMarkingPlacementResult,
} from '#/roads/markings/trafficControlMarkings';
import {
    insertRoadSegment,
    removeRoadSection,
    type RoadNetwork,
} from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import {
    createTrafficSignId,
    getTrafficSigns,
    removeTrafficSign,
    setTrafficSign,
    type TrafficSignType,
} from '#/roads/trafficSigns';
import { buildMapCrosswalks } from '#/scene/roads/mapCrosswalks';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { createTrafficSignPlacements } from '#/traffic/signs/trafficSignPlacement';

const STANDARD = DEFAULT_ROAD_MARKING_STANDARD;
const T_NETWORK: RoadNetwork = PERPENDICULAR_T_JUNCTION_NETWORK;
const SIDE_APPROACH: TrafficControlMarkingApproach = {
    nodeId: 'junction',
    segmentId: 'side-north',
};
const MAIN_APPROACH: TrafficControlMarkingApproach = {
    nodeId: 'junction',
    segmentId: 'main-west',
};
const STOP_HALF_DEPTH: number = STANDARD.trafficControl.stopLineWidth / 2;

describe('STOP and YIELD marking management', () => {
    it.each([
        ['stop', 'stop-line'],
        ['yield', 'yield-line'],
    ] as const)(
        'keeps the automatic marking of a %s sign without an override',
        (signType, markingType) => {
            const network: RoadNetwork = withSign(
                T_NETWORK,
                SIDE_APPROACH,
                signType,
            );
            const marking = requireMarking(network, SIDE_APPROACH);

            expect(marking.source).toBe('automatic');
            expect(marking.type).toBe(markingType);
            expect(marking.marking.kind).toBe(markingType);
        },
    );

    it('places a standalone STOP line without a traffic sign', () => {
        const distance: number = getValidDistance(T_NETWORK, SIDE_APPROACH);
        const network: RoadNetwork = withCustom(
            T_NETWORK,
            SIDE_APPROACH,
            'stop-line',
            distance,
        );
        const marking = requireMarking(network, SIDE_APPROACH);

        expect(getTrafficSigns(network)).toHaveLength(0);
        expect(marking.source).toBe('custom');
        expect(marking.distanceFromJunction).toBeCloseTo(distance, 6);
        expect(marking.stopDistance).toBeCloseTo(distance + STOP_HALF_DEPTH, 6);
    });

    it('moves a custom marking by changing only its stored distance', () => {
        const distance: number = getValidDistance(T_NETWORK, SIDE_APPROACH);
        const placed: RoadNetwork = withCustom(
            T_NETWORK,
            SIDE_APPROACH,
            'stop-line',
            distance,
        );
        const moved: RoadNetwork = withCustom(
            placed,
            SIDE_APPROACH,
            'stop-line',
            distance + 0.3,
        );

        expect(getTrafficControlMarkingOverrides(moved)).toHaveLength(1);
        expect(
            requireMarking(moved, SIDE_APPROACH).distanceFromJunction,
        ).toBeCloseTo(distance + 0.3, 6);
    });

    it('keeps a disabled automatic marking absent across road regeneration and restores it', () => {
        const signed: RoadNetwork = withSign(T_NETWORK, SIDE_APPROACH, 'stop');
        const disabled: RoadNetwork = requireNetwork(
            setTrafficControlMarkingOverride(signed, {
                ...SIDE_APPROACH,
                mode: 'disabled',
            }),
        );
        const regenerated: RoadNetwork = requireInsertedRoad(disabled);

        expect(findMarking(disabled, SIDE_APPROACH)).toBeNull();
        expect(findMarking(regenerated, SIDE_APPROACH)).toBeNull();
        expect(getTrafficSigns(regenerated)).toHaveLength(1);

        const restored: RoadNetwork = removeTrafficControlMarkingOverride(
            regenerated,
            SIDE_APPROACH,
        );

        expect(requireMarking(restored, SIDE_APPROACH).source).toBe(
            'automatic',
        );
        expect(restored.markingConfiguration).toBeUndefined();
    });

    it('removes the automatic marking with its sign but keeps a custom marking', () => {
        const signed: RoadNetwork = withSign(T_NETWORK, SIDE_APPROACH, 'stop');
        const unsigned: RoadNetwork = removeTrafficSign(signed, SIDE_APPROACH);

        expect(findMarking(unsigned, SIDE_APPROACH)).toBeNull();

        const custom: RoadNetwork = removeTrafficSign(
            withCustom(
                signed,
                SIDE_APPROACH,
                'stop-line',
                getValidDistance(signed, SIDE_APPROACH),
            ),
            SIDE_APPROACH,
        );

        expect(requireMarking(custom, SIDE_APPROACH).source).toBe('custom');
    });

    it('keeps a contradicting custom marking stored but shows the marking of the new sign', () => {
        const distance: number = getValidDistance(T_NETWORK, SIDE_APPROACH);
        const custom: RoadNetwork = withCustom(
            withSign(T_NETWORK, SIDE_APPROACH, 'stop'),
            SIDE_APPROACH,
            'stop-line',
            distance,
        );
        const replaced: RoadNetwork = withSign(custom, SIDE_APPROACH, 'yield');
        const marking = requireMarking(replaced, SIDE_APPROACH);

        expect(marking.type).toBe('yield-line');
        expect(marking.source).toBe('automatic');
        expect(
            getTrafficControlMarkingOverride(replaced, SIDE_APPROACH),
        ).toMatchObject({ mode: 'custom', type: 'stop-line' });

        const reverted: RoadNetwork = withSign(replaced, SIDE_APPROACH, 'stop');

        expect(requireMarking(reverted, SIDE_APPROACH)).toMatchObject({
            source: 'custom',
            type: 'stop-line',
        });
    });

    it('rejects conflicting traffic-control markings on one approach', () => {
        const distance: number = getValidDistance(T_NETWORK, SIDE_APPROACH);

        expect(
            evaluate(withSign(T_NETWORK, SIDE_APPROACH, 'stop'), {
                ...SIDE_APPROACH,
                distanceFromJunction: distance,
                mode: 'custom',
                type: 'yield-line',
            }),
        ).toEqual({ error: 'sign-conflict', success: false });
        expect(
            evaluate(
                withCustom(T_NETWORK, SIDE_APPROACH, 'stop-line', distance),
                {
                    ...SIDE_APPROACH,
                    distanceFromJunction: distance,
                    mode: 'custom',
                    type: 'yield-line',
                },
            ),
        ).toEqual({ error: 'marking-conflict', success: false });
    });

    it('keeps the regional gap to the crosswalk and the junction', () => {
        const crosswalk: RoadCrosswalk = requireCrosswalk(
            T_NETWORK,
            SIDE_APPROACH,
        );
        const minimum: number =
            crosswalk.nearEdgeDistance +
            STANDARD.crosswalk.controlMarkingGap +
            STOP_HALF_DEPTH;

        expect(
            evaluateStopLine(T_NETWORK, SIDE_APPROACH, minimum - 0.01),
        ).toEqual({ error: 'crosswalk-conflict', success: false });
        expect(
            evaluateStopLine(
                T_NETWORK,
                SIDE_APPROACH,
                crosswalk.nearEdgeDistance,
            ),
        ).toEqual({ error: 'crosswalk-conflict', success: false });
        expect(
            evaluateStopLine(T_NETWORK, SIDE_APPROACH, minimum + 0.01).success,
        ).toBe(true);
        expect(
            evaluateStopLine(
                T_NETWORK,
                SIDE_APPROACH,
                minimum +
                    STANDARD.trafficControl.maximumJunctionSetback -
                    STANDARD.trafficControl.minimumJunctionSetback +
                    0.01,
            ),
        ).toEqual({ error: 'too-far-from-junction', success: false });
    });

    it('rejects a marking too close to a junction without a crosswalk', () => {
        const network: RoadNetwork = requireNetwork(
            setCrosswalkMarkingOverride(T_NETWORK, SIDE_APPROACH, 'disabled'),
        );

        expect(
            evaluateStopLine(
                network,
                SIDE_APPROACH,
                STANDARD.trafficControl.minimumJunctionSetback,
            ),
        ).toEqual({ error: 'junction-conflict', success: false });
        expect(
            evaluateStopLine(
                network,
                SIDE_APPROACH,
                STANDARD.trafficControl.minimumJunctionSetback +
                    STOP_HALF_DEPTH +
                    0.01,
            ).success,
        ).toBe(true);
    });

    it('spans every incoming lane of a multi-lane approach', () => {
        const distance: number = getValidDistance(T_NETWORK, MAIN_APPROACH);
        const marking = requireMarking(
            withCustom(T_NETWORK, MAIN_APPROACH, 'stop-line', distance),
            MAIN_APPROACH,
        );
        const singleLane = requireMarking(
            withCustom(
                T_NETWORK,
                SIDE_APPROACH,
                'stop-line',
                getValidDistance(T_NETWORK, SIDE_APPROACH),
            ),
            SIDE_APPROACH,
        );

        expect(getStopLineLength(marking)).toBeGreaterThan(
            getStopLineLength(singleLane) * 1.8,
        );
    });

    it('places a marking on a curved approach along the local road direction', () => {
        const approach: TrafficControlMarkingApproach = {
            nodeId: 'junction',
            segmentId: 'curved-main',
        };
        const network: RoadNetwork = CURVED_MAIN_DOUBLE_YELLOW_JUNCTION_NETWORK;
        const marking = requireMarking(
            withCustom(
                network,
                approach,
                'yield-line',
                getValidDistance(network, approach, 'yield-line'),
            ),
            approach,
        );

        expect(marking.marking.kind).toBe('yield-line');
        expect(
            marking.marking.kind === 'yield-line'
                ? marking.marking.triangles.length
                : 0,
        ).toBeGreaterThan(1);
    });

    it('rejects an outgoing-only approach of a one-way road', () => {
        const network: RoadNetwork = {
            ...T_NETWORK,
            segments: T_NETWORK.segments.map((segment) =>
                segment.id === 'side-north'
                    ? { ...segment, profile: 'one-way-one-lane' }
                    : segment,
            ),
        };

        expect(
            evaluateStopLine(network, SIDE_APPROACH, 0.8).success === false &&
                evaluateStopLine(network, SIDE_APPROACH, 0.8),
        ).toEqual({ error: 'outgoing-approach', success: false });
    });

    it('rejects a marking that does not fit a short approach', () => {
        const network: RoadNetwork = SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK;
        const approach: TrafficControlMarkingApproach = {
            nodeId: 'east-junction',
            segmentId: 'short-main',
        };

        expect(evaluateStopLine(network, approach, 1.2)).toEqual({
            error: 'insufficient-space',
            success: false,
        });
    });

    it('migrates a marking to the split segment that keeps its junction', () => {
        const distance: number = getValidDistance(T_NETWORK, SIDE_APPROACH);
        const custom: RoadNetwork = withCustom(
            T_NETWORK,
            SIDE_APPROACH,
            'stop-line',
            distance,
        );
        const split = insertRoadSegment(
            custom,
            null,
            { x: -4, z: 8 },
            null,
            { x: 4, z: 8 },
            'two-lane',
        );

        if (!split.success) {
            throw new Error(split.error);
        }

        const overrides = getTrafficControlMarkingOverrides(split.network);
        const migrated = overrides[0];

        expect(overrides).toHaveLength(1);
        expect(migrated?.nodeId).toBe('junction');
        expect(split.network.segments.length).toBeGreaterThan(
            T_NETWORK.segments.length,
        );
        expect(
            split.network.segments.some(
                (segment) =>
                    segment.id === migrated?.segmentId &&
                    (segment.startNodeId === 'junction' ||
                        segment.endNodeId === 'junction'),
            ),
        ).toBe(true);
        expect(
            requireMarking(split.network, {
                nodeId: 'junction',
                segmentId: migrated?.segmentId ?? '',
            }).distanceFromJunction,
        ).toBeCloseTo(distance, 6);
    });

    it('removes a marking override when its approach road is deleted', () => {
        const custom: RoadNetwork = withCustom(
            T_NETWORK,
            SIDE_APPROACH,
            'stop-line',
            getValidDistance(T_NETWORK, SIDE_APPROACH),
        );
        const removal = removeRoadSection(custom, 'side-north', {
            x: 0,
            z: 1,
        });

        if (!removal.success) {
            throw new Error(removal.error);
        }

        expect(
            removal.network.segments.some(
                (segment) =>
                    segment.id === 'side-north' &&
                    (segment.startNodeId === 'junction' ||
                        segment.endNodeId === 'junction'),
            ),
        ).toBe(false);
        expect(getTrafficControlMarkingOverrides(removal.network)).toEqual([]);
    });

    it('preserves crosswalk configuration when STOP and YIELD markings change', () => {
        const withCrosswalks: RoadNetwork = requireNetwork(
            setSegmentCrosswalkMarking(
                requireNetwork(
                    setCrosswalkMarkingOverride(
                        T_NETWORK,
                        MAIN_APPROACH,
                        'disabled',
                    ),
                ),
                'main-east',
                6,
            ),
        );
        const custom: RoadNetwork = withCustom(
            withCrosswalks,
            SIDE_APPROACH,
            'stop-line',
            getValidDistance(withCrosswalks, SIDE_APPROACH),
        );
        const restored: RoadNetwork = removeTrafficControlMarkingOverride(
            custom,
            SIDE_APPROACH,
        );

        expect(getCrosswalkMarkingOverrides(restored)).toEqual(
            getCrosswalkMarkingOverrides(withCrosswalks),
        );
        expect(getSegmentCrosswalkMarkings(restored)).toEqual(
            getSegmentCrosswalkMarkings(withCrosswalks),
        );

        const withoutSegmentCrosswalk: RoadNetwork =
            removeSegmentCrosswalkMarking(
                custom,
                getSegmentCrosswalkMarkings(custom)[0]?.id ?? '',
            );

        expect(getSegmentCrosswalkMarkings(withoutSegmentCrosswalk)).toEqual(
            [],
        );
        expect(
            getTrafficControlMarkingOverrides(withoutSegmentCrosswalk),
        ).toHaveLength(1);
        expect(getCrosswalkMarkingOverrides(withoutSegmentCrosswalk)).toEqual(
            getCrosswalkMarkingOverrides(withCrosswalks),
        );
    });

    it('changes neither the lane graph nor the road geometry', () => {
        const custom: RoadNetwork = withCustom(
            withSign(T_NETWORK, MAIN_APPROACH, 'yield'),
            SIDE_APPROACH,
            'stop-line',
            getValidDistance(T_NETWORK, SIDE_APPROACH),
        );
        const disabled: RoadNetwork = requireNetwork(
            setTrafficControlMarkingOverride(custom, {
                ...MAIN_APPROACH,
                mode: 'disabled',
            }),
        );

        expect(buildLaneGraph(disabled)).toEqual(buildLaneGraph(T_NETWORK));
        expect(createRoadRenderLayout(disabled)).toEqual(
            createRoadRenderLayout(T_NETWORK),
        );
        expect(disabled.nodes).toEqual(T_NETWORK.nodes);
        expect(disabled.segments).toEqual(T_NETWORK.segments);
    });

    it('reports a marking edit as a change of the marking configuration only', () => {
        const signed: RoadNetwork = withSign(T_NETWORK, SIDE_APPROACH, 'stop');
        const disabled: RoadNetwork = requireNetwork(
            setTrafficControlMarkingOverride(signed, {
                ...SIDE_APPROACH,
                mode: 'disabled',
            }),
        );

        expect(hasOnlyMarkingConfigurationChanged(signed, disabled)).toBe(true);
        expect(hasOnlyMarkingConfigurationChanged(T_NETWORK, signed)).toBe(
            false,
        );
        expect(
            hasOnlyMarkingConfigurationChanged(
                disabled,
                requireInsertedRoad(disabled),
            ),
        ).toBe(false);
    });

    it('rejects an override without an existing approach owner', () => {
        expect(
            setTrafficControlMarkingOverride(T_NETWORK, {
                mode: 'disabled',
                nodeId: 'north',
                segmentId: 'main-west',
            }),
        ).toBeNull();
        expect(
            setTrafficControlMarkingOverride(T_NETWORK, {
                ...SIDE_APPROACH,
                distanceFromJunction: Number.NaN,
                mode: 'custom',
                type: 'stop-line',
            }),
        ).toBeNull();
    });
});

function withSign(
    network: RoadNetwork,
    approach: TrafficControlMarkingApproach,
    type: TrafficSignType,
): RoadNetwork {
    const placement = createTrafficSignPlacements(
        network,
        buildLaneGraph(network),
    ).find(
        (candidate) =>
            candidate.nodeId === approach.nodeId &&
            candidate.segmentId === approach.segmentId,
    );

    if (placement === undefined) {
        throw new Error('Missing sign placement.');
    }

    const result = setTrafficSign(network, {
        ...placement,
        id: createTrafficSignId(approach),
        type,
    });

    if (!result.success) {
        throw new Error(result.error);
    }

    return result.network;
}

function withCustom(
    network: RoadNetwork,
    approach: TrafficControlMarkingApproach,
    type: CustomTrafficControlMarkingOverride['type'],
    distanceFromJunction: number,
): RoadNetwork {
    return requireNetwork(
        setTrafficControlMarkingOverride(network, {
            ...approach,
            distanceFromJunction,
            mode: 'custom',
            type,
        }),
    );
}

function requireNetwork(network: RoadNetwork | null): RoadNetwork {
    if (network === null) {
        throw new Error('Expected a configured network.');
    }

    return network;
}

function getCrosswalks(network: RoadNetwork): readonly RoadCrosswalk[] {
    return buildMapCrosswalks(
        network,
        createRoadRenderLayout(network),
        buildLaneGraph(network),
        STANDARD,
    );
}

function resolve(
    network: RoadNetwork,
): readonly ResolvedTrafficControlMarking[] {
    return resolveTrafficControlMarkings(
        buildLaneGraph(network),
        getTrafficSigns(network),
        STANDARD,
        getCrosswalks(network),
        getTrafficControlMarkingOverrides(network),
    );
}

function findMarking(
    network: RoadNetwork,
    approach: TrafficControlMarkingApproach,
): ResolvedTrafficControlMarking | null {
    return (
        resolve(network).find(
            (marking) =>
                marking.nodeId === approach.nodeId &&
                marking.segmentId === approach.segmentId,
        ) ?? null
    );
}

function requireMarking(
    network: RoadNetwork,
    approach: TrafficControlMarkingApproach,
): ResolvedTrafficControlMarking {
    const marking = findMarking(network, approach);

    if (marking === null) {
        throw new Error('Expected an effective marking.');
    }

    return marking;
}

function requireCrosswalk(
    network: RoadNetwork,
    approach: TrafficControlMarkingApproach,
): RoadCrosswalk {
    const crosswalk = getCrosswalks(network).find(
        (candidate) =>
            candidate.kind === 'junction' &&
            candidate.approach.nodeId === approach.nodeId &&
            candidate.approach.segmentId === approach.segmentId,
    );

    if (crosswalk === undefined) {
        throw new Error('Expected a junction crosswalk.');
    }

    return crosswalk;
}

function evaluate(
    network: RoadNetwork,
    candidate: CustomTrafficControlMarkingOverride,
): TrafficControlMarkingPlacementResult {
    const graph: LaneGraph = buildLaneGraph(network);
    const overrides: readonly TrafficControlMarkingOverride[] =
        getTrafficControlMarkingOverrides(network);

    return evaluateTrafficControlMarkingPlacement(
        graph,
        getTrafficSigns(network),
        STANDARD,
        getCrosswalks(network),
        overrides,
        candidate,
    );
}

function evaluateStopLine(
    network: RoadNetwork,
    approach: TrafficControlMarkingApproach,
    distanceFromJunction: number,
): TrafficControlMarkingPlacementResult {
    return evaluate(network, {
        ...approach,
        distanceFromJunction,
        mode: 'custom',
        type: 'stop-line',
    });
}

/**
 * Returns a distance just behind the crosswalk gap of an approach.
 */
function getValidDistance(
    network: RoadNetwork,
    approach: TrafficControlMarkingApproach,
    type: CustomTrafficControlMarkingOverride['type'] = 'stop-line',
): number {
    const crosswalk = getCrosswalks(network).find(
        (candidate) =>
            candidate.kind === 'junction' &&
            candidate.approach.nodeId === approach.nodeId &&
            candidate.approach.segmentId === approach.segmentId,
    );
    const halfDepth: number =
        type === 'stop-line'
            ? STOP_HALF_DEPTH
            : STANDARD.trafficControl.yieldTriangleHeight / 2;

    return (
        Math.max(
            crosswalk === undefined
                ? STANDARD.trafficControl.minimumJunctionSetback
                : crosswalk.nearEdgeDistance +
                      STANDARD.crosswalk.controlMarkingGap,
            STANDARD.trafficControl.minimumJunctionSetback,
        ) +
        halfDepth +
        0.1
    );
}

function getStopLineLength(marking: ResolvedTrafficControlMarking): number {
    return marking.marking.kind === 'stop-line'
        ? marking.marking.path.endDistance - marking.marking.path.startDistance
        : 0;
}

function requireInsertedRoad(network: RoadNetwork): RoadNetwork {
    const result = insertRoadSegment(
        network,
        null,
        { x: 20, z: 20 },
        null,
        { x: 30, z: 20 },
        'two-lane',
    );

    if (!result.success) {
        throw new Error(result.error);
    }

    return result.network;
}
