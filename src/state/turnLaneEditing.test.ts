import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { findNearestRoadSegment, type RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { ISLAND_CROSSHATCH_SPACING } from '#/roads/markings/islandMarkingGeometry';
import { buildRoadMarkings } from '#/roads/markings/roadMarkings';
import { parseRoadNetworkJson } from '#/persistence/roadNetworkFile';
import { getJoinEdgeOffsets } from '#/roads/widening/roadTransition';
import {
    selectTurnLanePreview,
    useRoadEditorStore,
} from '#/state/roadEditorStore';
import { upgradeRoadSection } from '#/state/roadUpgrade';
import { editTurnLanes, removeUnusedTurnLanes } from '#/state/turnLaneEditing';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

type Arm = 'east' | 'north' | 'south' | 'west';

const ARMS = {
    east: { x: 40, z: 0 },
    north: { x: 0, z: -40 },
    south: { x: 0, z: 40 },
    west: { x: -40, z: 0 },
} as const;

/** Creates a junction at the origin. The profile belongs to its main road. */
function createJunction(
    arms: readonly Arm[] = ['west', 'east', 'north', 'south'],
    profile: 'four-lane' | 'two-lane' = 'two-lane',
): RoadNetwork {
    return {
        nodes: [
            { id: 'center', point: { x: 0, z: 0 } },
            ...arms.map((id) => ({ id, point: ARMS[id] })),
        ],
        segments: arms.map((id) => ({
            endNodeId: id === 'west' ? 'center' : id,
            id,
            profile: id === 'west' || id === 'east' ? profile : 'two-lane',
            startNodeId: id === 'west' ? id : 'center',
        })),
    };
}

const NEAR_JUNCTION = { x: -5, z: 0 } as const;

function edit(
    network: RoadNetwork,
    side: 'left' | 'remove' | 'right',
    point = NEAR_JUNCTION as { readonly x: number; readonly z: number },
): RoadNetwork {
    const result = editTurnLanes(network, point, side);
    if (result.network === null) throw new Error(String(result.rejection));

    return result.network;
}

/** Lists the movements of each lane that approaches the junction. */
function getMovements(graph: LaneGraph, segmentId: string): string[] {
    return graph.lanes
        .filter(
            (lane) =>
                lane.segmentId === segmentId && lane.endNodeId === 'center',
        )
        .sort((first, second) => first.index - second.index)
        .map((lane) =>
            graph.connections
                .filter(({ sourceLaneId }) => sourceLaneId === lane.id)
                .map(({ movement }) => movement)
                .sort()
                .join('+'),
        );
}

function findTurnSegment(network: RoadNetwork) {
    const segment = network.segments.find(({ profile }) =>
        profile.endsWith('-turn-forward'),
    );
    if (segment === undefined) throw new Error('There is no turn lane.');

    return segment;
}

/** Measures how far through traffic on the main road moves sideways. */
function getThroughShifts(network: RoadNetwork): readonly number[] {
    const graph = buildLaneGraph(network);
    const lanes = new Map(graph.lanes.map((lane) => [lane.id, lane]));

    return graph.connections.flatMap(
        ({ movement, nodeId, sourceLaneId, targetLaneId }) => {
            const end = lanes.get(sourceLaneId)?.centerline.at(-1);
            const start = lanes.get(targetLaneId)?.centerline.at(0);

            return nodeId === 'center' &&
                movement === 'straight' &&
                end !== undefined &&
                start !== undefined &&
                Math.abs(end.x - start.x) > Math.abs(end.z - start.z)
                ? [Math.abs(end.z - start.z)]
                : [];
        },
    );
}

function countThroughLaneGuides(network: RoadNetwork): number {
    return buildRoadMarkings(createRoadRenderLayout(network), {
        laneGraph: buildLaneGraph(network),
    }).markings.filter(({ id }) => id.includes(':through-lane:')).length;
}

describe('turn lanes', () => {
    it.each([
        ['two-lane', 'right', ['right', 'left+straight']],
        ['two-lane', 'left', ['right+straight', 'left']],
        ['four-lane', 'right', ['right', 'straight', 'left+straight']],
        ['four-lane', 'left', ['right+straight', 'straight', 'left']],
    ] as const)(
        'gives a %s road a %s-turn lane with its own movement',
        (profile, side, movements) => {
            const network = edit(createJunction(undefined, profile), side);
            const segment = findTurnSegment(network);
            const graph = buildLaneGraph(network);

            expect(segment.profile).toBe(`${profile}-${side}-turn-forward`);
            expect(getMovements(graph, segment.id)).toEqual(movements);
            expect(graph.trajectoryIssues).toEqual([]);
        },
    );

    it('combines both turn lanes and removes them again', () => {
        const original = createJunction();
        const both = edit(edit(original, 'right'), 'left');
        const segment = findTurnSegment(both);

        expect(segment.profile).toBe('two-lane-both-turn-forward');
        expect(getMovements(buildLaneGraph(both), segment.id)).toEqual([
            'right',
            'straight',
            'left',
        ]);

        const removed = edit(both, 'remove');
        expect(removed.segments).toHaveLength(original.segments.length);
        expect(
            removed.segments.every(({ profile }) => profile === 'two-lane'),
        ).toBe(true);
    });

    it('leads every lane past or into the turn lanes', () => {
        const network = edit(edit(createJunction(), 'right'), 'left');
        const graph = buildLaneGraph(network);
        const segment = findTurnSegment(network);
        const targets = graph.connections
            .filter(({ nodeId }) => nodeId === segment.startNodeId)
            .map(({ targetLaneId }) => targetLaneId)
            .filter((id) => id.startsWith(`${segment.id}:forward`));

        expect(targets.sort()).toEqual([
            `${segment.id}:forward:0`,
            `${segment.id}:forward:1`,
            `${segment.id}:forward:2`,
        ]);
    });

    it('keeps the queue longer than five cars', () => {
        const network = edit(createJunction(), 'left');
        const segment = findTurnSegment(network);
        const lane = buildLaneGraph(network).lanes.find(
            ({ id }) => id === `${segment.id}:forward:1`,
        );

        expect(calculateRoadPathLength(lane!.centerline)).toBeGreaterThan(5);
    });

    it('widens both sides for a left-turn lane and one for a right one', () => {
        const getEdges = (side: 'left' | 'right') => {
            const join = createRoadRenderLayout(
                edit(createJunction(), side),
            ).junctions.find(({ transition }) => transition !== null)!;
            const edges = getJoinEdgeOffsets(
                join.pathPoints!,
                join.pathProfiles!,
                join.transition,
            );

            return [
                edges.left[0],
                edges.left.at(-1),
                edges.right[0],
                edges.right.at(-1),
            ];
        };

        expect(getEdges('left')).toEqual([-0.625, -0.9375, 0.625, 0.9375]);
        expect(getEdges('right')).toEqual([-0.625, -0.625, 0.625, 1.25]);
    });

    it('marks the lane line, the island and the turn lane', () => {
        const network = edit(createJunction(), 'left');
        const laneGraph = buildLaneGraph(network);
        const { markings } = buildRoadMarkings(
            createRoadRenderLayout(network),
            {
                laneGraph,
            },
        );
        const segment = findTurnSegment(network);
        const symbols = markings.flatMap((marking) =>
            marking.kind === 'pavement-symbol' ? [marking] : [],
        );

        expect(
            symbols.some(
                ({ color, symbol }) =>
                    color === 'yellow' && symbol.type === 'island-crosshatch',
            ),
        ).toBe(true);
        // The opposite approach has a left-turn lane as well.
        expect(
            symbols.filter(
                ({ id, symbol }) =>
                    id.includes(segment.id) &&
                    symbol.type === 'word-message' &&
                    symbol.words[0] === 'ONLY',
            ),
        ).toHaveLength(1);
        expect(
            symbols.filter(
                ({ id, symbol }) =>
                    id.includes(segment.id) &&
                    symbol.type === 'lane-use-arrow' &&
                    symbol.arrow === 'left',
            ),
        ).toHaveLength(2);
        expect(
            markings.filter(
                ({ id, kind }) =>
                    id.startsWith(`section:${segment.id}:lane-divider`) &&
                    kind === 'dashed-line',
            ),
        ).toEqual([]);
    });

    it('keeps the signs beside the wider road', () => {
        const network = editTurnLanes(
            {
                ...createJunction(),
                trafficSigns: [
                    {
                        headingRadians: 0,
                        id: 'traffic-sign:center:west',
                        nodeId: 'center',
                        position: { x: -2, z: 0.805 },
                        segmentId: 'west',
                        type: 'stop',
                    },
                ],
            },
            NEAR_JUNCTION,
            'right',
        ).network!;

        expect(network.trafficSigns).toHaveLength(1);
        expect(network.trafficSigns![0].position.z).toBeGreaterThan(1.25);
    });

    it('opens left-turn lanes on both sides of a junction', () => {
        const network = edit(createJunction(), 'left');
        const shifts = getThroughShifts(network);

        expect(
            network.segments
                .map(({ profile }) => profile)
                .filter((profile) => profile !== 'two-lane')
                .sort(),
        ).toEqual([
            'two-lane-left-turn-backward',
            'two-lane-left-turn-forward',
        ]);
        expect(shifts).toHaveLength(2);
        for (const shift of shifts) expect(shift).toBeCloseTo(0);
    });

    it('faces a left-turn lane with an island where nobody can turn left', () => {
        const network = edit(createJunction(['west', 'east', 'north']), 'left');
        const profiles = network.segments.map(({ profile }) => profile);

        expect(profiles).toContain('two-lane-left-turn-forward');
        expect(profiles).toContain('two-lane-median-turn-backward');
        for (const shift of getThroughShifts(network)) {
            expect(shift).toBeCloseTo(0);
        }
        expect(countThroughLaneGuides(network)).toBe(0);
        expect(buildLaneGraph(network).trajectoryIssues).toEqual([]);

        const markings = buildRoadMarkings(
            createRoadRenderLayout(network),
        ).markings.map(({ id }) => id);
        expect(
            markings.filter((id) => id.endsWith(':median:island-hatching')),
        ).toHaveLength(1);
        // The hatching of the road goes on in front of it without a step.
        const stations = buildRoadMarkings(createRoadRenderLayout(network))
            .markings.filter(
                ({ id }) =>
                    id.endsWith(':island-hatching') && !id.includes('node-1'),
            )
            .map((marking) =>
                marking.kind === 'pavement-symbol'
                    ? marking.polygons.map((polygon) => {
                          const center = polygon.reduce(
                              (sum, { x, z }) => ({
                                  x: sum.x + x / polygon.length,
                                  z: sum.z + z / polygon.length,
                              }),
                              { x: 0, z: 0 },
                          );

                          // All lines have an angle of 45 degrees.
                          return center.x - center.z;
                      })
                    : [],
            );
        expect(stations).toHaveLength(2);
        const steps =
            (stations[0][0] - stations[1][0]) / ISLAND_CROSSHATCH_SPACING;
        expect(steps).toBeCloseTo(Math.round(steps));

        const withRight = edit(network, 'right', { x: 5, z: 0 });
        expect(withRight.segments.map(({ profile }) => profile)).toContain(
            'two-lane-median-right-turn-backward',
        );
        expect(
            edit(network, 'remove').segments.every(
                ({ profile }) => profile === 'two-lane',
            ),
        ).toBe(true);
    });

    it('leads through traffic with lines where no island fits', () => {
        const junction = createJunction(['west', 'east', 'north']);
        const network = edit(
            {
                ...junction,
                nodes: junction.nodes.map((node) =>
                    node.id === 'east'
                        ? { ...node, point: { x: 4, z: 0 } }
                        : node,
                ),
            },
            'left',
        );

        expect(
            network.segments.some(({ profile }) => profile.includes('median')),
        ).toBe(false);
        expect(countThroughLaneGuides(network)).toBe(2);
    });

    it('describes every road that an edit changes', () => {
        const wide = upgradeRoadSection(
            createJunction(),
            { x: -4, z: 0 },
            'four-lane',
        ).network;
        if (wide === null) throw new Error('The road stays narrow.');

        expect(
            editTurnLanes(wide, NEAR_JUNCTION, 'left').sections.map(
                ({ profile }) => profile,
            ),
        ).toEqual([
            'four-lane',
            'four-lane-left-turn-forward',
            'two-lane-left-turn-backward',
        ]);
        expect(editTurnLanes(wide, { x: -38, z: 0 }, 'left').sections).toEqual(
            [],
        );
    });

    it('previews a click once for each approach', () => {
        const network = createJunction(['west', 'east', 'north']);
        const hover = (x: number): void => {
            const store = useRoadEditorStore.getState();
            store.setHoveredRoadSegment(
                findNearestRoadSegment(network, { x, z: 0 }),
            );
            store.updateTurnLanePreview();
        };
        const getPreview = () =>
            selectTurnLanePreview(useRoadEditorStore.getState());
        useRoadEditorStore.setState({ depots: [], network, scenery: [] });
        useRoadEditorStore.getState().selectRoadUpgradeMode('left');

        hover(-5);
        const preview = getPreview();
        expect(preview?.result.sections).toHaveLength(2);
        hover(-6);
        expect(getPreview()).toBe(preview);
        hover(5);
        expect(getPreview()?.result.rejection).toContain('No road leads');
        useRoadEditorStore.getState().selectRoadUpgradeMode('right');
        expect(getPreview()).toBeNull();
    });

    it('makes a short wide road longer for a turn lane', () => {
        const network = edit(
            upgradeRoadSection(createJunction(), { x: -4, z: 0 }, 'four-lane')
                .network!,
            'right',
        );

        expect(findTurnSegment(network).profile).toBe(
            'four-lane-right-turn-forward',
        );
        expect(
            network.segments.filter(({ profile }) => profile === 'four-lane'),
        ).toHaveLength(1);
    });

    it('fits both turn lanes on the wide main street of New Town', () => {
        const wide = [-4, -12, -20].reduce(
            (network, x) =>
                upgradeRoadSection(
                    network,
                    { x, z: 0 },
                    'four-lane',
                    NEW_TOWN.initialScenery,
                ).network!,
            NEW_TOWN.initialNetwork,
        );
        const withLeft = editTurnLanes(
            wide,
            NEAR_JUNCTION,
            'left',
            NEW_TOWN.initialScenery,
        ).network!;

        expect(
            editTurnLanes(
                withLeft,
                NEAR_JUNCTION,
                'right',
                NEW_TOWN.initialScenery,
            ).rejection,
        ).toBeNull();
    });

    it('explains why a road cannot have a turn lane', () => {
        const withoutNorth = createJunction(['west', 'east', 'south']);

        expect(
            editTurnLanes(withoutNorth, NEAR_JUNCTION, 'left').rejection,
        ).toContain('No road leads');
        expect(
            editTurnLanes(createJunction(), { x: -38, z: 0 }, 'left').rejection,
        ).toContain('intersection');
        expect(
            editTurnLanes(
                {
                    ...createJunction(),
                    nodes: createJunction().nodes.map((node) =>
                        node.id === 'west'
                            ? { ...node, point: { x: -9, z: 0 } }
                            : node,
                    ),
                },
                { x: -4, z: 0 },
                'left',
            ).rejection,
        ).toContain('not enough room');
    });

    it('keeps the road beside a turn lane as wide as it was', () => {
        const network = edit(createJunction(), 'right');

        expect(
            upgradeRoadSection(network, { x: -12, z: 0 }, 'four-lane')
                .rejection,
        ).toContain('Remove the turn lanes');
    });

    it('removes a turn lane when its road is gone', () => {
        const network = edit(createJunction(), 'left');
        const withoutNorth: RoadNetwork = {
            ...network,
            nodes: network.nodes.filter(({ id }) => id !== 'north'),
            segments: network.segments.filter(({ id }) => id !== 'north'),
        };

        const profiles = removeUnusedTurnLanes(withoutNorth).segments.map(
            ({ profile }) => profile,
        );

        // The southern road still gives the opposite approach a left turn.
        expect(profiles).not.toContain('two-lane-left-turn-forward');
        expect(profiles).toContain('two-lane-median-turn-forward');
        expect(profiles).toContain('two-lane-left-turn-backward');
    });

    it('keeps turn lanes in a saved map', () => {
        const network = edit(createJunction(), 'left');

        expect(parseRoadNetworkJson(JSON.stringify(network)).segments).toEqual(
            network.segments,
        );
    });
});
