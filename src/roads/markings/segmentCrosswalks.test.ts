import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/roads/network';
import {
    insertRoadSegment,
    type InsertRoadSegmentResult,
} from '#/roads/network';
import {
    removeSegmentCrosswalkMarking,
    setSegmentCrosswalkMarking,
} from '#/roads/markings/roadMarkingConfiguration';
import { resolveRoadCrosswalks } from '#/roads/markings/roadMarkingResolution';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import {
    buildRoadMarkings,
    type RoadMarking,
} from '#/roads/markings/roadMarkings';
import { buildPedestrianCrossingSignAssemblies } from '#/roads/pedestrianCrossingSigns';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { getRoadProfileDescriptor } from '#/roads/model';

describe('segment crosswalks', () => {
    it('places multiple crossings on a straight two-way road without changing topology', () => {
        const network = createStraightNetwork('two-lane');
        const first = requireNetwork(
            setSegmentCrosswalkMarking(network, 'main', 5),
        );
        const second = requireNetwork(
            setSegmentCrosswalkMarking(first, 'main', 14),
        );
        const crosswalks = resolveCrosswalks(second);

        expect(crosswalks).toHaveLength(2);
        expect(
            crosswalks.every((crosswalk) => crosswalk.kind === 'segment'),
        ).toBe(true);
        expect(second.nodes).toEqual(network.nodes);
        expect(second.segments).toEqual(network.segments);
    });

    it('follows a curved path and keeps an eligible perpendicular crossing', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'start', point: { x: -10, z: 0 } },
                { id: 'end', point: { x: 10, z: 0 } },
            ],
            segments: [
                {
                    controlPoint: { x: 0, z: 7 },
                    endNodeId: 'end',
                    id: 'curve',
                    profile: 'two-lane',
                    startNodeId: 'start',
                },
            ],
        };
        const configured = requireNetwork(
            setSegmentCrosswalkMarking(network, 'curve', 11),
        );
        const crosswalk = resolveCrosswalks(configured).find(
            (candidate) => candidate.kind === 'segment',
        );

        expect(crosswalk).toBeDefined();
        expect(Math.abs(crosswalk?.travelDirection.z ?? 0)).toBeGreaterThan(
            0.01,
        );
    });

    it('suppresses overlapping placements while keeping their semantic records', () => {
        const network = createStraightNetwork('one-way-one-lane');
        const first = requireNetwork(
            setSegmentCrosswalkMarking(network, 'main', 8),
        );
        const second = requireNetwork(
            setSegmentCrosswalkMarking(first, 'main', 8.1),
        );

        expect(second.markingConfiguration?.segmentCrosswalks).toHaveLength(2);
        expect(resolveCrosswalks(second)).toHaveLength(1);
    });

    it('removes a segment crossing without affecting junction overrides', () => {
        const network = createStraightNetwork('two-lane');
        const configured = requireNetwork(
            setSegmentCrosswalkMarking(network, 'main', 8),
        );
        const id = configured.markingConfiguration?.segmentCrosswalks?.[0]?.id;

        expect(id).toBeDefined();
        const removed = removeSegmentCrosswalkMarking(configured, id!);
        expect(removed.markingConfiguration).toBeUndefined();
    });

    it('generates one warning-sign assembly per vehicle approach', () => {
        const twoWay = requireNetwork(
            setSegmentCrosswalkMarking(
                createStraightNetwork('two-lane'),
                'main',
                8,
            ),
        );
        const oneWay = requireNetwork(
            setSegmentCrosswalkMarking(
                createStraightNetwork('one-way-one-lane'),
                'main',
                8,
            ),
        );

        expect(buildSigns(twoWay)).toHaveLength(2);
        expect(buildSigns(oneWay)).toHaveLength(1);
        expect(buildSigns(twoWay)[0]?.crosswalkId).toContain(
            'crosswalk:segment:',
        );
    });

    it('rebuilds warning signs when a crossing moves or is removed', () => {
        const placed = requireNetwork(
            setSegmentCrosswalkMarking(
                createStraightNetwork('two-lane'),
                'main',
                6,
            ),
        );
        const id = placed.markingConfiguration?.segmentCrosswalks?.[0]?.id;
        const moved = requireNetwork(
            setSegmentCrosswalkMarking(placed, 'main', 14, id),
        );

        expect(buildSigns(placed)[0]?.position.x).toBeCloseTo(5.65);
        expect(buildSigns(moved)[0]?.position.x).toBeCloseTo(13.65);
        expect(
            buildSigns(removeSegmentCrosswalkMarking(moved, id!)),
        ).toHaveLength(0);
    });

    it.each([
        ['asymmetric-1-forward-2-backward', 1, 2],
        ['asymmetric-2-forward-1-backward', 2, 1],
        ['asymmetric-2-forward-3-backward', 2, 3],
        ['asymmetric-3-forward-2-backward', 3, 2],
    ] as const)(
        'places both crossing signs outside the signed pavement edges for %s',
        (profile, forwardLaneCount, backwardLaneCount) => {
            const network = requireNetwork(
                setSegmentCrosswalkMarking(
                    createStraightNetwork(profile),
                    'main',
                    8,
                ),
            );
            const signs = buildSigns(network);
            const descriptor = getRoadProfileDescriptor(profile);

            expect(signs).toHaveLength(2);
            expect(signs.map((sign) => sign.direction.x)).toEqual([1, -1]);
            expect(signs[0]?.position.z).toBeCloseTo(
                descriptor.rightBoundaryOffset + 0.24,
            );
            expect(signs[1]?.position.z).toBeCloseTo(
                descriptor.leftBoundaryOffset - 0.24,
            );
            expect(forwardLaneCount + backwardLaneCount).toBe(
                descriptor.totalLaneCount,
            );
        },
    );

    it('removes longitudinal paint through the crossing and resumes afterward', () => {
        const network = requireNetwork(
            setSegmentCrosswalkMarking(
                createStraightNetwork('two-lane'),
                'main',
                8,
            ),
        );
        const layout = createRoadRenderLayout(network);
        const crosswalk = resolveCrosswalks(network)[0];
        const markings = buildRoadMarkings(layout, {
            crosswalks: resolveCrosswalks(network),
            standardId: 'US',
        }).markings.filter(
            (
                marking,
            ): marking is Extract<RoadMarking, { readonly path: unknown }> =>
                marking.parent.type === 'section' &&
                (marking.kind === 'solid-line' ||
                    marking.kind === 'dashed-line'),
        );
        const halfDepth =
            ((crosswalk?.nearEdgeDistance ?? 0) -
                (crosswalk?.farEdgeDistance ?? 0)) /
            2;

        expect(markings).not.toHaveLength(0);
        expect(
            markings.every(
                (marking) =>
                    marking.path.endDistance <= 8 - halfDepth ||
                    marking.path.startDistance >= 8 + halfDepth,
            ),
        ).toBe(true);
        expect(markings.some((marking) => marking.path.endDistance < 8)).toBe(
            true,
        );
        expect(markings.some((marking) => marking.path.startDistance > 8)).toBe(
            true,
        );
    });

    it('remaps a crossing across a split using physical segment lengths', () => {
        const configured = requireNetwork(
            setSegmentCrosswalkMarking(
                createStraightNetwork('two-lane'),
                'main',
                14,
            ),
        );
        const result: InsertRoadSegmentResult = insertRoadSegment(
            configured,
            null,
            { x: 10, z: -5 },
            null,
            { x: 10, z: 5 },
        );

        if (!result.success) {
            throw new Error(result.error);
        }

        const crossing =
            result.network.markingConfiguration?.segmentCrosswalks?.[0];
        const containingSegment = result.network.segments.find(
            (segment) => segment.id === crossing?.segmentId,
        );

        expect(crossing).toBeDefined();
        expect(containingSegment).toBeDefined();
        expect(crossing?.distanceAlongSegment).toBeCloseTo(4);
    });
});

function buildSigns(network: RoadNetwork) {
    const crosswalks = resolveCrosswalks(network);
    return buildPedestrianCrossingSignAssemblies(
        crosswalks,
        new Map(
            network.segments.map((segment) => [segment.id, segment.profile]),
        ),
        'US',
    );
}

function resolveCrosswalks(network: RoadNetwork) {
    return resolveRoadCrosswalks(
        network,
        createRoadRenderLayout(network),
        buildLaneGraph(network),
        {
            roadsideTreatment: 'sidewalk',
            standard: DEFAULT_ROAD_MARKING_STANDARD,
        },
    );
}

function createStraightNetwork(
    profile:
        | 'one-way-one-lane'
        | 'two-lane'
        | 'asymmetric-1-forward-2-backward'
        | 'asymmetric-2-forward-1-backward'
        | 'asymmetric-2-forward-3-backward'
        | 'asymmetric-3-forward-2-backward',
): RoadNetwork {
    return {
        nodes: [
            { id: 'start', point: { x: 0, z: 0 } },
            { id: 'end', point: { x: 20, z: 0 } },
        ],
        segments: [
            {
                endNodeId: 'end',
                id: 'main',
                profile,
                startNodeId: 'start',
            },
        ],
    };
}

function requireNetwork(network: RoadNetwork | null): RoadNetwork {
    if (network === null) {
        throw new Error('Expected a valid network mutation.');
    }
    return network;
}
