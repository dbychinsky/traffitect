import { describe, expect, it } from 'vitest';
import { createStraightAsymmetricNetwork } from '#/roads/asymmetricNetwork.fixture';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import {
    applyLongitudinalMarkingEdit,
    getCrosswalkMarkingOverrides,
    getLongitudinalMarkingOverrides,
    getTrafficControlMarkingOverrides,
    pruneRoadMarkingConfiguration,
    setCrosswalkMarkingOverride,
    setSegmentCrosswalkMarking,
    setTrafficControlMarkingOverride,
    type LongitudinalMarkingEdit,
} from '#/roads/markings/roadMarkingConfiguration';
import {
    getLongitudinalMarkingBoundaries,
    getLongitudinalMarkingSideLines,
} from '#/roads/markings/longitudinalMarkingBoundaries';
import {
    getLongitudinalCrossingIntervals,
    resolveSectionLongitudinalOverrides,
} from '#/roads/markings/longitudinalMarkingResolution';
import {
    buildRoadMarkings,
    type RoadMarking,
} from '#/roads/markings/roadMarkings';
import { findLongitudinalMarkingSelection } from '#/roads/markings/longitudinalMarkingPlacement';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import {
    insertRoadSegment,
    removeRoadSection,
    type RoadNetwork,
} from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { getTrafficSigns } from '#/roads/trafficSigns';
import { buildMapCrosswalks } from '#/scene/roads/mapCrosswalks';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

const STANDARD = DEFAULT_ROAD_MARKING_STANDARD;

const STRAIGHT_ROAD: RoadNetwork = {
    nodes: [
        { id: 'a', point: { x: 0, z: 0 } },
        { id: 'b', point: { x: 12, z: 0 } },
    ],
    segments: [
        { endNodeId: 'b', id: 'road', profile: 'two-lane', startNodeId: 'a' },
    ],
};

const CENTER_EDIT: Omit<LongitudinalMarkingEdit, 'configuration'> = {
    boundary: 'center',
    endDistance: 12,
    role: 'opposing-direction-divider',
    segmentId: 'road',
    startDistance: 0,
};

describe('longitudinal marking configuration', () => {
    it.each([
        ['asymmetric-1-forward-2-backward', 'center', 0.3125],
        ['asymmetric-2-forward-1-backward', 'center', -0.3125],
        ['asymmetric-2-forward-3-backward', 'divider:1', -0.3125],
        ['asymmetric-3-forward-2-backward', 'divider:1', 0.3125],
    ] as const)(
        'selects the profile-aware line on %s',
        (profile, expectedBoundary, expectedOffset) => {
            const network = createStraightAsymmetricNetwork(profile);
            const selection = findLongitudinalMarkingSelection(
                network,
                STANDARD,
                { x: 5, z: expectedOffset },
            );

            expect(selection).toMatchObject({
                boundary: expectedBoundary,
                offset: expectedOffset,
                segmentId: network.segments[0].id,
            });
        },
    );

    it('describes the logical lines of every road profile', () => {
        expect(
            getLongitudinalMarkingBoundaries('two-lane', 0).map(({ id }) => id),
        ).toEqual(['edge:left', 'center', 'edge:right']);
        expect(
            getLongitudinalMarkingBoundaries('four-lane', 0).map(
                ({ id, role }) => `${id}:${role}`,
            ),
        ).toEqual([
            'edge:left:road-edge',
            'divider:0:lane-divider',
            'center:opposing-direction-divider',
            'divider:1:lane-divider',
            'edge:right:road-edge',
        ]);
        expect(
            getLongitudinalMarkingBoundaries('one-way-four-lane', 0).filter(
                ({ role }) => role === 'lane-divider',
            ),
        ).toHaveLength(3);
        expect(
            getLongitudinalMarkingBoundaries('one-way-one-lane', 0).map(
                ({ id }) => id,
            ),
        ).toEqual(['edge:left', 'edge:right']);
    });

    it('keeps directional separators and edges at their existing offsets', () => {
        expect(getLongitudinalMarkingBoundaries('four-lane', 0.1)).toEqual([
            { id: 'edge:left', offset: -1.15, role: 'road-edge' },
            { id: 'divider:0', offset: -0.625, role: 'lane-divider' },
            { id: 'center', offset: 0, role: 'opposing-direction-divider' },
            { id: 'divider:1', offset: 0.625, role: 'lane-divider' },
            { id: 'edge:right', offset: 1.15, role: 'road-edge' },
        ]);
        expect(getLongitudinalMarkingBoundaries('one-way-two-lane', 0)).toEqual(
            [
                { id: 'edge:left', offset: -0.625, role: 'road-edge' },
                { id: 'divider:0', offset: 0, role: 'lane-divider' },
                { id: 'edge:right', offset: 0.625, role: 'road-edge' },
            ],
        );
    });

    it('stores one whole-segment interval', () => {
        const network = edit(STRAIGHT_ROAD, {
            ...CENTER_EDIT,
            configuration: { pattern: 'double-solid' },
        });

        expect(getLongitudinalMarkingOverrides(network)).toEqual([
            {
                boundary: 'center',
                endDistance: 12,
                pattern: 'double-solid',
                role: 'opposing-direction-divider',
                segmentId: 'road',
                startDistance: 0,
            },
        ]);
    });

    it('replaces only the overlapped part of earlier intervals', () => {
        const network = edit(
            edit(STRAIGHT_ROAD, {
                ...CENTER_EDIT,
                configuration: { pattern: 'double-solid' },
            }),
            {
                ...CENTER_EDIT,
                configuration: { pattern: 'disabled' },
                endDistance: 7,
                startDistance: 4,
            },
        );

        expect(
            getLongitudinalMarkingOverrides(network).map(
                ({ endDistance, pattern, startDistance }) => [
                    startDistance,
                    endDistance,
                    pattern,
                ],
            ),
        ).toEqual([
            [0, 4, 'double-solid'],
            [4, 7, 'disabled'],
            [7, 12, 'double-solid'],
        ]);
    });

    it('restores automatic behavior only inside the selected interval', () => {
        const network = edit(
            edit(STRAIGHT_ROAD, {
                ...CENTER_EDIT,
                configuration: { pattern: 'double-solid' },
            }),
            {
                ...CENTER_EDIT,
                configuration: 'automatic',
                endDistance: 9,
                startDistance: 3,
            },
        );

        expect(
            getLongitudinalMarkingOverrides(network).map(
                ({ endDistance, startDistance }) => [
                    startDistance,
                    endDistance,
                ],
            ),
        ).toEqual([
            [0, 3],
            [9, 12],
        ]);
    });

    it('merges adjacent intervals with the same configuration', () => {
        const network = edit(
            edit(STRAIGHT_ROAD, {
                ...CENTER_EDIT,
                configuration: { pattern: 'solid-dashed', solidSide: 'left' },
                endDistance: 5,
            }),
            {
                ...CENTER_EDIT,
                configuration: { pattern: 'solid-dashed', solidSide: 'left' },
                startDistance: 5,
            },
        );

        expect(getLongitudinalMarkingOverrides(network)).toHaveLength(1);
        expect(getLongitudinalMarkingOverrides(network)[0]).toMatchObject({
            endDistance: 12,
            startDistance: 0,
        });
    });

    it('keeps both asymmetric orientations as different configurations', () => {
        const network = edit(
            edit(STRAIGHT_ROAD, {
                ...CENTER_EDIT,
                configuration: { pattern: 'solid-dashed', solidSide: 'left' },
                endDistance: 5,
            }),
            {
                ...CENTER_EDIT,
                configuration: { pattern: 'solid-dashed', solidSide: 'right' },
                startDistance: 5,
            },
        );

        expect(
            getLongitudinalMarkingOverrides(network).map(
                ({ solidSide }) => solidSide,
            ),
        ).toEqual(['left', 'right']);
        expect(
            getLongitudinalCrossingIntervals(network, 'road', 'center').map(
                ({ sideLines }) => sideLines,
            ),
        ).toEqual([
            { left: 'solid', right: 'dashed' },
            { left: 'dashed', right: 'solid' },
        ]);
    });

    it('rejects invalid intervals, lines, and incomplete configurations', () => {
        expect(
            applyLongitudinalMarkingEdit(STRAIGHT_ROAD, {
                ...CENTER_EDIT,
                configuration: { pattern: 'solid' },
                endDistance: 3,
                startDistance: 3,
            }),
        ).toBeNull();
        expect(
            applyLongitudinalMarkingEdit(STRAIGHT_ROAD, {
                ...CENTER_EDIT,
                boundary: 'divider:0',
                configuration: { pattern: 'solid' },
                role: 'lane-divider',
            }),
        ).toBeNull();
        expect(
            applyLongitudinalMarkingEdit(STRAIGHT_ROAD, {
                ...CENTER_EDIT,
                configuration: { pattern: 'solid' },
                role: 'road-edge',
            }),
        ).toBeNull();
        expect(
            applyLongitudinalMarkingEdit(STRAIGHT_ROAD, {
                ...CENTER_EDIT,
                configuration: { pattern: 'solid-dashed' },
            }),
        ).toBeNull();
    });

    it('splits an interval over the segments of a split road', () => {
        const network = edit(STRAIGHT_ROAD, {
            ...CENTER_EDIT,
            configuration: { pattern: 'solid-dashed', solidSide: 'right' },
            endDistance: 9,
            startDistance: 2,
        });
        const outside = edit(STRAIGHT_ROAD, {
            ...CENTER_EDIT,
            configuration: { pattern: 'double-solid' },
            endDistance: 3,
            startDistance: 1,
        });
        const crossing = insertRoadSegment(
            network,
            null,
            { x: 6, z: -5 },
            null,
            { x: 6, z: 5 },
            'two-lane',
        );
        const crossingOutside = insertRoadSegment(
            outside,
            null,
            { x: 6, z: -5 },
            null,
            { x: 6, z: 5 },
            'two-lane',
        );

        if (!crossing.success || !crossingOutside.success) {
            throw new Error('Expected the crossing road.');
        }

        const pieces = getLongitudinalMarkingOverrides(crossing.network);

        expect(
            pieces.map(({ endDistance, startDistance }) => [
                Number(startDistance.toFixed(6)),
                Number(endDistance.toFixed(6)),
            ]),
        ).toEqual([
            [2, 6],
            [0, 3],
        ]);
        expect(new Set(pieces.map(({ segmentId }) => segmentId)).size).toBe(2);
        expect(pieces.every(({ solidSide }) => solidSide === 'right')).toBe(
            true,
        );
        expect(
            getLongitudinalMarkingOverrides(crossingOutside.network),
        ).toEqual([
            expect.objectContaining({ endDistance: 3, startDistance: 1 }),
        ]);
    });

    it('keeps the physical interval when the start of a road is removed', () => {
        const network = edit(STRAIGHT_ROAD, {
            ...CENTER_EDIT,
            configuration: { pattern: 'double-solid' },
            endDistance: 10,
            startDistance: 6,
        });
        const removal = removeRoadSection(network, 'road', { x: 1, z: 0 });

        if (!removal.success) {
            throw new Error(removal.error);
        }

        const segment = removal.network.segments[0];
        const startNode = removal.network.nodes.find(
            ({ id }) => id === segment?.startNodeId,
        );
        const [override] = getLongitudinalMarkingOverrides(removal.network);

        expect(override).toBeDefined();
        expect(
            (override?.startDistance ?? 0) + (startNode?.point.x ?? 0),
        ).toBeCloseTo(6, 6);
    });

    it('removes intervals of a deleted road and of a line the profile lost', () => {
        const network = edit(STRAIGHT_ROAD, {
            ...CENTER_EDIT,
            configuration: { pattern: 'double-solid' },
        });
        const oneWay: RoadNetwork = {
            ...network,
            segments: [{ ...network.segments[0], profile: 'one-way-two-lane' }],
        };

        // The two-way centre line does not exist on a one-way road, so it is
        // neither rendered nor attached to the one-way lane divider.
        expect(
            resolveSectionLongitudinalOverrides(
                oneWay,
                createRoadRenderLayout(oneWay),
                STANDARD,
            ),
        ).toEqual([]);
        expect(pruneRoadMarkingConfiguration(oneWay)).toBeUndefined();
        expect(
            pruneRoadMarkingConfiguration({
                ...network,
                nodes: network.nodes,
                segments: [],
            }),
        ).toBeUndefined();
        expect(
            pruneRoadMarkingConfiguration(network)?.longitudinalMarkings,
        ).toHaveLength(1);
    });

    it('preserves crosswalk, STOP, and YIELD configuration', () => {
        const configured: RoadNetwork = requireNetwork(
            setTrafficControlMarkingOverride(
                requireNetwork(
                    setSegmentCrosswalkMarking(
                        requireNetwork(
                            setCrosswalkMarkingOverride(
                                PERPENDICULAR_T_JUNCTION_NETWORK,
                                { nodeId: 'junction', segmentId: 'main-west' },
                                'disabled',
                            ),
                        ),
                        'main-east',
                        6,
                    ),
                ),
                {
                    mode: 'disabled',
                    nodeId: 'junction',
                    segmentId: 'side-north',
                },
            ),
        );
        const edited = edit(configured, {
            boundary: 'divider:0',
            configuration: { pattern: 'double-solid' },
            endDistance: 8,
            role: 'lane-divider',
            segmentId: 'main-west',
            startDistance: 2,
        });

        expect(getCrosswalkMarkingOverrides(edited)).toEqual(
            getCrosswalkMarkingOverrides(configured),
        );
        expect(edited.markingConfiguration?.segmentCrosswalks).toEqual(
            configured.markingConfiguration?.segmentCrosswalks,
        );
        expect(getTrafficControlMarkingOverrides(edited)).toEqual(
            getTrafficControlMarkingOverrides(configured),
        );
    });
});

describe('longitudinal marking rendering', () => {
    it('keeps automatic markings when no override exists', () => {
        expect(buildMarkings(STRAIGHT_ROAD)).toEqual(
            buildMarkings(STRAIGHT_ROAD, false),
        );
    });

    it('remaps asymmetric longitudinal overrides when a segment is split', () => {
        const asymmetricNetwork = createStraightAsymmetricNetwork(
            'asymmetric-1-forward-2-backward',
        );
        const segment = asymmetricNetwork.segments[0];
        const configured = edit(asymmetricNetwork, {
            boundary: 'center',
            configuration: { pattern: 'double-solid' },
            endDistance: 16,
            role: 'opposing-direction-divider',
            segmentId: segment.id,
            startDistance: 2,
        });
        const crossing = insertRoadSegment(
            configured,
            null,
            { x: 0, z: -5 },
            null,
            { x: 0, z: 5 },
            'two-lane',
        );

        if (!crossing.success) {
            throw new Error('Expected the crossing road to split the segment.');
        }

        const overrides = getLongitudinalMarkingOverrides(crossing.network);
        expect(overrides).toHaveLength(2);
        expect(
            overrides.map(
                ({ boundary, endDistance, pattern, startDistance }) => [
                    boundary,
                    Number(startDistance.toFixed(3)),
                    Number(endDistance.toFixed(3)),
                    pattern,
                ],
            ),
        ).toEqual([
            ['center', 2, 10, 'double-solid'],
            ['center', 0, 6, 'double-solid'],
        ]);
        expect(new Set(overrides.map(({ segmentId }) => segmentId)).size).toBe(
            2,
        );
    });

    it('paints a whole-segment double solid centre line in the regional colour', () => {
        const markings = findLine(
            buildMarkings(
                edit(STRAIGHT_ROAD, {
                    ...CENTER_EDIT,
                    configuration: { pattern: 'double-solid' },
                }),
            ),
            'section:road:lane-divider:0',
        );

        expect(markings.map(({ kind }) => kind)).toEqual(['double-solid-line']);
        expect(markings[0]?.color).toBe('yellow');
    });

    it('replaces only a section of the automatic dashed centre line', () => {
        const markings = findLine(
            buildMarkings(
                edit(STRAIGHT_ROAD, {
                    ...CENTER_EDIT,
                    configuration: { pattern: 'double-solid' },
                    endDistance: 8,
                    startDistance: 4,
                }),
            ),
            'section:road:lane-divider:0',
        );

        expect(markings.map(({ kind }) => kind)).toEqual([
            'dashed-line',
            'double-solid-line',
            'dashed-line',
        ]);
    });

    it.each([
        ['left', -1],
        ['right', 1],
    ] as const)(
        'puts the solid stripe of an asymmetric line on the %s side',
        (solidSide, sign) => {
            const markings = findLine(
                buildMarkings(
                    edit(STRAIGHT_ROAD, {
                        ...CENTER_EDIT,
                        configuration: { pattern: 'solid-dashed', solidSide },
                    }),
                ),
                'section:road:lane-divider:0',
            );
            const solid = markings.find(({ kind }) => kind === 'solid-line');
            const dashed = markings.find(({ kind }) => kind === 'dashed-line');

            // The road runs along +x, so its right side is +z.
            expect(
                solid?.kind === 'solid-line' ? solid.path.points[0]?.z : 0,
            ).toBeCloseTo((sign * STANDARD.doubleSolidLineGap) / 2, 6);
            expect(
                dashed?.kind === 'dashed-line' ? dashed.path.points[0]?.z : 0,
            ).toBeCloseTo((-sign * STANDARD.doubleSolidLineGap) / 2, 6);
        },
    );

    it('removes a disabled road edge without touching the other edge', () => {
        const markings = buildMarkings(
            edit(STRAIGHT_ROAD, {
                boundary: 'edge:left',
                configuration: { pattern: 'disabled' },
                endDistance: 12,
                role: 'road-edge',
                segmentId: 'road',
                startDistance: 0,
            }),
        );

        expect(findLine(markings, 'section:road:road-edge:0')).toEqual([]);
        expect(findLine(markings, 'section:road:road-edge:1')).toEqual(
            findLine(buildMarkings(STRAIGHT_ROAD), 'section:road:road-edge:1'),
        );
    });

    it('edits one lane divider without changing the parallel divider', () => {
        const network = edit(PERPENDICULAR_T_JUNCTION_NETWORK, {
            boundary: 'divider:0',
            configuration: { pattern: 'double-solid' },
            endDistance: 12,
            role: 'lane-divider',
            segmentId: 'main-west',
            startDistance: 0,
        });
        const edited = buildMarkings(network);
        const automatic = buildMarkings(PERPENDICULAR_T_JUNCTION_NETWORK);

        expect(
            findLine(edited, 'section:main-west:lane-divider:0').map(
                ({ kind, color }) => `${kind}:${color}`,
            ),
        ).toEqual(['double-solid-line:white']);
        expect(findLine(edited, 'section:main-west:lane-divider:1')).toEqual(
            findLine(automatic, 'section:main-west:lane-divider:1'),
        );
    });

    it('keeps a custom line inside the junction, crosswalk, and STOP limits', () => {
        const network = edit(PERPENDICULAR_T_JUNCTION_NETWORK, {
            boundary: 'divider:0',
            configuration: { pattern: 'solid' },
            endDistance: 12,
            role: 'lane-divider',
            segmentId: 'main-west',
            startDistance: 0,
        });
        const automaticEnd: number = Math.max(
            ...findLine(
                buildMarkings(PERPENDICULAR_T_JUNCTION_NETWORK),
                'section:main-west:lane-divider:0',
            ).map(getPathEnd),
        );
        const customEnd: number = Math.max(
            ...findLine(
                buildMarkings(network),
                'section:main-west:lane-divider:0',
            ).map(getPathEnd),
        );

        expect(customEnd).toBeCloseTo(automaticEnd, 6);
    });

    it('splits a custom line around a mid-block crosswalk', () => {
        const network = edit(
            requireNetwork(
                setSegmentCrosswalkMarking(STRAIGHT_ROAD, 'road', 6),
            ),
            { ...CENTER_EDIT, configuration: { pattern: 'double-solid' } },
        );
        const center = findLine(
            buildMarkings(network),
            'section:road:lane-divider:0',
        );

        expect(center.map(({ kind }) => kind)).toEqual([
            'double-solid-line',
            'double-solid-line',
        ]);
    });

    it('preserves crosswalk clipping for asymmetric longitudinal overrides', () => {
        const networkWithCrosswalk: RoadNetwork = {
            ...STRAIGHT_ROAD,
            segments: [
                {
                    ...STRAIGHT_ROAD.segments[0],
                    profile: 'asymmetric-1-forward-2-backward',
                },
            ],
        };
        const network = edit(
            requireNetwork(
                setSegmentCrosswalkMarking(networkWithCrosswalk, 'road', 6),
            ),
            {
                boundary: 'center',
                configuration: { pattern: 'double-solid' },
                endDistance: 12,
                role: 'opposing-direction-divider',
                segmentId: 'road',
                startDistance: 0,
            },
        );
        const center = findLine(
            buildMarkings(network),
            'section:road:opposing-divider',
        );

        expect(center.map(({ kind }) => kind)).toEqual([
            'double-solid-line',
            'double-solid-line',
        ]);
    });

    it('ignores a pattern the regional standard does not permit for the line', () => {
        const network = edit(STRAIGHT_ROAD, {
            ...CENTER_EDIT,
            configuration: { pattern: 'solid' },
        });

        expect(
            resolveSectionLongitudinalOverrides(
                network,
                createRoadRenderLayout(network),
                STANDARD,
            ),
        ).toEqual([]);
        expect(buildMarkings(network)).toEqual(buildMarkings(STRAIGHT_ROAD));
    });

    it('follows a curved road and a one-way lane divider', () => {
        const curved: RoadNetwork = {
            ...STRAIGHT_ROAD,
            segments: [
                {
                    ...STRAIGHT_ROAD.segments[0],
                    controlPoint: { x: 6, z: 6 },
                    profile: 'one-way-two-lane',
                },
            ],
        };
        const markings = findLine(
            buildMarkings(
                edit(curved, {
                    boundary: 'divider:0',
                    configuration: { pattern: 'double-solid' },
                    endDistance: 20,
                    role: 'lane-divider',
                    segmentId: 'road',
                    startDistance: 0,
                }),
            ),
            'section:road:lane-divider:0',
        );
        const marking = markings[0];

        expect(markings.map(({ kind }) => kind)).toEqual(['double-solid-line']);
        expect(
            marking?.kind === 'double-solid-line'
                ? marking.paths[0].points.length
                : 0,
        ).toBeGreaterThan(4);
    });

    it('changes neither road geometry nor lane connectivity', () => {
        const network = edit(PERPENDICULAR_T_JUNCTION_NETWORK, {
            boundary: 'center',
            configuration: { pattern: 'disabled' },
            endDistance: 12,
            role: 'opposing-direction-divider',
            segmentId: 'main-east',
            startDistance: 0,
        });

        expect(buildLaneGraph(network)).toEqual(
            buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK),
        );
        expect(createRoadRenderLayout(network)).toEqual(
            createRoadRenderLayout(PERPENDICULAR_T_JUNCTION_NETWORK),
        );
    });

    it('describes the line seen from each side for future lane changing', () => {
        expect(getLongitudinalMarkingSideLines('double-solid')).toEqual({
            left: 'double-solid',
            right: 'double-solid',
        });
        expect(getLongitudinalMarkingSideLines('disabled')).toEqual({
            left: 'none',
            right: 'none',
        });
    });
});

function edit(
    network: RoadNetwork,
    change: LongitudinalMarkingEdit,
): RoadNetwork {
    return requireNetwork(applyLongitudinalMarkingEdit(network, change));
}

function requireNetwork(network: RoadNetwork | null): RoadNetwork {
    if (network === null) {
        throw new Error('Expected a configured network.');
    }

    return network;
}

function buildMarkings(
    network: RoadNetwork,
    shouldApplyOverrides: boolean = true,
): readonly RoadMarking[] {
    const layout = createRoadRenderLayout(network);
    const laneGraph = buildLaneGraph(network);

    return buildRoadMarkings(layout, {
        crosswalks: buildMapCrosswalks(network, layout, laneGraph, STANDARD),
        laneGraph,
        longitudinalOverrides: shouldApplyOverrides
            ? resolveSectionLongitudinalOverrides(network, layout, STANDARD)
            : [],
        trafficControlOverrides: getTrafficControlMarkingOverrides(network),
        trafficSigns: getTrafficSigns(network),
    }).markings;
}

function findLine(
    markings: readonly RoadMarking[],
    idPrefix: string,
): readonly RoadMarking[] {
    return markings.filter(
        ({ id }) => id === idPrefix || id.startsWith(`${idPrefix}:`),
    );
}

function getPathEnd(marking: RoadMarking): number {
    if (marking.kind === 'dashed-line' || marking.kind === 'solid-line') {
        const end = marking.path.points.at(-1);

        return Math.hypot(end?.x ?? 0, end?.z ?? 0) * -1;
    }

    return Number.NEGATIVE_INFINITY;
}
