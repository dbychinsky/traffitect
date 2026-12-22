import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    createRoadNetwork,
    insertRoadSegment,
    type RoadNetwork,
} from '#/roads/network';
import { parseRoadNetworkJson } from '#/persistence/roadNetworkFile';
import {
    exportRoadNetworkJson,
    registerDevNetworkExport,
    setDevRoadPointProjector,
} from '#/state/devNetworkExport';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { generateAutomaticSignalProgram } from '#/traffic/signals/trafficSignalProgram';

describe('devNetworkExport', () => {
    it.each([
        'asymmetric-1-forward-2-backward',
        'asymmetric-2-forward-1-backward',
        'asymmetric-2-forward-3-backward',
        'asymmetric-3-forward-2-backward',
    ])('rejects asymmetric profile %s on the public import', (profile) => {
        const network = {
            nodes: [
                { id: 'a', point: { x: 0, z: 0 } },
                { id: 'b', point: { x: 10, z: 0 } },
            ],
            segments: [
                { id: 'road', startNodeId: 'a', endNodeId: 'b', profile },
            ],
        };

        expect(() => parseRoadNetworkJson(JSON.stringify(network))).toThrow(
            'cannot be imported yet',
        );
    });

    beforeEach(() => {
        useRoadEditorStore.setState({ network: createRoadNetwork() });
    });

    afterEach(() => {
        setDevRoadPointProjector(null);
        delete window.traffitect;
        useRoadEditorStore.setState({ network: createRoadNetwork() });
    });

    it('serializes the current network so it can be restored exactly', () => {
        const result = insertRoadSegment(
            useRoadEditorStore.getState().network,
            null,
            { x: 0, z: 0 },
            null,
            { x: 10, z: 0 },
            'four-lane',
        );

        if (!result.success) {
            throw new Error(result.error);
        }

        useRoadEditorStore.setState({ network: result.network });

        const restored: RoadNetwork = JSON.parse(exportRoadNetworkJson());

        expect(restored).toEqual(result.network);
    });

    it('exposes the export function on window in development', () => {
        registerDevNetworkExport();

        expect(window.traffitect?.exportNetwork()).toBe(
            exportRoadNetworkJson(),
        );
    });

    it('exposes detached read-only editor diagnostics', () => {
        registerDevNetworkExport();
        const snapshot = window.traffitect?.inspectRoadEditor();

        expect(snapshot).toMatchObject({
            selectedRoadProfile: 'two-lane',
            selectedRoadShape: 'straight',
            draft: null,
            segments: [],
        });
        expect(snapshot?.segments).not.toBe(
            useRoadEditorStore.getState().network.segments,
        );
    });

    it('exposes detached road topology and lane graph diagnostics', () => {
        const result = insertRoadSegment(
            useRoadEditorStore.getState().network,
            null,
            { x: -5, z: 0 },
            null,
            { x: 5, z: 0 },
            'asymmetric-1-forward-2-backward',
        );

        if (!result.success) {
            throw new Error(result.error);
        }

        useRoadEditorStore.setState({ network: result.network });
        registerDevNetworkExport();

        const snapshot = window.traffitect?.inspectRoadNetwork();
        const repeatedSnapshot = window.traffitect?.inspectRoadNetwork();

        expect(snapshot?.segments).toMatchObject([
            {
                startNodeId: result.network.segments[0]?.startNodeId,
                endNodeId: result.network.segments[0]?.endNodeId,
                profile: 'asymmetric-1-forward-2-backward',
                controlPoint: null,
            },
        ]);
        expect(snapshot?.lanes).toHaveLength(3);
        const laneSnapshot = snapshot?.lanes[0];
        expect(laneSnapshot?.centerline.length).toBeGreaterThan(1);
        expect(laneSnapshot?.index).toBeTypeOf('number');
        expect(laneSnapshot?.centerline).not.toBe(
            repeatedSnapshot?.lanes[0]?.centerline,
        );
        expect(snapshot?.candidateConnections).toEqual([]);
        expect(snapshot?.connections).toEqual([]);
        expect(snapshot?.trajectoryIssues).toEqual([]);
        expect(snapshot?.nodes).not.toBe(result.network.nodes);
        expect(snapshot?.segments).not.toBe(result.network.segments);
        expect(snapshot?.nodes[0]?.point).not.toBe(
            result.network.nodes[0]?.point,
        );
    });

    it('projects road points through the registered scene projector', () => {
        registerDevNetworkExport();
        setDevRoadPointProjector((point) => ({
            x: point.x * 2,
            y: point.z * 3,
        }));

        expect(window.traffitect?.projectRoadPoint({ x: 4, z: 5 })).toEqual({
            x: 8,
            y: 15,
        });

        setDevRoadPointProjector(null);
        expect(window.traffitect?.projectRoadPoint({ x: 4, z: 5 })).toBeNull();
    });

    it('parses an exported network with curved segments and signs', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'start', point: { x: 0, z: 0 } },
                { id: 'end', point: { x: 10, z: 0 } },
            ],
            segments: [
                {
                    controlPoint: { x: 5, z: 3 },
                    endNodeId: 'end',
                    id: 'curved',
                    profile: 'one-way-one-lane',
                    startNodeId: 'start',
                },
            ],
            trafficSigns: [
                {
                    headingRadians: 1,
                    id: 'traffic-sign:end:curved',
                    nodeId: 'end',
                    position: { x: 9, z: 0 },
                    segmentId: 'curved',
                    type: 'yield',
                },
            ],
        };

        expect(parseRoadNetworkJson(JSON.stringify(network))).toEqual({
            ...network,
            markingConfiguration: {
                approachControls: [
                    { control: 'yield', nodeId: 'end', segmentId: 'curved' },
                ],
                crosswalks: [],
            },
        });
    });

    it('round-trips enabled signal programs and rejects unsafe imported phases', () => {
        const generated = generateAutomaticSignalProgram(
            buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK),
            'junction',
        );
        if (!generated.success) {
            throw new Error(
                'Expected the fixture junction to be signalizable.',
            );
        }
        const network: RoadNetwork = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            trafficSignalControllers: [generated.controller],
        };

        expect(parseRoadNetworkJson(JSON.stringify(network))).toEqual({
            ...network,
            trafficSigns: [],
        });

        const unsafeNetwork = {
            ...network,
            trafficSignalControllers: [
                {
                    ...generated.controller,
                    phases: [
                        {
                            ...generated.controller.phases[0],
                            movementConnectionIds: ['missing-connection'],
                        },
                    ],
                },
            ],
        };
        expect(() =>
            parseRoadNetworkJson(JSON.stringify(unsafeNetwork)),
        ).toThrow(/unsafe/);
    });

    it('round-trips explicit movement permissions and retains legacy controller shape', () => {
        const generated = generateAutomaticSignalProgram(
            buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK),
            'junction',
        );
        if (!generated.success) {
            throw new Error(
                'Expected the fixture junction to be signalizable.',
            );
        }
        const controller = {
            ...generated.controller,
            movementPermissions: generated.controller.phases.flatMap((phase) =>
                phase.movementConnectionIds.map((connectionId) => ({
                    connectionId,
                    kind: 'permissive' as const,
                })),
            ),
        };
        const network: RoadNetwork = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            trafficSignalControllers: [controller],
        };

        expect(parseRoadNetworkJson(JSON.stringify(network))).toEqual({
            ...network,
            trafficSigns: [],
        });
        const legacyNetwork: RoadNetwork = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            trafficSignalControllers: [generated.controller],
        };
        expect(
            parseRoadNetworkJson(JSON.stringify(legacyNetwork))
                .trafficSignalControllers?.[0],
        ).toEqual(generated.controller);
    });

    it('round-trips right-on-red controller and red-arrow movement policies', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) {
            throw new Error(
                'Expected the fixture junction to be signalizable.',
            );
        }
        const rightTurn = graph.connections.find(
            (connection) =>
                connection.nodeId === 'junction' &&
                connection.movement === 'right',
        );
        if (rightTurn === undefined) {
            throw new Error('Expected a right-turn movement.');
        }
        const controller = {
            ...generated.controller,
            rightOnRedPolicy: 'allowed' as const,
            movementPermissions: generated.controller.movementPermissions?.map(
                (permission) => ({
                    ...permission,
                    ...(permission.connectionId === rightTurn.id
                        ? { rightOnRedPolicy: 'prohibited' as const }
                        : {}),
                }),
            ),
        };
        const network: RoadNetwork = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            trafficSignalControllers: [controller],
        };

        expect(
            parseRoadNetworkJson(JSON.stringify(network))
                .trafficSignalControllers?.[0],
        ).toEqual(controller);
        expect(() =>
            parseRoadNetworkJson(
                JSON.stringify({
                    ...network,
                    trafficSignalControllers: [
                        { ...controller, rightOnRedPolicy: 'sometimes' },
                    ],
                }),
            ),
        ).toThrow(/rightOnRedPolicy must be allowed or prohibited/);
    });

    it('rejects unknown movement permission kinds during import', () => {
        const generated = generateAutomaticSignalProgram(
            buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK),
            'junction',
        );
        if (!generated.success) {
            throw new Error(
                'Expected the fixture junction to be signalizable.',
            );
        }
        const connectionId =
            generated.controller.phases[0].movementConnectionIds[0];
        if (connectionId === undefined) {
            throw new Error('Expected a movement in the generated program.');
        }
        const network = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            trafficSignalControllers: [
                {
                    ...generated.controller,
                    movementPermissions: [{ connectionId, kind: 'yielding' }],
                },
            ],
        };

        expect(() => parseRoadNetworkJson(JSON.stringify(network))).toThrow(
            /must be protected, permissive, or prohibited/,
        );
    });

    it('exports a stale controller disabled so the edited network can be imported', () => {
        const network = PERPENDICULAR_T_JUNCTION_NETWORK;
        const generated = generateAutomaticSignalProgram(
            buildLaneGraph(network),
            'junction',
        );
        if (!generated.success) throw new Error('Expected signal program.');
        const edited = insertRoadSegment(
            { ...network, trafficSignalControllers: [generated.controller] },
            'junction',
            { x: 0, z: 0 },
            null,
            { x: 8, z: 8 },
        );
        if (!edited.success) throw new Error(edited.error);
        useRoadEditorStore.setState({ network: edited.network });
        const restored = parseRoadNetworkJson(exportRoadNetworkJson());
        expect(restored.trafficSignalControllers?.[0]).toEqual({
            ...generated.controller,
            enabled: false,
        });
        expect(
            useRoadEditorStore.getState().network.trafficSignalControllers?.[0]
                .enabled,
        ).toBe(true);
    });

    it('round-trips semantic crosswalk overrides', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'start', point: { x: 0, z: 0 } },
                { id: 'junction', point: { x: 10, z: 0 } },
            ],
            segments: [
                {
                    endNodeId: 'junction',
                    id: 'approach',
                    profile: 'two-lane',
                    startNodeId: 'start',
                },
            ],
            markingConfiguration: {
                crosswalks: [
                    {
                        mode: 'disabled',
                        nodeId: 'junction',
                        segmentId: 'approach',
                    },
                ],
                segmentCrosswalks: [
                    {
                        distanceAlongSegment: 4.25,
                        id: 'crosswalk:segment:approach:1',
                        segmentId: 'approach',
                    },
                ],
            },
            trafficSigns: [],
        };

        expect(parseRoadNetworkJson(JSON.stringify(network))).toEqual(network);
    });

    it('round-trips lane-use sign visibility without saving generated signs', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'start', point: { x: 0, z: 0 } },
                { id: 'junction', point: { x: 10, z: 0 } },
            ],
            segments: [
                {
                    endNodeId: 'junction',
                    id: 'approach',
                    profile: 'two-lane',
                    startNodeId: 'start',
                },
            ],
            markingConfiguration: {
                crosswalks: [],
                laneUseControlSigns: [
                    {
                        mode: 'hidden',
                        nodeId: 'junction',
                        segmentId: 'approach',
                    },
                ],
            },
            trafficSigns: [],
        };

        const restored = parseRoadNetworkJson(JSON.stringify(network));

        expect(restored).toEqual(network);
        expect(Object.keys(restored.markingConfiguration ?? {})).toEqual([
            'crosswalks',
            'laneUseControlSigns',
        ]);
    });

    it('rejects a lane-use sign override at the outgoing end of a one-way road', () => {
        const network = {
            nodes: [
                { id: 'start', point: { x: 0, z: 0 } },
                { id: 'junction', point: { x: 10, z: 0 } },
            ],
            segments: [
                {
                    endNodeId: 'junction',
                    id: 'approach',
                    profile: 'one-way-two-lane',
                    startNodeId: 'start',
                },
            ],
            markingConfiguration: {
                crosswalks: [],
                laneUseControlSigns: [
                    {
                        mode: 'hidden',
                        nodeId: 'start',
                        segmentId: 'approach',
                    },
                ],
            },
        };

        expect(() => parseRoadNetworkJson(JSON.stringify(network))).toThrow(
            'must reference a valid road approach',
        );
    });

    it('round-trips semantic lane-use movement configurations', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'start', point: { x: 0, z: 0 } },
                { id: 'junction', point: { x: 10, z: 0 } },
            ],
            segments: [
                {
                    endNodeId: 'junction',
                    id: 'approach',
                    profile: 'one-way-two-lane',
                    startNodeId: 'start',
                },
            ],
            markingConfiguration: {
                crosswalks: [],
                laneMovements: [
                    {
                        allowedMovements: ['left', 'straight'],
                        arrowVisibility: 'visible',
                        direction: 'forward',
                        laneIndex: 1,
                        mode: 'custom',
                        nodeId: 'junction',
                        segmentId: 'approach',
                    },
                ],
            },
            trafficSigns: [],
        };

        expect(parseRoadNetworkJson(JSON.stringify(network))).toEqual(network);
    });

    it('round-trips STOP and YIELD marking overrides with crosswalks', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'start', point: { x: 0, z: 0 } },
                { id: 'junction', point: { x: 10, z: 0 } },
                { id: 'end', point: { x: 20, z: 0 } },
            ],
            segments: [
                {
                    endNodeId: 'junction',
                    id: 'approach',
                    profile: 'two-lane',
                    startNodeId: 'start',
                },
                {
                    endNodeId: 'end',
                    id: 'exit',
                    profile: 'two-lane',
                    startNodeId: 'junction',
                },
            ],
            markingConfiguration: {
                crosswalks: [
                    {
                        mode: 'disabled',
                        nodeId: 'junction',
                        segmentId: 'approach',
                    },
                ],
                trafficControlMarkings: [
                    {
                        distanceFromJunction: 1.15,
                        mode: 'custom',
                        nodeId: 'junction',
                        segmentId: 'approach',
                        type: 'stop-line',
                    },
                    {
                        mode: 'disabled',
                        nodeId: 'junction',
                        segmentId: 'exit',
                    },
                ],
            },
            trafficSigns: [],
        };

        expect(parseRoadNetworkJson(JSON.stringify(network))).toEqual(network);
    });

    it.each([
        [
            { mode: 'custom', nodeId: 'junction', segmentId: 'approach' },
            'markingConfiguration.trafficControlMarkings[0].type must be stop-line or yield-line.',
        ],
        [
            {
                distanceFromJunction: -1,
                mode: 'custom',
                nodeId: 'junction',
                segmentId: 'approach',
                type: 'yield-line',
            },
            'markingConfiguration.trafficControlMarkings[0].distanceFromJunction must be positive.',
        ],
        [
            { mode: 'disabled', nodeId: 'start', segmentId: 'other' },
            "Traffic-control marking override 'start:other' does not own a road approach.",
        ],
        [
            { mode: 'automatic', nodeId: 'junction', segmentId: 'approach' },
            'markingConfiguration.trafficControlMarkings[0].mode must be custom or disabled.',
        ],
    ])(
        'rejects an invalid STOP or YIELD marking override %#',
        (entry, error) => {
            expect(() =>
                parseRoadNetworkJson(
                    JSON.stringify({
                        markingConfiguration: {
                            crosswalks: [],
                            trafficControlMarkings: [entry],
                        },
                        nodes: [
                            { id: 'start', point: { x: 0, z: 0 } },
                            { id: 'junction', point: { x: 10, z: 0 } },
                        ],
                        segments: [
                            {
                                endNodeId: 'junction',
                                id: 'approach',
                                profile: 'two-lane',
                                startNodeId: 'start',
                            },
                        ],
                    }),
                ),
            ).toThrow(error);
        },
    );

    it('round-trips longitudinal marking intervals', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'start', point: { x: 0, z: 0 } },
                { id: 'end', point: { x: 10, z: 0 } },
            ],
            segments: [
                {
                    endNodeId: 'end',
                    id: 'road',
                    profile: 'four-lane',
                    startNodeId: 'start',
                },
            ],
            markingConfiguration: {
                crosswalks: [],
                longitudinalMarkings: [
                    {
                        boundary: 'center',
                        endDistance: 4,
                        pattern: 'solid-dashed',
                        role: 'opposing-direction-divider',
                        segmentId: 'road',
                        solidSide: 'right',
                        startDistance: 1,
                    },
                    {
                        boundary: 'divider:1',
                        endDistance: 10,
                        pattern: 'double-solid',
                        role: 'lane-divider',
                        segmentId: 'road',
                        startDistance: 0,
                    },
                ],
            },
            trafficSigns: [],
        };

        expect(parseRoadNetworkJson(JSON.stringify(network))).toEqual(network);
    });

    it.each([
        [
            [
                {
                    boundary: 'divider:3',
                    endDistance: 2,
                    pattern: 'solid',
                    role: 'lane-divider',
                    segmentId: 'road',
                    startDistance: 1,
                },
            ],
            "Longitudinal marking 'road:divider:3' does not match a lane-divider of its road.",
        ],
        [
            [
                {
                    boundary: 'center',
                    endDistance: 2,
                    pattern: 'dashed',
                    role: 'opposing-direction-divider',
                    segmentId: 'road',
                    solidSide: 'left',
                    startDistance: 1,
                },
            ],
            'solidSide must be left or right only for solid-dashed.',
        ],
        [
            [
                {
                    boundary: 'center',
                    endDistance: 5,
                    pattern: 'dashed',
                    role: 'opposing-direction-divider',
                    segmentId: 'road',
                    startDistance: 1,
                },
                {
                    boundary: 'center',
                    endDistance: 8,
                    pattern: 'disabled',
                    role: 'opposing-direction-divider',
                    segmentId: 'road',
                    startDistance: 4,
                },
            ],
            "Overlapping longitudinal marking intervals on 'road:center'.",
        ],
    ])(
        'rejects invalid longitudinal marking intervals %#',
        (entries, error) => {
            expect(() =>
                parseRoadNetworkJson(
                    JSON.stringify({
                        markingConfiguration: {
                            crosswalks: [],
                            longitudinalMarkings: entries,
                        },
                        nodes: [
                            { id: 'start', point: { x: 0, z: 0 } },
                            { id: 'end', point: { x: 10, z: 0 } },
                        ],
                        segments: [
                            {
                                endNodeId: 'end',
                                id: 'road',
                                profile: 'two-lane',
                                startNodeId: 'start',
                            },
                        ],
                    }),
                ),
            ).toThrow(error);
        },
    );

    it('keeps older network files without marking configuration automatic', () => {
        const network: RoadNetwork = parseRoadNetworkJson(
            JSON.stringify({
                nodes: [
                    { id: 'start', point: { x: 0, z: 0 } },
                    { id: 'end', point: { x: 10, z: 0 } },
                ],
                segments: [
                    {
                        endNodeId: 'end',
                        id: 'road',
                        profile: 'two-lane',
                        startNodeId: 'start',
                    },
                ],
            }),
        );

        expect(network.markingConfiguration).toBeUndefined();
    });

    it('rejects a crosswalk override owned by an unrelated road segment', () => {
        expect(() =>
            parseRoadNetworkJson(
                JSON.stringify({
                    markingConfiguration: {
                        crosswalks: [
                            {
                                mode: 'disabled',
                                nodeId: 'start',
                                segmentId: 'other-road',
                            },
                        ],
                    },
                    nodes: [
                        { id: 'start', point: { x: 0, z: 0 } },
                        { id: 'end', point: { x: 10, z: 0 } },
                        { id: 'other-end', point: { x: 20, z: 0 } },
                    ],
                    segments: [
                        {
                            endNodeId: 'other-end',
                            id: 'other-road',
                            profile: 'two-lane',
                            startNodeId: 'end',
                        },
                    ],
                }),
            ),
        ).toThrow(
            "Crosswalk override 'start:other-road' does not own a road mouth.",
        );
    });

    it('rejects a segment that references an unknown node', () => {
        expect(() =>
            parseRoadNetworkJson(
                JSON.stringify({
                    nodes: [{ id: 'start', point: { x: 0, z: 0 } }],
                    segments: [
                        {
                            endNodeId: 'missing',
                            id: 'road',
                            profile: 'two-lane',
                            startNodeId: 'start',
                        },
                    ],
                }),
            ),
        ).toThrow("Segment 'road' references an unknown node.");
    });
});
