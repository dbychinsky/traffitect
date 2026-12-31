import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_MAP_SETTINGS } from '#/config/regions/regionConfig';
import {
    ASYMMETRIC_ROAD_PROFILES,
    connectRoad,
    createStraightAsymmetricNetwork,
} from '#/roads/asymmetricNetwork.fixture';
import type { AsymmetricRoadProfile, RoadPoint } from '#/roads/model';
import { createRoadNetwork, type RoadNetwork } from '#/roads/network';
import { findRoadProfileSupportIssues } from '#/roads/roadProfileSupport';
import { buildPedestrianCrossingSignAssemblies } from '#/roads/pedestrianCrossingSigns';
import { DEFAULT_FIXED_STEP_SECONDS } from '#/traffic/vehicles/fixedStep';
import { createConnectionCoverageRoutes } from '#/traffic/routing/coverageRoutes';
import { RoutePlanTrafficSession } from '#/traffic/vehicles/routePlanTrafficSession';
import {
    auditVehicleCollisionStep,
    createVehicleCollisionAudit,
} from '#/traffic/vehicles/vehicleCollisionAudit';
import { validateTrafficSignalController } from '#/traffic/signals/trafficSignalProgram';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { describeRoadPreviewRejection } from '#/state/roadEditMessages';
import {
    applyLongitudinalMarkingEdit,
    getLongitudinalMarkingOverrides,
} from '#/roads/markings/roadMarkingConfiguration';
import { parseRoadNetworkJson } from '#/persistence/roadNetworkFile';
import { exportRoadNetworkJson } from '#/state/devNetworkExport';
import {
    generateAndEnableTrafficSignals,
    setTrafficSignalControllerEnabled,
} from '#/state/trafficSignalEditing';
import {
    useRoadEditorStore,
    type RoadEditorState,
    type RoadShape,
} from '#/state/roadEditorStore';

const LONG_TEST_TIMEOUT_MILLISECONDS: number = 60_000;

function getEditor(): RoadEditorState {
    return useRoadEditorStore.getState();
}

function resetEditor(network: RoadNetwork = createRoadNetwork()): void {
    useRoadEditorStore.setState({
        crosswalkEditMode: null,
        draft: null,
        hoveredRoadConnection: null,
        hoveredRoadSegment: null,
        isAngleSnapEnabled: false,
        isLongitudinalMarkingToolActive: false,
        isRoadMagnetEnabled: false,
        isRoadRemovalToolActive: false,
        isRoadToolActive: false,
        mapSettings: DEFAULT_MAP_SETTINGS,
        network,
        redoStack: [],
        roadEditNotice: null,
        selectedRoadProfile: 'two-lane',
        selectedRoadShape: 'straight',
        undoStack: [],
    });
}

function build(
    profile: AsymmetricRoadProfile | 'two-lane' | 'four-lane',
    shape: RoadShape,
    points: readonly RoadPoint[],
): void {
    getEditor().selectRoadTool(profile, shape);

    for (const point of points) {
        getEditor().updateRoadPreview(point);
        getEditor().placeRoadPoint(point);
    }
}

describe('reversing the selected asymmetric profile', () => {
    beforeEach(() => resetEditor());

    it.each([
        ['asymmetric-1-forward-2-backward', 'asymmetric-2-forward-1-backward'],
        ['asymmetric-2-forward-1-backward', 'asymmetric-1-forward-2-backward'],
        ['asymmetric-2-forward-3-backward', 'asymmetric-3-forward-2-backward'],
        ['asymmetric-3-forward-2-backward', 'asymmetric-2-forward-3-backward'],
    ] as const)('switches %s to %s', (profile, reversed) => {
        getEditor().selectRoadTool(profile, 'straight');
        getEditor().reverseSelectedRoadAsymmetry();

        expect(getEditor().selectedRoadProfile).toBe(reversed);

        getEditor().reverseSelectedRoadAsymmetry();

        expect(getEditor().selectedRoadProfile).toBe(profile);
    });

    it('does nothing for balanced and one-way profiles', () => {
        for (const profile of [
            'two-lane',
            'four-lane',
            'one-way-one-lane',
            'one-way-two-lane',
            'one-way-four-lane',
        ] as const) {
            getEditor().selectRoadTool(profile, 'straight');
            const before = getEditor();

            getEditor().reverseSelectedRoadAsymmetry();

            expect(getEditor().selectedRoadProfile).toBe(profile);
            expect(getEditor()).toBe(before);
        }
    });

    it('leaves the one-way toggle without effect on an asymmetric profile', () => {
        getEditor().selectRoadTool('asymmetric-2-forward-3-backward', 'curved');
        const before = getEditor();

        getEditor().toggleOneWayRoad();

        expect(getEditor().selectedRoadProfile).toBe(
            'asymmetric-2-forward-3-backward',
        );
        expect(getEditor()).toBe(before);
    });

    it('keeps the orientation when switching between straight and curved construction', () => {
        getEditor().selectRoadTool(
            'asymmetric-1-forward-2-backward',
            'straight',
        );
        getEditor().reverseSelectedRoadAsymmetry();
        getEditor().selectRoadShape('curved');
        getEditor().selectRoadShape('straight');

        expect(getEditor().selectedRoadProfile).toBe(
            'asymmetric-2-forward-1-backward',
        );
    });

    it('does not change committed roads', () => {
        const committed = createStraightAsymmetricNetwork(
            'asymmetric-2-forward-3-backward',
        );

        resetEditor(committed);
        getEditor().selectRoadTool(
            'asymmetric-2-forward-3-backward',
            'straight',
        );
        getEditor().reverseSelectedRoadAsymmetry();

        expect(getEditor().network).toBe(committed);
        expect(getEditor().undoStack).toEqual([]);
        expect(getEditor().network.segments[0].profile).toBe(
            'asymmetric-2-forward-3-backward',
        );
    });

    it('updates the draft profile and builds the reversed profile', () => {
        getEditor().selectRoadTool(
            'asymmetric-1-forward-2-backward',
            'straight',
        );
        getEditor().placeRoadPoint({ x: 0, z: 0 });
        getEditor().updateRoadPreview({ x: 12, z: 0 });
        getEditor().reverseSelectedRoadAsymmetry();

        expect(getEditor().draft?.profile).toBe(
            'asymmetric-2-forward-1-backward',
        );
        expect(getEditor().draft?.previewValidation).toEqual({ isValid: true });

        getEditor().placeRoadPoint({ x: 12, z: 0 });

        expect(getEditor().network.segments).toHaveLength(1);
        expect(getEditor().network.segments[0]).toMatchObject({
            profile: 'asymmetric-2-forward-1-backward',
            startNodeId: getEditor().network.nodes[0].id,
        });
    });

    it('keeps a draft that joins unequal profiles valid after the reversal', () => {
        const base = createStraightAsymmetricNetwork(
            'asymmetric-2-forward-3-backward',
        );

        resetEditor(base);
        getEditor().selectRoadTool(
            'asymmetric-2-forward-3-backward',
            'straight',
        );
        getEditor().updateRoadPreview({ x: 10, z: 0 });
        getEditor().placeRoadPoint({ x: 10, z: 0 });
        getEditor().updateRoadPreview({ x: 20, z: 0 });

        expect(getEditor().draft?.previewValidation).toEqual({ isValid: true });

        getEditor().reverseSelectedRoadAsymmetry();

        expect(getEditor().draft?.previewValidation).toEqual({ isValid: true });
        expect(getEditor().network).toBe(base);
    });
});

describe('constructing asymmetric roads through the editor', () => {
    beforeEach(() => resetEditor());

    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'builds %s with the previewed profile and the construction direction',
        (profile) => {
            getEditor().selectRoadTool(profile, 'straight');
            getEditor().placeRoadPoint({ x: 0, z: 0 });
            getEditor().updateRoadPreview({ x: 15, z: 0 });

            expect(getEditor().draft?.profile).toBe(profile);

            getEditor().placeRoadPoint({ x: 15, z: 0 });

            const segment = getEditor().network.segments[0];
            const start = getEditor().network.nodes.find(
                (node) => node.id === segment.startNodeId,
            );

            expect(segment.profile).toBe(profile);
            expect(start?.point).toEqual({ x: 0, z: 0 });
        },
    );

    it('builds the same profile when the construction runs in the opposite direction', () => {
        build('asymmetric-1-forward-2-backward', 'straight', [
            { x: 15, z: 0 },
            { x: 0, z: 0 },
        ]);

        const segment = getEditor().network.segments[0];
        const start = getEditor().network.nodes.find(
            (node) => node.id === segment.startNodeId,
        );

        expect(segment.profile).toBe('asymmetric-1-forward-2-backward');
        expect(start?.point).toEqual({ x: 15, z: 0 });
    });

    it('continues an asymmetric road with the same oriented profile', () => {
        build('asymmetric-2-forward-3-backward', 'straight', [
            { x: 0, z: 0 },
            { x: 10, z: 0 },
            { x: 10, z: 0 },
            { x: 20, z: 0 },
        ]);

        expect(getEditor().network.segments).toHaveLength(2);
        expect(findRoadProfileSupportIssues(getEditor().network)).toEqual([]);
    });

    it('continues a road with the reversed orientation of the same family', () => {
        build('asymmetric-2-forward-3-backward', 'straight', [
            { x: 0, z: 0 },
            { x: 10, z: 0 },
        ]);

        getEditor().selectRoadTool(
            'asymmetric-3-forward-2-backward',
            'straight',
        );
        getEditor().updateRoadPreview({ x: 10, z: 0 });
        getEditor().placeRoadPoint({ x: 10, z: 0 });
        getEditor().updateRoadPreview({ x: 20, z: 0 });
        getEditor().placeRoadPoint({ x: 20, z: 0 });

        expect(
            getEditor().network.segments.map(({ profile }) => profile),
        ).toEqual([
            'asymmetric-2-forward-3-backward',
            'asymmetric-3-forward-2-backward',
        ]);
        expect(buildLaneGraph(getEditor().network).trajectoryIssues).toEqual(
            [],
        );
    });

    it('builds a curved asymmetric road', () => {
        build('asymmetric-3-forward-2-backward', 'curved', [
            { x: 0, z: 0 },
            { x: 8, z: 6 },
            { x: 16, z: 0 },
        ]);

        const segment = getEditor().network.segments[0];

        expect(segment.profile).toBe('asymmetric-3-forward-2-backward');
        expect(segment.controlPoint).toEqual({ x: 8, z: 6 });
        expect(findRoadProfileSupportIssues(getEditor().network)).toEqual([]);
    });

    it('rejects a curve whose strip cannot be built and keeps the network unchanged', () => {
        getEditor().selectRoadTool('asymmetric-2-forward-3-backward', 'curved');
        getEditor().placeRoadPoint({ x: 0, z: 0 });
        getEditor().placeRoadPoint({ x: 20, z: 0.2 });
        getEditor().updateRoadPreview({ x: 0.4, z: 0.1 });

        expect(getEditor().draft?.previewValidation).toMatchObject({
            isValid: false,
        });

        getEditor().placeRoadPoint({ x: 0.4, z: 0.1 });

        expect(getEditor().network.segments).toEqual([]);
    });

    it('splits a balanced road that crosses an asymmetric road and keeps both orientations', () => {
        build('asymmetric-1-forward-2-backward', 'straight', [
            { x: -15, z: 0 },
            { x: 15, z: 0 },
        ]);
        build('two-lane', 'straight', [
            { x: 0, z: -12 },
            { x: 0, z: 12 },
        ]);

        const network = getEditor().network;
        const asymmetric = network.segments.filter(
            (segment) => segment.profile === 'asymmetric-1-forward-2-backward',
        );

        expect(asymmetric).toHaveLength(2);
        expect(
            asymmetric.every((segment) => {
                const start = network.nodes.find(
                    (node) => node.id === segment.startNodeId,
                )!;
                const end = network.nodes.find(
                    (node) => node.id === segment.endNodeId,
                )!;

                return start.point.x < end.point.x;
            }),
        ).toBe(true);
        expect(findRoadProfileSupportIssues(network)).toEqual([]);

        getEditor().undo();
        expect(getEditor().network.segments).toHaveLength(1);
        getEditor().redo();
        expect(getEditor().network).toBe(network);
    });
});

interface TrafficResult {
    readonly collisions: number;
    readonly completed: number;
    readonly deadlocked: number;
    readonly graph: LaneGraph;
}

function runCoverageTraffic(
    network: RoadNetwork,
    seconds: number,
): TrafficResult {
    const graph: LaneGraph = buildLaneGraph(network);
    const session = new RoutePlanTrafficSession(
        graph,
        createConnectionCoverageRoutes(graph),
        { fixedStepSeconds: DEFAULT_FIXED_STEP_SECONDS },
    );
    let audit = createVehicleCollisionAudit();

    session.start();

    for (
        let step = 0;
        step < Math.round(seconds / DEFAULT_FIXED_STEP_SECONDS);
        step += 1
    ) {
        session.advance(DEFAULT_FIXED_STEP_SECONDS);
        audit = auditVehicleCollisionStep(audit, session.getVehicles(), step);
    }

    return {
        collisions: audit.physicalOverlapCount,
        completed: session.getCompletedVehicleCount(),
        deadlocked: session.getSimulation().getTrafficDiagnostics()
            .deadlockedVehicleIds.length,
        graph,
    };
}

describe('mixed-profile junctions built through the editor', () => {
    beforeEach(() => resetEditor());

    it(
        'builds a T-junction, a four-way intersection with all four profiles and routes vehicles',
        () => {
            build('asymmetric-2-forward-3-backward', 'straight', [
                { x: -20, z: 0 },
                { x: 20, z: 0 },
            ]);
            build('asymmetric-1-forward-2-backward', 'straight', [
                { x: 0, z: 20 },
                { x: 0, z: 0 },
            ]);

            const tJunction = getEditor().network;

            expect(findRoadProfileSupportIssues(tJunction)).toEqual([]);
            expect(buildLaneGraph(tJunction).trajectoryIssues).toEqual([]);

            build('asymmetric-2-forward-1-backward', 'straight', [
                { x: 0, z: 0 },
                { x: 0, z: -20 },
            ]);

            const fourWay = getEditor().network;
            const result = runCoverageTraffic(fourWay, 120);

            expect(findRoadProfileSupportIssues(fourWay)).toEqual([]);
            expect(result.graph.trajectoryIssues).toEqual([]);
            expect(result.graph.connections.length).toBeGreaterThan(0);
            expect(result.completed).toBeGreaterThan(0);
            expect(result.collisions).toBe(0);
            expect(result.deadlocked).toBe(0);
        },
        LONG_TEST_TIMEOUT_MILLISECONDS,
    );

    it.each([
        [
            { x: 0, z: 20 },
            { x: 0, z: 0 },
        ],
        [
            { x: 0, z: 0 },
            { x: 0, z: 20 },
        ],
    ])(
        'builds a five-lane branch of a three-lane road from %o to %o',
        (start, end) => {
            build('asymmetric-1-forward-2-backward', 'straight', [
                { x: -20, z: 0 },
                { x: 20, z: 0 },
            ]);
            build('asymmetric-2-forward-3-backward', 'straight', [start, end]);

            const { network } = getEditor();
            const result = runCoverageTraffic(network, 60);
            const junctionId = network.nodes.find(
                ({ point }) => point.x === 0 && point.z === 0,
            )!.id;

            expect(network.segments).toHaveLength(3);
            // Every lane that enters the junction can leave it.
            expect(
                result.graph.lanes.filter(
                    ({ connectivity, endNodeId }) =>
                        endNodeId === junctionId &&
                        connectivity.outgoingLaneIds.length === 0,
                ),
            ).toEqual([]);
            expect(result.completed).toBeGreaterThan(0);
            expect(result.collisions).toBe(0);
            expect(result.deadlocked).toBe(0);
        },
        LONG_TEST_TIMEOUT_MILLISECONDS,
    );

    it.each([
        ['asymmetric-3-forward-2-backward', 'two-lane'],
        ['asymmetric-1-forward-2-backward', 'four-lane'],
        ['asymmetric-2-forward-3-backward', 'asymmetric-3-forward-2-backward'],
    ] as const)(
        'lets traffic pass from %s to %s and back',
        (first, second) => {
            build(first, 'straight', [
                { x: -20, z: 0 },
                { x: 0, z: 0 },
            ]);
            build(second, 'straight', [
                { x: 0, z: 0 },
                { x: 20, z: 0 },
            ]);

            const result = runCoverageTraffic(getEditor().network, 40);

            expect(result.completed).toBeGreaterThan(0);
            expect(result.collisions).toBe(0);
        },
        LONG_TEST_TIMEOUT_MILLISECONDS,
    );

    it(
        'joins balanced roads to an asymmetric road at a T-junction',
        () => {
            build('asymmetric-2-forward-3-backward', 'straight', [
                { x: -20, z: 0 },
                { x: 20, z: 0 },
            ]);
            build('four-lane', 'straight', [
                { x: 0, z: 25 },
                { x: 0, z: 0 },
            ]);

            const result = runCoverageTraffic(getEditor().network, 60);

            expect(findRoadProfileSupportIssues(getEditor().network)).toEqual(
                [],
            );
            expect(result.graph.trajectoryIssues).toEqual([]);
            expect(result.completed).toBeGreaterThan(0);
            expect(result.collisions).toBe(0);
        },
        LONG_TEST_TIMEOUT_MILLISECONDS,
    );
});

describe('removing sections of asymmetric roads through the editor', () => {
    beforeEach(() => resetEditor());

    it('clears the notice when another tool is selected', () => {
        useRoadEditorStore.setState({ roadEditNotice: 'Cannot remove.' });
        getEditor().selectRoadRemovalTool();
        expect(getEditor().roadEditNotice).toBeNull();

        useRoadEditorStore.setState({ roadEditNotice: 'Cannot remove.' });
        getEditor().deactivateRoadTool();
        expect(getEditor().roadEditNotice).toBeNull();
    });

    it('removes a section of an asymmetric road and restores it with undo', () => {
        const network = createStraightAsymmetricNetwork(
            'asymmetric-2-forward-1-backward',
        );

        resetEditor(network);
        getEditor().selectRoadRemovalTool();
        getEditor().removeRoadAtPoint({ x: 0, z: 0 });

        expect(getEditor().network).not.toBe(network);
        expect(getEditor().roadEditNotice).toBeNull();
        expect(findRoadProfileSupportIssues(getEditor().network)).toEqual([]);

        getEditor().undo();
        expect(getEditor().network).toBe(network);
    });
});

describe('unsupported infrastructure on asymmetric roads', () => {
    beforeEach(() => resetEditor());

    it('edits an asymmetric opposing-direction divider', () => {
        const network = createStraightAsymmetricNetwork(
            'asymmetric-1-forward-2-backward',
        );

        resetEditor(network);
        useRoadEditorStore.setState({
            isLongitudinalMarkingToolActive: true,
            longitudinalMarkingSettings: {
                choice: 'double-solid',
                scope: 'segment',
                solidSide: 'left',
            },
        });
        getEditor().editLongitudinalMarking({
            boundary: 'center',
            distanceAlongSegment: 5,
            offset: 0,
            position: { x: 0, z: 0 },
            role: 'opposing-direction-divider',
            segmentId: network.segments[0].id,
            segmentLength: 20,
        });

        expect(getEditor().network).not.toBe(network);
        expect(getLongitudinalMarkingOverrides(getEditor().network)).toEqual([
            {
                boundary: 'center',
                endDistance: 20,
                pattern: 'double-solid',
                role: 'opposing-direction-divider',
                segmentId: network.segments[0].id,
                startDistance: 0,
            },
        ]);
        expect(getEditor().undoStack).toHaveLength(1);
    });

    it('creates traffic signals at a junction with an asymmetric road and exports them', () => {
        let network = connectRoad(
            createRoadNetwork(),
            { x: -20, z: 0 },
            { x: 0, z: 0 },
            'asymmetric-1-forward-2-backward',
        );

        network = connectRoad(
            network,
            { x: 0, z: 0 },
            { x: 20, z: 0 },
            'two-lane',
        );
        network = connectRoad(
            network,
            { x: 0, z: 0 },
            { x: 0, z: 20 },
            'two-lane',
        );
        resetEditor(network);
        const junctionId = network.nodes.find(
            (node) => node.point.x === 0 && node.point.z === 0,
        )!.id;

        expect(generateAndEnableTrafficSignals(junctionId)).toEqual({
            success: true,
        });
        expect(setTrafficSignalControllerEnabled(junctionId, false)).toEqual({
            success: true,
        });
        expect(setTrafficSignalControllerEnabled(junctionId, true)).toEqual({
            success: true,
        });
        expect(parseRoadNetworkJson(exportRoadNetworkJson())).toEqual(
            getEditor().network,
        );
    });

    it('keeps traffic signals working at junctions of balanced roads', () => {
        let network = connectRoad(
            createRoadNetwork(),
            { x: -20, z: 0 },
            { x: 0, z: 0 },
            'two-lane',
        );

        network = connectRoad(
            network,
            { x: 0, z: 0 },
            { x: 20, z: 0 },
            'two-lane',
        );
        network = connectRoad(
            network,
            { x: 0, z: 0 },
            { x: 0, z: 20 },
            'two-lane',
        );
        resetEditor(network);
        const junctionId = network.nodes.find(
            (node) => node.point.x === 0 && node.point.z === 0,
        )!.id;

        expect(generateAndEnableTrafficSignals(junctionId)).toEqual({
            success: true,
        });
    });

    it('plans the signals again when a road joins or leaves their junction', () => {
        let network = connectRoad(
            createRoadNetwork(),
            { x: -20, z: 0 },
            { x: 0, z: 0 },
            'two-lane',
        );

        network = connectRoad(
            network,
            { x: 0, z: 0 },
            { x: 20, z: 0 },
            'two-lane',
        );
        network = connectRoad(
            network,
            { x: 0, z: 0 },
            { x: 0, z: 20 },
            'two-lane',
        );
        resetEditor(network);
        const junctionId = network.nodes.find(
            (node) => node.point.x === 0 && node.point.z === 0,
        )!.id;

        const expectWorkingSignals = (): void => {
            const { network: edited } = getEditor();
            const [controller] = edited.trafficSignalControllers ?? [];

            expect(controller.enabled).toBe(true);
            expect(
                validateTrafficSignalController(
                    buildLaneGraph(edited),
                    controller,
                ),
            ).toBeNull();
        };

        generateAndEnableTrafficSignals(junctionId);

        getEditor().selectRoadTool(
            'asymmetric-2-forward-3-backward',
            'straight',
        );
        getEditor().updateRoadPreview({ x: 0, z: 0 });
        getEditor().placeRoadPoint({ x: 0, z: 0 });
        getEditor().updateRoadPreview({ x: 0, z: -20 });

        expect(getEditor().draft?.previewValidation).toEqual({
            isValid: true,
        });
        getEditor().placeRoadPoint({ x: 0, z: -20 });
        expect(getEditor().network.segments).toHaveLength(4);
        expectWorkingSignals();

        // Removes the six metres next to the junction.
        getEditor().removeRoadAtPoint({ x: 0, z: -2 });
        expect(
            getEditor().network.segments.filter(
                ({ endNodeId, startNodeId }) =>
                    endNodeId === junctionId || startNodeId === junctionId,
            ),
        ).toHaveLength(3);
        expectWorkingSignals();
    });

    it('places pedestrian crossing signs from the signed pavement edges of an asymmetric road', () => {
        const crosswalk = {
            approach: { nodeId: 'node-1', segmentId: 'segment-1' },
            center: { x: 0, z: 0 },
            crossingDirection: { x: 0, z: 1 },
            id: 'crosswalk',
            kind: 'segment',
            roadEdgeOffsets: [-0.625, 0.625],
            travelDirection: { x: 1, z: 0 },
        } as unknown as Parameters<
            typeof buildPedestrianCrossingSignAssemblies
        >[0][number];

        expect(
            buildPedestrianCrossingSignAssemblies(
                [crosswalk],
                new Map([['segment-1', 'two-lane']]),
                'US',
            ),
        ).toHaveLength(2);
        const asymmetricSigns = buildPedestrianCrossingSignAssemblies(
            [
                {
                    ...crosswalk,
                    roadEdgeOffsets: [-1.875, 1.25] as const,
                },
            ],
            new Map([['segment-1', 'asymmetric-2-forward-3-backward']]),
            'US',
        );

        expect(asymmetricSigns).toHaveLength(2);
        expect(asymmetricSigns[0]?.position.z).toBeCloseTo(1.49);
        expect(asymmetricSigns[1]?.position.z).toBeCloseTo(-2.115);
    });
});

describe('exporting and importing asymmetric networks built in the editor', () => {
    beforeEach(() => resetEditor());

    it('restores profiles, orientation, lane identities and routing after a round trip', () => {
        build('asymmetric-3-forward-2-backward', 'straight', [
            { x: -20, z: 0 },
            { x: 20, z: 0 },
        ]);
        build('asymmetric-1-forward-2-backward', 'straight', [
            { x: 0, z: -20 },
            { x: 0, z: 0 },
        ]);

        const network = getEditor().network;
        const restored = parseRoadNetworkJson(exportRoadNetworkJson());
        const before = buildLaneGraph(network);
        const after = buildLaneGraph(restored);

        expect(restored).toEqual(network);
        expect(after.lanes.map((lane) => lane.id)).toEqual(
            before.lanes.map((lane) => lane.id),
        );
        expect(after.connections.map((connection) => connection.id)).toEqual(
            before.connections.map((connection) => connection.id),
        );
        expect(after.trajectoryIssues).toEqual([]);
    });

    it('persists asymmetric longitudinal line overrides through JSON round trips', () => {
        const network = createStraightAsymmetricNetwork(
            'asymmetric-1-forward-2-backward',
        );
        const configured = applyLongitudinalMarkingEdit(network, {
            boundary: 'center',
            configuration: { pattern: 'double-solid' },
            endDistance: 20,
            role: 'opposing-direction-divider',
            segmentId: network.segments[0].id,
            startDistance: 0,
        });

        if (configured === null) {
            throw new Error('Expected the asymmetric line override.');
        }

        resetEditor(configured);
        const restored = parseRoadNetworkJson(exportRoadNetworkJson());

        expect(restored.markingConfiguration).toEqual(
            configured.markingConfiguration,
        );
    });
});

describe('rejection messages', () => {
    it.each([
        'duplicate-segment',
        'invalid-node',
        'invalid-route',
        'same-road-segment',
        'unsupported-profile-geometry',
        'zero-length-segment',
        undefined,
    ] as const)('gives a short message for %s', (reason) => {
        const message = describeRoadPreviewRejection(reason);

        expect(message.length).toBeGreaterThan(0);
        expect(message.length).toBeLessThan(120);
        expect(message).not.toContain(reason ?? '\u0000');
    });
});
