import { beforeEach, describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { serializeRoadNetworkFile, parseMapFile } from '#/persistence/mapFile';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import {
    addCurvedRoadSegment,
    createRoadNetwork,
    findNearestRoadSegment,
    insertRoadSegment,
    resolveRoadSegmentPoints,
    type RoadNetwork,
} from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { isTransitionTooShort } from '#/roads/widening/roadTransition';
import { findRoadProfileSupportIssues } from '#/roads/roadProfileSupport';
import { createStartingFleet } from '#/roadService/serviceVehicles';
import { upgradeRoadSection } from '#/state/roadUpgrade';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { generateAndEnableTrafficSignals } from '#/state/trafficSignalEditing';
import { connectRoad } from '#/roads/asymmetricNetwork.fixture';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { validateTrafficSignalController } from '#/traffic/signals/trafficSignalProgram';

const getEditor = () => useRoadEditorStore.getState();

function createStreet(profile: RoadProfile = 'two-lane'): RoadNetwork {
    return connectRoad(
        createRoadNetwork(),
        { x: 0, z: 0 },
        { x: 40, z: 0 },
        profile,
    );
}

/** Crosses the street in its middle. */
function createCrossing(): RoadNetwork {
    const result = insertRoadSegment(
        createStreet(),
        null,
        { x: 20, z: -20 },
        null,
        { x: 20, z: 20 },
        'two-lane',
    );
    if (!result.success) throw new Error(result.error);

    return result.network;
}

/** Lists each road as its profile and both ends on the x axis. */
function describeRoads(network: RoadNetwork): readonly string[] {
    return network.segments
        .map((segment) => {
            const [start, end] = resolveRoadSegmentPoints(network, segment)!;

            return { end, profile: segment.profile, start };
        })
        .sort((first, second) => first.start.x - second.start.x)
        .map(({ end, profile, start }) => `${profile} ${start.x}-${end.x}`);
}

function upgrade(profile: RoadProfile, point: RoadPoint): void {
    getEditor().selectRoadTool(profile, 'straight');
    getEditor().selectRoadUpgradeMode();
    getEditor().upgradeRoadAtPoint(point);
}

describe('upgrading a road section', () => {
    beforeEach(() => {
        getEditor().cancelRoad();
        getEditor().replaceNetwork(createStreet());
    });

    it('changes one section and keeps the rest of the road', () => {
        const before = getEditor().network;
        upgrade('asymmetric-3-forward-2-backward', { x: 20, z: 0.2 });
        const after = getEditor().network;

        expect(describeRoads(after)).toEqual([
            'two-lane 0-16',
            'asymmetric-3-forward-2-backward 16-24',
            'two-lane 24-40',
        ]);
        expect(findRoadProfileSupportIssues(after)).toEqual([]);
        getEditor().undo();
        expect(getEditor().network).toBe(before);
        getEditor().redo();
        expect(getEditor().network).toEqual(after);
    });

    it('joins neighbouring sections of one profile', () => {
        upgrade('four-lane', { x: 20, z: 0 });
        upgrade('four-lane', { x: 28, z: 0 });
        expect(describeRoads(getEditor().network)).toEqual([
            'two-lane 0-16',
            'four-lane 16-32',
            'two-lane 32-40',
        ]);
        upgrade('two-lane', { x: 18, z: 0 });
        upgrade('two-lane', { x: 28, z: 0 });
        expect(describeRoads(getEditor().network)).toEqual(['two-lane 0-40']);
    });

    it('leaves no rest that is too short for a change of the width', () => {
        upgrade('four-lane', { x: 8, z: 0 });
        expect(describeRoads(getEditor().network)).toEqual([
            'four-lane 0-12',
            'two-lane 12-40',
        ]);
    });

    it('follows a curved road', () => {
        const curve = addCurvedRoadSegment(
            createRoadNetwork(),
            null,
            { x: 0, z: 0 },
            { x: 20, z: 20 },
            null,
            { x: 40, z: 0 },
            'two-lane',
        );
        if (!curve.success) throw new Error(curve.error);
        getEditor().replaceNetwork(curve.network);
        upgrade('asymmetric-2-forward-3-backward', { x: 20, z: 10 });
        const { network } = getEditor();

        expect(network.segments).toHaveLength(3);
        expect(network.segments.every(({ controlPoint }) => controlPoint)).toBe(
            true,
        );
        expect(
            findNearestRoadSegment(network, { x: 20, z: 10 })?.distance,
        ).toBeLessThan(0.01);
    });

    it('rejects a section without room for a smooth change of its width', () => {
        // Two more lanes need a longer way than the short road has.
        const network: RoadNetwork = connectRoad(
            connectRoad(
                createRoadNetwork(),
                { x: 0, z: 0 },
                { x: 4, z: 0 },
                'two-lane',
            ),
            { x: 4, z: 0 },
            { x: 8, z: 0 },
            'asymmetric-2-forward-1-backward',
        );
        const result = upgradeRoadSection(
            network,
            { x: 6, z: 0 },
            'asymmetric-2-forward-3-backward',
        );

        expect(result.network).toBeNull();
        expect(result.rejection).toMatch(/smooth change of the road width/);
    });

    it('keeps the traffic directions of a road', () => {
        const { network } = getEditor();
        upgrade('one-way-two-lane', { x: 20, z: 0 });

        expect(getEditor().network).toBe(network);
        expect(getEditor().roadEditNotice).toMatch(
            /select the two-way road button/i,
        );
    });

    it.each(['four-lane', 'asymmetric-3-forward-2-backward'] as const)(
        'plans the signals again for the lanes of %s',
        (profile) => {
            getEditor().replaceNetwork(createCrossing());
            const nodeId = getEditor().network.nodes.find(
                ({ point }) => point.x === 20 && point.z === 0,
            )!.id;
            expect(generateAndEnableTrafficSignals(nodeId).success).toBe(true);
            upgrade(profile, { x: 16, z: 0 });
            const { network } = getEditor();
            const [controller] = network.trafficSignalControllers ?? [];

            expect(network.segments.map((road) => road.profile)).toContain(
                profile,
            );
            expect(controller.enabled).toBe(true);
            expect(
                validateTrafficSignalController(
                    buildLaneGraph(network),
                    controller,
                ),
            ).toBeNull();
        },
    );
});

describe('upgrading a street beside buildings', () => {
    beforeEach(() => {
        getEditor().cancelRoad();
        getEditor().replaceNetwork(
            NEW_TOWN.initialNetwork,
            [],
            NEW_TOWN.initialScenery,
        );
    });

    it('widens Main Street before the shops and saves the map', () => {
        upgrade('asymmetric-3-forward-2-backward', { x: -25, z: 0 });
        const { network, roadEditNotice, scenery } = getEditor();

        expect(roadEditNotice).toBeNull();
        expect(network).not.toBe(NEW_TOWN.initialNetwork);
        expect(scenery).toBe(NEW_TOWN.initialScenery);
        const map = parseMapFile(
            serializeRoadNetworkFile(network, [], scenery),
        );
        if (map.kind !== 'road-network') throw new Error('Expected roads.');
        expect(map.network.segments).toEqual(network.segments);
    });

    it('widens and narrows a street smoothly without moving a building', () => {
        const original = getEditor().network;
        upgrade('four-lane', { x: -25, z: 0 });
        const { network, roadEditNotice, scenery } = getEditor();
        expect(roadEditNotice).toBeNull();
        const joins = createRoadRenderLayout(network).junctions.filter(
            ({ transition }) => transition !== null,
        );

        expect(joins).toHaveLength(2);
        expect(joins.some(isTransitionTooShort)).toBe(false);
        expect(scenery).toBe(NEW_TOWN.initialScenery);
        // A saved map has the same transitions.
        const map = parseMapFile(
            serializeRoadNetworkFile(network, [], scenery),
        );
        if (map.kind !== 'road-network') throw new Error('Expected roads.');
        expect(createRoadRenderLayout(map.network)).toEqual(
            createRoadRenderLayout(network),
        );

        getEditor().undo();
        expect(getEditor().network).toBe(original);
        getEditor().redo();
        expect(getEditor().network).toEqual(network);

        upgrade('two-lane', { x: -25, z: 0 });
        expect(describeRoads(getEditor().network)).toEqual(
            describeRoads(original),
        );
        expect(
            createRoadRenderLayout(getEditor().network).junctions.filter(
                ({ transition }) => transition !== null,
            ),
        ).toEqual([]);
    });

    it('protects a depot beside the road', () => {
        getEditor().replaceNetwork(createStreet(), [
            {
                id: 'depot-1',
                position: { x: 20, z: 3.2 },
                rotationRadians: 0,
                vehicles: createStartingFleet('depot-1'),
            },
        ]);
        const { network } = getEditor();
        upgrade('four-lane', { x: 20, z: 0 });
        expect(getEditor().network).toBe(network);
        expect(getEditor().roadEditNotice).toMatch(/parking/i);
    });
});
