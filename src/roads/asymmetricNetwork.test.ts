import { describe, expect, it } from 'vitest';
import {
    ASYMMETRIC_ROAD_PROFILES,
    connectRoad,
    createAngledFourWayNetwork,
    createAsymmetricTJunctionNetwork,
    createCurvedAsymmetricNetwork,
    createMixedFourWayNetwork,
    createStraightAsymmetricNetwork,
} from '#/roads/asymmetricNetwork.fixture';
import {
    buildRoadMarkings,
    type DoubleSolidRoadLineMarking,
} from '#/roads/markings/roadMarkings';
import {
    getRoadMaximumPavementOffset,
    getRoadProfileDescriptor,
    getRoadProfileLaneCount,
    getRoadProfileWithDirection,
    getRoadWidth,
    isAsymmetricRoadProfile,
    isOneWayRoadProfile,
    isWideRoadProfile,
    orientRoadProfile,
    reverseAsymmetricRoadProfile,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import {
    addCurvedRoadSegment,
    createRoadNetwork,
    findNearestRoadConnection,
    findNearestRoadSegment,
    insertCurvedRoadSegment,
    insertRoadSegment,
    removeRoadSection,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import {
    createRoadRenderLayout,
    type RoadJunctionPolygon,
    type RoadRenderLayout,
    type RoadRenderSection,
} from '#/roads/roadGeometry';
import { findRoadProfileSupportIssues } from '#/roads/roadProfileSupport';
import {
    validateProfileRoadStrip,
    validateRoadStrip,
} from '#/roads/roadStripValidation';
import { getJoinEdgeOffsets } from '#/roads/widening/roadTransition';
import {
    createExteriorPavementContours,
    createRoadsideGeometry,
} from '#/scene/roads/roadsideRenderGeometry';

function getSection(
    layout: RoadRenderLayout,
    segmentId: string,
): RoadRenderSection {
    const section: RoadRenderSection | undefined = layout.sections.find(
        (candidate) => candidate.id === segmentId,
    );

    if (section === undefined) {
        throw new Error(`Missing section '${segmentId}'.`);
    }

    return section;
}

function getSegment(network: RoadNetwork, segmentId: string): RoadSegment {
    const segment: RoadSegment | undefined = network.segments.find(
        (candidate) => candidate.id === segmentId,
    );

    if (segment === undefined) {
        throw new Error(`Missing segment '${segmentId}'.`);
    }

    return segment;
}

function countRoadOpenings(junction: RoadJunctionPolygon): number {
    return junction.boundarySegments.filter(
        (segment) => segment.kind === 'line' && segment.isRoadOpening,
    ).length;
}

function getContourExtent(
    layout: RoadRenderLayout,
    axis: 'x' | 'z',
): readonly [number, number] {
    const values: readonly number[] = createExteriorPavementContours(
        layout,
    ).flatMap((contour) => contour.map((point) => point[axis]));

    return [Math.min(...values), Math.max(...values)];
}

describe('asymmetric road profile model', () => {
    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'recognises %s and no standard profile',
        (profile) => {
            expect(isAsymmetricRoadProfile(profile)).toBe(true);
            expect(isWideRoadProfile(profile)).toBe(false);
            expect(isOneWayRoadProfile(profile)).toBe(false);
        },
    );

    it.each([
        'two-lane',
        'four-lane',
        'one-way-one-lane',
        'one-way-two-lane',
        'one-way-four-lane',
    ] as const)('does not treat %s as asymmetric', (profile) => {
        expect(isAsymmetricRoadProfile(profile)).toBe(false);
        expect(orientRoadProfile(profile, true)).toBe(profile);
    });

    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'keeps %s unchanged when the direction mode is toggled',
        (profile) => {
            expect(getRoadProfileWithDirection(profile, true)).toBe(profile);
            expect(getRoadProfileWithDirection(profile, false)).toBe(profile);
        },
    );

    it('keeps the direction mapping of the standard profiles', () => {
        expect(getRoadProfileWithDirection('two-lane', true)).toBe(
            'one-way-two-lane',
        );
        expect(getRoadProfileWithDirection('one-way-two-lane', false)).toBe(
            'two-lane',
        );
        expect(getRoadProfileWithDirection('four-lane', true)).toBe(
            'one-way-four-lane',
        );
        expect(getRoadProfileWithDirection('one-way-four-lane', false)).toBe(
            'four-lane',
        );
    });

    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'orients %s against its segment by exchanging the lane counts',
        (profile) => {
            const reversed: RoadProfile = orientRoadProfile(profile, true);

            expect(reversed).toBe(reverseAsymmetricRoadProfile(profile));
            expect(orientRoadProfile(profile, false)).toBe(profile);
            expect(getRoadProfileLaneCount(profile, 'forward')).toBe(
                getRoadProfileLaneCount(reversed, 'backward'),
            );
            expect(getRoadProfileLaneCount(profile, 'backward')).toBe(
                getRoadProfileLaneCount(reversed, 'forward'),
            );
        },
    );

    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'measures the paved width and the widest pavement side of %s',
        (profile) => {
            const descriptor = getRoadProfileDescriptor(profile);

            expect(getRoadWidth(profile)).toBe(descriptor.pavedWidth);
            expect(getRoadMaximumPavementOffset(profile)).toBe(
                Math.max(
                    descriptor.leftPavementOffset,
                    descriptor.rightPavementOffset,
                ),
            );
            expect(getRoadMaximumPavementOffset(profile)).toBeGreaterThan(
                descriptor.pavedWidth / 2,
            );
        },
    );

    it('uses half the paved width as the widest side of balanced profiles', () => {
        expect(getRoadMaximumPavementOffset('two-lane')).toBe(0.625);
        expect(getRoadMaximumPavementOffset('four-lane')).toBe(1.25);
        expect(getRoadMaximumPavementOffset('one-way-two-lane')).toBe(0.625);
    });
});

describe('asymmetric roads in the production road network', () => {
    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'builds a straight %s road with a valid strip and rounded end caps',
        (profile) => {
            const network: RoadNetwork =
                createStraightAsymmetricNetwork(profile);
            const layout: RoadRenderLayout = createRoadRenderLayout(network);
            const section: RoadRenderSection = getSection(layout, 'segment-1');

            expect(getSegment(network, 'segment-1').profile).toBe(profile);
            expect(section.profile).toBe(profile);
            expect(section.hasStartCap).toBe(true);
            expect(section.hasEndCap).toBe(true);
            expect(
                validateProfileRoadStrip(section.pathPoints, profile).valid,
            ).toBe(true);
            expect(findRoadProfileSupportIssues(network)).toEqual([]);
        },
    );

    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'builds a curved %s road with a valid strip',
        (profile) => {
            const network: RoadNetwork = createCurvedAsymmetricNetwork(profile);
            const section: RoadRenderSection = getSection(
                createRoadRenderLayout(network),
                'segment-1',
            );

            expect(getSegment(network, 'segment-1').controlPoint).toEqual({
                x: 0,
                z: 6,
            });
            expect(section.pathPoints.length).toBeGreaterThan(2);
            expect(
                validateProfileRoadStrip(section.pathPoints, profile).valid,
            ).toBe(true);
            expect(findRoadProfileSupportIssues(network)).toEqual([]);
        },
    );

    it('places the extra lanes of a profile on the signed side of the reference path', () => {
        const profile = 'asymmetric-1-forward-2-backward';
        const [forwardMinimum, forwardMaximum] = getContourExtent(
            createRoadRenderLayout(
                createStraightAsymmetricNetwork(profile, false),
            ),
            'z',
        );
        const [reversedMinimum, reversedMaximum] = getContourExtent(
            createRoadRenderLayout(
                createStraightAsymmetricNetwork(profile, true),
            ),
            'z',
        );

        // West to east, the right-hand side is positive z and has one lane.
        expect(forwardMinimum).toBeCloseTo(-1.25, 2);
        expect(forwardMaximum).toBeCloseTo(0.625, 2);
        // East to west, the sides swap.
        expect(reversedMinimum).toBeCloseTo(-0.625, 2);
        expect(reversedMaximum).toBeCloseTo(1.25, 2);
    });

    it.each(['curb', 'sidewalk'] as const)(
        'builds %s geometry around a connected asymmetric junction',
        (treatment) => {
            const layout: RoadRenderLayout = createRoadRenderLayout(
                createAsymmetricTJunctionNetwork(),
            );

            expect(createExteriorPavementContours(layout)).toHaveLength(1);
            expect(
                createRoadsideGeometry(layout, treatment).getAttribute(
                    'position',
                ).count,
            ).toBeGreaterThan(0);
        },
    );

    it('keeps the profile and orientation of both pieces when a crossing road splits it', () => {
        const profile = 'asymmetric-2-forward-3-backward';
        const result = insertRoadSegment(
            createStraightAsymmetricNetwork(profile),
            null,
            { x: 0, z: -8 },
            null,
            { x: 0, z: 8 },
            'two-lane',
        );

        if (!result.success) {
            throw new Error(result.error);
        }

        const first: RoadSegment = getSegment(result.network, 'segment-1');
        const second: RoadSegment = getSegment(result.network, 'segment-2');

        expect(first).toMatchObject({
            id: 'segment-1',
            profile,
            startNodeId: 'node-1',
        });
        expect(second).toMatchObject({
            profile,
            startNodeId: first.endNodeId,
            endNodeId: 'node-2',
        });
        expect(result.network.nodes).toHaveLength(5);
        expect(getSegment(result.network, 'segment-3').profile).toBe(
            'two-lane',
        );
        expect(findRoadProfileSupportIssues(result.network)).toEqual([]);
    });

    it('splits a curved asymmetric road into curved pieces of the same profile', () => {
        const profile = 'asymmetric-2-forward-1-backward';
        const result = insertRoadSegment(
            createCurvedAsymmetricNetwork(profile),
            null,
            { x: 0, z: 0 },
            null,
            { x: 0, z: 10 },
            'two-lane',
        );

        if (!result.success) {
            throw new Error(result.error);
        }

        const pieces: readonly RoadSegment[] = result.network.segments.filter(
            (segment) => segment.profile === profile,
        );

        expect(pieces).toHaveLength(2);
        expect(pieces.every((piece) => piece.controlPoint !== undefined)).toBe(
            true,
        );
        expect(findRoadProfileSupportIssues(result.network)).toEqual([]);
    });

    it('splits an asymmetric road at a new asymmetric curved road crossing it', () => {
        const base: RoadNetwork = createStraightAsymmetricNetwork(
            'asymmetric-3-forward-2-backward',
        );
        const result = insertCurvedRoadSegment(
            base,
            null,
            { x: -3, z: -8 },
            { x: 6, z: 0 },
            null,
            { x: -3, z: 8 },
            'asymmetric-1-forward-2-backward',
        );

        if (!result.success) {
            throw new Error(result.error);
        }

        expect(
            result.network.segments.map((segment) => segment.profile).sort(),
        ).toEqual([
            'asymmetric-1-forward-2-backward',
            'asymmetric-1-forward-2-backward',
            'asymmetric-3-forward-2-backward',
            'asymmetric-3-forward-2-backward',
        ]);
        expect(findRoadProfileSupportIssues(result.network)).toEqual([]);
    });

    it('keeps the profile of the retained part after a road section is removed', () => {
        const profile = 'asymmetric-2-forward-3-backward';
        const network: RoadNetwork = createStraightAsymmetricNetwork(profile);
        const result = removeRoadSection(network, 'segment-1', {
            x: 0,
            z: 0,
        });

        if (!result.success) {
            throw new Error(result.error);
        }

        expect(result.network.segments.length).toBeGreaterThan(0);

        for (const segment of result.network.segments) {
            expect(segment.profile).toBe(profile);
        }

        expect(findRoadProfileSupportIssues(result.network)).toEqual([]);
    });

    it('keeps the identities of unaffected roads when another road is removed', () => {
        const network: RoadNetwork = createAsymmetricTJunctionNetwork();
        const result = removeRoadSection(network, 'segment-3', {
            x: 0,
            z: 9,
        });

        if (!result.success) {
            throw new Error(result.error);
        }

        expect(getSegment(result.network, 'segment-1')).toEqual(
            getSegment(network, 'segment-1'),
        );
        expect(getSegment(result.network, 'segment-2')).toEqual(
            getSegment(network, 'segment-2'),
        );
    });
});

describe('pointer snapping on asymmetric roads', () => {
    it('hits the road anywhere on its wide pavement side', () => {
        // West to east, the left side has two lanes and reaches z = -1.25.
        const network: RoadNetwork = createStraightAsymmetricNetwork(
            'asymmetric-1-forward-2-backward',
        );
        const widePoint: RoadPoint = { x: 0, z: -1.2 };

        expect(findNearestRoadSegment(network, widePoint, 0)).not.toBeNull();
        expect(findNearestRoadConnection(network, widePoint, 0)).not.toBeNull();
    });
});

describe('asymmetric junction geometry in the production road network', () => {
    it.each([
        ['T-junction', createAsymmetricTJunctionNetwork(), 3],
        ['mixed four-way intersection', createMixedFourWayNetwork(), 4],
        ['angled four-way intersection', createAngledFourWayNetwork(), 4],
    ] as const)(
        'creates a contour with an opening for every road of the %s',
        (_name, network, roadCount) => {
            const layout: RoadRenderLayout = createRoadRenderLayout(network);
            const junctions: readonly RoadJunctionPolygon[] =
                layout.junctions.filter(
                    (junction) => junction.pathPoints === null,
                );

            expect(junctions).toHaveLength(1);
            expect(junctions[0].isCompact).toBe(false);
            expect(junctions[0].points.length).toBeGreaterThanOrEqual(3);
            expect(countRoadOpenings(junctions[0])).toBe(roadCount);
            expect(findRoadProfileSupportIssues(network)).toEqual([]);
        },
    );

    it('keeps a valid strip on every trimmed road of the mixed intersection', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            createMixedFourWayNetwork(),
        );

        for (const section of layout.sections) {
            expect(
                validateProfileRoadStrip(section.pathPoints, section.profile)
                    .valid,
            ).toBe(true);
            expect(section.hasStartJunction || section.hasEndJunction).toBe(
                true,
            );
        }
    });

    it.each(['curb', 'sidewalk'] as const)(
        'builds one connected %s contour around the mixed four-way intersection',
        (treatment) => {
            const layout: RoadRenderLayout = createRoadRenderLayout(
                createMixedFourWayNetwork(),
            );

            expect(createExteriorPavementContours(layout)).toHaveLength(1);
            expect(
                createRoadsideGeometry(layout, treatment).getAttribute(
                    'position',
                ).count,
            ).toBeGreaterThan(0);
        },
    );
});

describe('asymmetric profile joins at nodes of two roads', () => {
    const profile = 'asymmetric-2-forward-3-backward';

    it('joins two roads of the same profile and orientation without a transition', () => {
        const network: RoadNetwork = connectRoad(
            createStraightAsymmetricNetwork(profile),
            { x: 10, z: 0 },
            { x: 20, z: 0 },
            profile,
        );

        expect(createRoadRenderLayout(network).junctions).toEqual([]);
        expect(findRoadProfileSupportIssues(network)).toEqual([]);
    });

    it('reads the profile of a reversed segment in the direction of travel', () => {
        // The second road runs against the first one, so its lane counts are
        // exchanged and the profile is the same for a traveller.
        const network: RoadNetwork = connectRoad(
            createStraightAsymmetricNetwork(profile),
            { x: 20, z: 0 },
            { x: 10, z: 0 },
            'asymmetric-3-forward-2-backward',
        );

        expect(createRoadRenderLayout(network).junctions).toEqual([]);
        expect(findRoadProfileSupportIssues(network)).toEqual([]);
    });

    it.each([
        'two-lane',
        'four-lane',
        'one-way-two-lane',
        'asymmetric-2-forward-1-backward',
        'asymmetric-3-forward-2-backward',
    ] as const)('joins a road of the %s profile', (other) => {
        for (const end of [
            { x: 20, z: 0 },
            { x: 18, z: 8 },
        ]) {
            const network: RoadNetwork = connectRoad(
                createStraightAsymmetricNetwork(profile),
                { x: 10, z: 0 },
                end,
                other,
            );
            const [junction] = createRoadRenderLayout(network).junctions;

            expect(junction.pathProfiles).toEqual([profile, other]);
            expect(
                validateRoadStrip(
                    junction.pathPoints ?? [],
                    getJoinEdgeOffsets(
                        junction.pathPoints ?? [],
                        [profile, other],
                        junction.transition,
                    ),
                ).valid,
            ).toBe(true);
            expect(findRoadProfileSupportIssues(network)).toEqual([]);
        }
    });

    it('opens and closes the outer lanes of each direction in a join', () => {
        const network: RoadNetwork = connectRoad(
            createStraightAsymmetricNetwork('asymmetric-2-forward-3-backward'),
            { x: 10, z: 0 },
            { x: 20, z: 0 },
            'two-lane',
        );
        const markings = buildRoadMarkings(
            createRoadRenderLayout(network),
        ).markings.filter((marking) => marking.parent.type === 'junction');
        const dividers = markings.filter((marking) =>
            /:(forward|backward):\d$/.test(marking.id),
        );

        // One lane ends in the forward direction, and two in the other one.
        expect(dividers.map(({ id }) => id.split(':').slice(-2))).toEqual([
            ['backward', '1'],
            ['backward', '2'],
            ['forward', '1'],
        ]);
        expect(
            markings.filter((marking) => marking.role === 'road-edge'),
        ).toHaveLength(2);
    });

    it('builds a valid connector for a bend of equal asymmetric profiles', () => {
        const network: RoadNetwork = connectRoad(
            createStraightAsymmetricNetwork(profile),
            { x: 10, z: 0 },
            { x: 18, z: 8 },
            profile,
        );
        const junction: RoadJunctionPolygon | undefined =
            createRoadRenderLayout(network).junctions.find(
                (candidate) => candidate.pathPoints !== null,
            );

        expect(junction?.pathProfiles).toEqual([profile, profile]);
        expect(
            validateProfileRoadStrip(junction?.pathPoints ?? [], profile).valid,
        ).toBe(true);
        expect(findRoadProfileSupportIssues(network)).toEqual([]);
    });

    it('rejects a hairpin curve whose pavement strip would self-intersect', () => {
        const result = addCurvedRoadSegment(
            createRoadNetwork(),
            null,
            { x: 0, z: 0 },
            { x: 4, z: 0.2 },
            null,
            { x: 0, z: 0.4 },
            profile,
        );

        if (!result.success) {
            throw new Error(result.error);
        }

        expect(
            findRoadProfileSupportIssues(result.network).map(
                (issue) => issue.reason,
            ),
        ).toContain('invalid-road-strip');
    });

    it('keeps the transitions between standard profiles supported', () => {
        let network: RoadNetwork = connectRoad(
            createRoadNetwork(),
            { x: -10, z: 0 },
            { x: 0, z: 0 },
            'two-lane',
        );

        network = connectRoad(
            network,
            { x: 0, z: 0 },
            { x: 10, z: 0 },
            'four-lane',
        );

        expect(createRoadRenderLayout(network).junctions).toHaveLength(1);
        expect(findRoadProfileSupportIssues(network)).toEqual([]);
    });
});

describe('road markings of asymmetric roads', () => {
    it('keeps longitudinal lines continuous across compatible asymmetric joins', () => {
        let network = connectRoad(
            createRoadNetwork(),
            { x: -10, z: 0 },
            { x: 0, z: 0 },
            'asymmetric-1-forward-2-backward',
        );
        network = connectRoad(
            network,
            { x: 10, z: 0 },
            { x: 0, z: 0 },
            'asymmetric-2-forward-1-backward',
        );
        const markings = buildRoadMarkings(
            createRoadRenderLayout(network),
        ).markings;
        const opposingDividers = markings.filter(
            (marking): marking is DoubleSolidRoadLineMarking =>
                marking.role === 'opposing-direction-divider' &&
                marking.parent.type === 'section' &&
                marking.kind === 'double-solid-line',
        );

        expect(opposingDividers).toHaveLength(2);
        for (const marking of opposingDividers) {
            for (const path of marking.paths) {
                const endpoint = path.points.find(
                    (point) => Math.abs(point.x) < 0.000001,
                );
                expect(endpoint).toBeDefined();
            }
        }
    });

    it('generates longitudinal markings for asymmetric junction approaches', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            createAsymmetricTJunctionNetwork(),
        );

        const markings = buildRoadMarkings(layout).markings;

        expect(markings.length).toBeGreaterThan(0);
        expect(
            markings
                .filter((marking) => marking.role === 'road-edge')
                .every((marking) => marking.parent.type === 'section'),
        ).toBe(true);
    });

    it('still generates markings for balanced roads', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            connectRoad(
                createRoadNetwork(),
                { x: -10, z: 0 },
                { x: 10, z: 0 },
                'two-lane',
            ),
        );

        expect(buildRoadMarkings(layout).markings.length).toBeGreaterThan(0);
    });
});
