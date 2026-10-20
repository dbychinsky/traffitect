import { beforeEach, describe, expect, it } from 'vitest';
import { evaluateCubicBezierDerivative } from '#/geometry/cubicBezier';
import { REGION_01 } from '#/region/regionDefinition';
import { calculateRoadLaneMarkings } from '#/scene/roadMarkingGeometry';
import {
    createEmptyRoadNetwork,
    getRoadEditorSnapshot,
    useRoadEditorStore,
} from './roadEditorStore';

describe('useRoadEditorStore', () => {
    beforeEach(() => {
        useRoadEditorStore.getState().reset();
        useRoadEditorStore.getState().selectTool('road');
    });

    it('keeps pointer preview out of the published geometry', () => {
        useRoadEditorStore.getState().beginConstruction({ x: 0, z: 0 });
        useRoadEditorStore.getState().updatePreview({ x: 10, z: 0 });

        const state = useRoadEditorStore.getState();
        expect(state.network.segments).toEqual({});
        expect(state.compiledGeometry).toBeUndefined();
        expect(state.previewEnd).toEqual({ x: 10, z: 0 });
    });

    it('persists endpoint snapping across construction mode and profile changes', () => {
        const editor = useRoadEditorStore.getState();

        expect(editor.snapToRoadEndpoints).toBe(true);
        editor.setSnapToRoadEndpoints(false);
        editor.selectSourceGeometry('cubic-bezier');
        editor.selectSourceProfile('wide');
        editor.selectTool('upgrade');

        expect(useRoadEditorStore.getState().snapToRoadEndpoints).toBe(false);
    });

    it('resets every mutable editor domain to the empty startup state', () => {
        const editor = useRoadEditorStore.getState();
        editor.initializeRegion(REGION_01);
        editor.selectSourceProfile('wide');
        editor.selectSourceGeometry('cubic-bezier');
        editor.setSnapToRoadEndpoints(false);
        editor.selectUpgradeProfile('local');
        editor.setSegmentAvailability('segment-1', false);
        editor.selectTool('route');
        editor.setRouteInteractionMode('close');
        editor.selectRouteNode('node-1');
        editor.selectRouteNode('node-2');
        editor.selectRoad('segment-1');

        editor.reset();

        const state = useRoadEditorStore.getState();
        expect(state.activeTool).toBe('road');
        expect(state.sourceProfileId).toBe('local');
        expect(state.sourceGeometryKind).toBe('straight');
        expect(state.snapToRoadEndpoints).toBe(true);
        expect(state.upgradeProfileId).toBe('wide');
        expect(state.network).toEqual(createEmptyRoadNetwork());
        expect(state.compiledGeometry).toBeUndefined();
        expect(state.laneGraphResult.status).toBe('valid');
        expect(Object.keys(state.laneGraphResult.graph.lanes)).toHaveLength(0);
        expect(state.laneDebugVisible).toBe(false);
        expect(state.unavailableSegmentIds).toEqual([]);
        expect(state.routeSelection).toEqual({ waypointNodeIds: [] });
        expect(state.routeResult).toBeUndefined();
        expect(state.routeExtensionFailure).toBeUndefined();
        expect(state.routeInteractionMode).toBe('select');
        expect(state.routeConstructionStatus).toBe('selecting');
        expect(state.constructionStart).toBeUndefined();
        expect(state.previewEnd).toBeUndefined();
        expect(state.curveControlPoint).toBeUndefined();
        expect(state.curveDraft).toBeUndefined();
        expect(state.selectedSegmentId).toBeUndefined();
        expect(state.upgradeTargetSegmentId).toBeUndefined();
        expect(state.region).toEqual({
            status: 'idle',
            loadedNodeCount: 0,
            loadedSegmentCount: 0,
            excludedSegmentIds: [],
            diagnostics: [],
        });
        expect(state.lastAttempt).toBeUndefined();
        expect(state.lastRejectedCandidate).toBeUndefined();
        expect(state.past).toEqual([]);
        expect(state.future).toEqual([]);
        expect(state.lastHistoryCommand).toBeUndefined();
        expect(state.lastHistoryFailure).toBeUndefined();
        expect(state.lastSuccessfulOperation).toBeUndefined();
    });

    it('rebuilds the derived lane graph across edits, closures, history, and reset', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });

        expect(getRoadEditorSnapshot()).toMatchObject({
            laneGraphStatus: 'valid',
            laneCount: 2,
            laneConnectionCount: 0,
        });

        editor.setSegmentAvailability('segment-1', false);
        expect(getRoadEditorSnapshot().laneCount).toBe(2);
        expect(getRoadEditorSnapshot().unavailableSegmentIds).toEqual([
            'segment-1',
        ]);

        editor.undo();
        expect(getRoadEditorSnapshot()).toMatchObject({
            laneCount: 0,
            laneConnectionCount: 0,
        });

        editor.redo();
        expect(getRoadEditorSnapshot()).toMatchObject({
            laneGraphStatus: 'valid',
            laneCount: 2,
        });

        editor.reset();
        expect(getRoadEditorSnapshot().laneCount).toBe(0);
    });

    it('rebuilds requested flow and signal plans across closure, undo and reset', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.beginConstruction({ x: 10, z: 0 });
        editor.commitConstruction({ x: 20, z: 0 });
        editor.addSampleTrafficDemand();

        const assigned = getRoadEditorSnapshot();
        expect(assigned.trafficDemands).toHaveLength(1);
        expect(assigned.trafficFlowAssignment.assignedVehiclesPerHour).toBe(
            600,
        );
        expect(Object.keys(assigned.signalPlans)).toEqual(['node-2']);

        editor.selectTrafficJunction('node-2');
        editor.setTrafficInspectionTime(10);
        editor.setTrafficFlowVisible(true);
        editor.setTrafficSignalsVisible(true);
        editor.setSegmentAvailability('segment-2', false);

        const closed = getRoadEditorSnapshot();
        expect(closed.trafficFlowAssignment.outcomes[0]).toMatchObject({
            kind: 'closed',
        });
        expect(closed.selectedTrafficJunctionId).toBe('node-2');
        expect(closed.trafficFlowVisible).toBe(true);
        expect(closed.trafficSignalsVisible).toBe(true);

        editor.setSegmentAvailability('segment-2', true);
        expect(
            getRoadEditorSnapshot().trafficFlowAssignment
                .assignedVehiclesPerHour,
        ).toBe(600);

        editor.undo();
        expect(getRoadEditorSnapshot().trafficFlowAssignment.outcomes).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ kind: 'invalid-endpoint' }),
            ]),
        );
        expect(getRoadEditorSnapshot().signalPlans).toEqual({});
        editor.reset();
        expect(getRoadEditorSnapshot()).toMatchObject({
            trafficDemands: [],
            signalPlans: {},
            selectedTrafficJunctionId: undefined,
            trafficFlowVisible: false,
            trafficSignalsVisible: false,
        });
    });

    it('clears traffic inspection selection when leaving the Traffic task', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.beginConstruction({ x: 10, z: 0 });
        editor.commitConstruction({ x: 20, z: 0 });
        editor.selectTool('traffic');
        editor.selectTrafficJunction('node-2');

        editor.selectTool('road');

        expect(useRoadEditorStore.getState().selectedTrafficJunctionId).toBe(
            undefined,
        );
    });

    it('keeps a curve control click unsnapped while allowing endpoint reuse', () => {
        const editor = useRoadEditorStore.getState();
        editor.selectSourceGeometry('cubic-bezier');
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction(
            { x: 4, z: 6 },
            { nodeId: 'node-99', position: { x: 20, z: 20 } },
        );

        expect(useRoadEditorStore.getState().curveControlPoint).toEqual({
            x: 4,
            z: 6,
        });
    });

    it('reuses an exact accepted endpoint when no screen snap target is supplied', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.beginConstruction({ x: 10, z: 0 });
        editor.commitConstruction({ x: 10, z: 10 });

        expect(
            useRoadEditorStore.getState().network.segments['segment-2']
                ?.startNodeId,
        ).toBe('node-2');
        expect(
            Object.keys(useRoadEditorStore.getState().network.nodes),
        ).toHaveLength(3);
    });

    it('builds a cubic source segment with the legacy three-click gesture', () => {
        const editor = useRoadEditorStore.getState();
        editor.selectSourceGeometry('cubic-bezier');
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 4, z: 6 });

        let state = useRoadEditorStore.getState();
        expect(state.network.segments).toEqual({});
        expect(state.curveControlPoint).toEqual({ x: 4, z: 6 });
        expect(state.curveDraft).toBeDefined();

        editor.updatePreview({ x: 10, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        state = useRoadEditorStore.getState();

        expect(state.network.segments['segment-1']?.geometry).toMatchObject({
            kind: 'cubic-bezier',
        });
        expect(state.compiledGeometry).toBeDefined();
        expect(state.constructionStart).toBeUndefined();
        expect(state.curveControlPoint).toBeUndefined();
        expect(state.curveDraft).toBeUndefined();
    });

    it('magnetically aligns a Curve control point by its start tangent', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        editor.selectSourceGeometry('cubic-bezier');
        editor.beginConstruction(
            { x: 10, z: 0 },
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
        );

        editor.commitConstruction({ x: 14, z: 0.4 });

        const state = useRoadEditorStore.getState();
        expect(state.angleAssist).toMatchObject({
            stage: 'curve-control',
            position: { x: expect.closeTo(14.01995, 4), z: 0 },
        });
        expect(state.curveControlPoint?.z).toBeCloseTo(0, 8);
    });

    it('magnetically aligns a Curve endpoint by its actual endpoint tangent', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        editor.selectSourceGeometry('cubic-bezier');
        editor.beginConstruction(
            { x: 10, z: 0 },
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
        );
        editor.commitConstruction({ x: 14, z: 5 });
        editor.updatePreview({ x: 20, z: 5.5 });

        const state = useRoadEditorStore.getState();
        expect(state.angleAssist).toMatchObject({ stage: 'curve-end' });
        expect(state.curveDraft?.end.z).toBeCloseTo(5, 4);
        const tangent = evaluateCubicBezierDerivative(state.curveDraft!, 1);
        expect(tangent.z).toBeCloseTo(0, 4);
    });

    it('uses the same smooth cubic geometry for preview and commit', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        editor.setSmoothContinuation(true);
        editor.selectSourceGeometry('cubic-bezier');
        editor.beginConstruction(
            { x: 10, z: 0 },
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
        );
        editor.commitConstruction({ x: 14, z: 4 });
        editor.updatePreview({ x: 20, z: 0 });
        const preview = useRoadEditorStore.getState().curveDraft;

        editor.commitConstruction({ x: 20, z: 0 });
        const committed =
            useRoadEditorStore.getState().network.segments['segment-2']
                ?.geometry;

        expect(preview).toBeDefined();
        expect(committed).toMatchObject({
            kind: 'cubic-bezier',
            startControl: preview?.startControl,
            endControl: preview?.endControl,
        });
    });

    it('uses the same tangent-corrected Curve geometry for preview and commit', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        editor.selectSourceGeometry('cubic-bezier');
        editor.beginConstruction(
            { x: 10, z: 0 },
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
        );
        editor.commitConstruction({ x: 14, z: 5 });
        editor.updatePreview({ x: 20, z: 5.5 });

        const preview = useRoadEditorStore.getState().curveDraft;
        expect(preview).toBeDefined();
        expect(useRoadEditorStore.getState().angleAssist?.stage).toBe(
            'curve-end',
        );

        editor.commitConstruction({ x: 20, z: 5.5 });

        const state = useRoadEditorStore.getState();
        const committedSegment = state.network.segments['segment-2'];
        const committedEnd =
            committedSegment === undefined
                ? undefined
                : state.network.nodes[committedSegment.endNodeId]?.position;
        expect(committedSegment?.geometry).toMatchObject({
            kind: 'cubic-bezier',
            startControl: preview?.startControl,
            endControl: preview?.endControl,
        });
        expect(committedEnd).toEqual(preview?.end);
        if (
            preview === undefined ||
            committedEnd === undefined ||
            committedSegment?.geometry?.kind !== 'cubic-bezier'
        ) {
            return;
        }
        const committedTangent = evaluateCubicBezierDerivative(
            {
                start: { x: 10, z: 0 },
                startControl: committedSegment.geometry.startControl,
                endControl: committedSegment.geometry.endControl,
                end: committedEnd,
            },
            1,
        );
        expect(committedTangent.z).toBeCloseTo(0, 4);
    });

    it('uses the same snapped cubic geometry for preview and interior commit', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: -10, z: 0 }, { x: 10, z: 0 });
        editor.selectSourceGeometry('cubic-bezier');
        editor.beginConstruction({ x: 0, z: 10 });
        editor.commitConstruction({ x: 4, z: 6 });

        const snappedEndpoint = {
            position: { x: 0, z: 0 },
            join: { segmentId: 'segment-1', parameter: 0.5 },
        } as const;
        editor.updatePreview({ x: 0, z: 0 }, snappedEndpoint);
        const preview = useRoadEditorStore.getState().curveDraft;
        editor.commitConstruction({ x: 0, z: 0 }, snappedEndpoint);

        const state = useRoadEditorStore.getState();
        expect(preview).toBeDefined();
        expect(state.network.segments).toMatchObject({
            'segment-1': { endNodeId: 'node-3' },
            'segment-2': { startNodeId: 'node-3' },
            'segment-3': { endNodeId: 'node-3' },
        });
        expect(state.lastAttempt?.status).toBe('valid');
        expect(
            state.lastAttempt?.candidate.segments['segment-3'],
        ).toMatchObject({
            geometry: {
                kind: 'cubic-bezier',
                startControl: preview?.startControl,
                endControl: preview?.endControl,
            },
        });
    });

    it('does not apply Curve snap targets when magnetic snapping is off', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: -10, z: 0 }, { x: 10, z: 0 });
        editor.setSnapToRoadEndpoints(false);
        editor.selectSourceGeometry('cubic-bezier');
        editor.beginConstruction({ x: 0, z: 10 });
        editor.commitConstruction({ x: 4, z: 6 });
        editor.commitConstruction(
            { x: 0, z: 0 },
            {
                position: { x: 0, z: 0 },
                join: { segmentId: 'segment-1', parameter: 0.5 },
            },
        );

        const state = useRoadEditorStore.getState();
        expect(Object.keys(state.network.segments)).toHaveLength(2);
        expect(Object.keys(state.network.nodes)).toHaveLength(4);
        expect(state.network.segments['segment-1']?.startNodeId).toBe('node-1');
    });

    it('removes active Curve angle assistance immediately when magnetic snapping turns off', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        editor.setSmoothContinuation(true);
        editor.selectSourceGeometry('cubic-bezier');
        editor.beginConstruction(
            { x: 10, z: 0 },
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
        );
        editor.commitConstruction({ x: 14, z: 4 });
        editor.updatePreview({ x: 20, z: 4.5 });
        expect(useRoadEditorStore.getState().angleAssist).toBeDefined();

        editor.setSnapToRoadEndpoints(false);

        const state = useRoadEditorStore.getState();
        expect(state.angleAssist).toBeUndefined();
        expect(state.previewEnd).toEqual({ x: 20, z: 4.5 });
    });

    it('rebuilds the active Curve preview when Smooth continuation changes', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        editor.setSmoothContinuation(true);
        editor.selectSourceGeometry('cubic-bezier');
        editor.beginConstruction(
            { x: 10, z: 0 },
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
        );
        editor.commitConstruction({ x: 14, z: 4 });
        editor.updatePreview({ x: 20, z: 1 });
        const smoothedStartControl =
            useRoadEditorStore.getState().curveDraft?.startControl;

        editor.setSmoothContinuation(false);

        const freeStartControl =
            useRoadEditorStore.getState().curveDraft?.startControl;
        expect(freeStartControl).not.toEqual(smoothedStartControl);
    });

    it('undoes and redoes a Curve interior junction atomically', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: -10, z: 0 }, { x: 10, z: 0 });
        editor.selectSourceGeometry('cubic-bezier');
        editor.beginConstruction({ x: 0, z: 10 });
        editor.commitConstruction({ x: 4, z: 6 });
        editor.commitConstruction(
            { x: 0, z: 0 },
            {
                position: { x: 0, z: 0 },
                join: { segmentId: 'segment-1', parameter: 0.5 },
            },
        );

        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toHaveLength(3);
        editor.undo();
        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toHaveLength(1);
        editor.redo();
        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toHaveLength(3);
    });

    it('cancels an incomplete cubic gesture without history or source records', () => {
        const editor = useRoadEditorStore.getState();
        editor.selectSourceGeometry('cubic-bezier');
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 4, z: 6 });
        editor.cancelConstruction();

        const state = useRoadEditorStore.getState();
        expect(state.network.segments).toEqual({});
        expect(state.past).toEqual([]);
        expect(state.curveControlPoint).toBeUndefined();
        expect(state.curveDraft).toBeUndefined();
    });

    it('initializes Region 01 with compiled geometry and authored camera data', () => {
        const editor = useRoadEditorStore.getState();

        editor.initializeRegion(REGION_01);

        const state = useRoadEditorStore.getState();
        expect(state.region.status).toBe('ready');
        expect(state.region.regionId).toBe('region-01');
        expect(state.region.loadedNodeCount).toBe(7);
        expect(state.region.loadedSegmentCount).toBe(6);
        expect(state.region.bounds).toEqual(REGION_01.bounds);
        expect(state.region.camera).toEqual(REGION_01.camera);
        expect(state.compiledGeometry).toBeDefined();
        expect(state.network.identity?.networkId).toBe('region-01');
    });

    it('upgrades Region 01 segment-3 repeatedly without losing atomic state', () => {
        const editor = useRoadEditorStore.getState();
        editor.initializeRegion(REGION_01);
        editor.selectTool('upgrade');

        for (const profileId of ['wide', 'local', 'wide']) {
            editor.selectUpgradeProfile(profileId);
            editor.setUpgradeTarget('segment-3');
            editor.upgradeRoad('segment-3');

            const state = useRoadEditorStore.getState();
            expect(state.lastAttempt?.status).toBe('valid');
            expect(state.lastSuccessfulOperation).toBe('change-profile');
            expect(state.selectedSegmentId).toBe('segment-3');
            expect(state.network.segments['segment-1']).toBeDefined();
            expect(state.network.segments['segment-2']).toBeDefined();
            expect(state.network.segments['segment-4']).toBeDefined();
            expect(state.network.segments['segment-5']).toBeDefined();
            expect(state.network.segments['segment-6']).toBeDefined();
            expect(state.compiledGeometry).toBeDefined();
            expect(state.compiledGeometry?.junctions).toHaveLength(2);
        }

        expect(
            useRoadEditorStore.getState().network.segments['segment-3']
                ?.profileId,
        ).toBe('wide');
        expect(useRoadEditorStore.getState().past).toHaveLength(3);
    });

    it('upgrades a clicked road through the same history boundary as profile edits', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.selectTool('upgrade');
        editor.selectUpgradeProfile('wide');
        editor.setUpgradeTarget('segment-1');
        editor.upgradeRoad('segment-1');

        const state = useRoadEditorStore.getState();
        expect(state.network.segments['segment-1']?.profileId).toBe('wide');
        expect(state.selectedSegmentId).toBe('segment-1');
        expect(state.lastSuccessfulOperation).toBe('change-profile');
        expect(state.past).toHaveLength(2);
        expect(state.future).toHaveLength(0);
    });

    it('publishes successive roads and returns to ready-to-start state', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.beginConstruction({ x: 10, z: 0 });
        editor.commitConstruction({ x: 10, z: 10 });

        const state = useRoadEditorStore.getState();
        expect(Object.keys(state.network.segments)).toHaveLength(2);
        expect(state.compiledGeometry).toBeDefined();
        expect(state.constructionStart).toBeUndefined();
        expect(state.previewEnd).toBeUndefined();
    });

    it('routes over accepted source nodes and reroutes when a road closes', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        commitRoad(editor, { x: 10, z: 0 }, { x: 20, z: 0 });
        editor.selectTool('route');
        editor.selectRouteNode('node-1');
        editor.selectRouteNode('node-3');

        expect(useRoadEditorStore.getState().routeResult).toMatchObject({
            kind: 'found',
            nodeIds: ['node-1', 'node-2', 'node-3'],
            segmentIds: ['segment-1', 'segment-2'],
            totalDistance: 20,
        });
        const acceptedNetwork = useRoadEditorStore.getState().network;
        const acceptedGeometry = useRoadEditorStore.getState().compiledGeometry;
        const acceptedHistory = getRoadEditorSnapshot().history;

        editor.setSegmentAvailability('segment-1', false);

        const closed = useRoadEditorStore.getState();
        expect(closed.unavailableSegmentIds).toEqual(['segment-1']);
        expect(closed.routeResult).toMatchObject({
            kind: 'unreachable',
            originNodeId: 'node-1',
            destinationNodeId: 'node-3',
        });
        expect(closed.network).toBe(acceptedNetwork);
        expect(closed.compiledGeometry).toBe(acceptedGeometry);
        expect(getRoadEditorSnapshot().history).toEqual(acceptedHistory);

        editor.selectRoad('segment-1');
        editor.changeSelectedProfile('wide');
        expect(useRoadEditorStore.getState().unavailableSegmentIds).toEqual([
            'segment-1',
        ]);
        expect(useRoadEditorStore.getState().routeResult?.kind).toBe(
            'unreachable',
        );

        editor.setSegmentAvailability('segment-1', true);
        expect(useRoadEditorStore.getState().unavailableSegmentIds).toEqual([]);
        expect(useRoadEditorStore.getState().routeResult).toMatchObject({
            kind: 'found',
            segmentIds: ['segment-1', 'segment-2'],
        });
    });

    it('routes through a snapped interior junction and restores it atomically', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: -10, z: 0 }, { x: 10, z: 0 });
        editor.setSegmentAvailability('segment-1', false);
        editor.beginConstruction({ x: 0, z: 10 });
        editor.commitConstruction(
            { x: 0, z: 0 },
            {
                position: { x: 0, z: 0 },
                join: { segmentId: 'segment-1', parameter: 0.5 },
            },
        );

        let state = useRoadEditorStore.getState();
        expect(Object.keys(state.network.segments)).toEqual([
            'segment-1',
            'segment-2',
            'segment-3',
        ]);
        expect(state.unavailableSegmentIds).toEqual(['segment-1', 'segment-2']);
        expect(state.past).toHaveLength(2);

        editor.setSegmentAvailability('segment-1', true);
        editor.setSegmentAvailability('segment-2', true);
        editor.selectTool('route');
        editor.selectRouteNode('node-4');
        editor.selectRouteNode('node-1');
        expect(useRoadEditorStore.getState().routeResult).toMatchObject({
            kind: 'found',
            nodeIds: ['node-4', 'node-3', 'node-1'],
        });
        editor.finishRouteConstruction();
        expect(useRoadEditorStore.getState().routeConstructionStatus).toBe(
            'completed',
        );

        editor.undo();
        state = useRoadEditorStore.getState();
        expect(state.network.segments).toEqual({
            'segment-1': expect.objectContaining({
                startNodeId: 'node-1',
                endNodeId: 'node-2',
            }),
        });
        expect(state.unavailableSegmentIds).toEqual(['segment-1']);
        expect(state.past).toHaveLength(1);
        expect(state.future).toHaveLength(1);
        expect(state.routeSelection).toEqual({ waypointNodeIds: [] });
        expect(state.routeResult).toBeUndefined();
        expect(state.routeConstructionStatus).toBe('selecting');

        editor.redo();
        state = useRoadEditorStore.getState();
        expect(Object.keys(state.network.segments)).toEqual([
            'segment-1',
            'segment-2',
            'segment-3',
        ]);
        expect(state.unavailableSegmentIds).toEqual([]);
        expect(state.routeSelection).toEqual({ waypointNodeIds: [] });
        expect(state.routeResult).toBeUndefined();

        editor.selectRouteNode('node-4');
        editor.selectRouteNode('node-1');
        expect(useRoadEditorStore.getState().routeResult).toMatchObject({
            kind: 'found',
            nodeIds: ['node-4', 'node-3', 'node-1'],
        });
    });

    it('progressively extends successful route legs with user control points', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        commitRoad(editor, { x: 10, z: 0 }, { x: 20, z: 0 });
        const acceptedNetwork = useRoadEditorStore.getState().network;
        const acceptedGeometry = useRoadEditorStore.getState().compiledGeometry;

        editor.selectTool('route');
        editor.selectRouteNode('node-1');
        expect(useRoadEditorStore.getState().routeSelection).toEqual({
            originNodeId: 'node-1',
            waypointNodeIds: [],
        });
        editor.selectRouteNode('node-3');
        expect(useRoadEditorStore.getState().routeResult?.kind).toBe('found');

        editor.selectRouteNode('node-2');
        const state = useRoadEditorStore.getState();
        expect(state.routeSelection).toEqual({
            originNodeId: 'node-1',
            waypointNodeIds: ['node-3'],
            destinationNodeId: 'node-2',
        });
        expect(state.routeResult).toMatchObject({
            kind: 'found',
            nodeIds: ['node-1', 'node-2', 'node-3', 'node-2'],
            segmentIds: ['segment-1', 'segment-2', 'segment-2'],
        });
        expect(state.routeConstructionStatus).toBe('selecting');
        expect(state.network).toBe(acceptedNetwork);
        expect(state.compiledGeometry).toBe(acceptedGeometry);
    });

    it('preserves the previous route when a progressive extension is unreachable', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        commitRoad(editor, { x: 10, z: 0 }, { x: 20, z: 0 });
        commitRoad(editor, { x: 100, z: 0 }, { x: 110, z: 0 });
        editor.selectTool('route');
        editor.selectRouteNode('node-1');
        editor.selectRouteNode('node-2');
        const previousRoute = useRoadEditorStore.getState().routeResult;

        editor.selectRouteNode('node-4');

        const failed = useRoadEditorStore.getState();
        expect(failed.routeSelection).toEqual({
            originNodeId: 'node-1',
            waypointNodeIds: [],
            destinationNodeId: 'node-2',
        });
        expect(failed.routeResult).toBe(previousRoute);
        expect(failed.routeExtensionFailure).toMatchObject({
            kind: 'unreachable',
            originNodeId: 'node-2',
            destinationNodeId: 'node-4',
        });

        editor.selectRouteNode('node-3');
        expect(
            useRoadEditorStore.getState().routeExtensionFailure,
        ).toBeUndefined();
        expect(
            useRoadEditorStore.getState().routeSelection.destinationNodeId,
        ).toBe('node-3');
    });

    it('finishes route construction on ground, ignores later nodes, and restarts after clear', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        commitRoad(editor, { x: 10, z: 0 }, { x: 20, z: 0 });
        editor.selectTool('route');
        editor.selectRouteNode('node-1');
        editor.selectRouteNode('node-3');
        const routeBeforeFinish = useRoadEditorStore.getState().routeResult;

        editor.finishRouteConstruction();
        expect(useRoadEditorStore.getState().routeConstructionStatus).toBe(
            'completed',
        );
        editor.selectRouteNode('node-2');
        expect(useRoadEditorStore.getState().routeResult).toBe(
            routeBeforeFinish,
        );
        expect(
            useRoadEditorStore.getState().routeSelection.destinationNodeId,
        ).toBe('node-3');

        editor.clearRoute();
        expect(useRoadEditorStore.getState().routeConstructionStatus).toBe(
            'selecting',
        );
        editor.selectRouteNode('node-2');
        expect(useRoadEditorStore.getState().routeSelection).toEqual({
            originNodeId: 'node-2',
            waypointNodeIds: [],
        });
    });

    it('keeps route construction active when ground is clicked after only the origin', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        editor.selectTool('route');
        editor.selectRouteNode('node-1');

        editor.finishRouteConstruction();

        const state = useRoadEditorStore.getState();
        expect(state.routeConstructionStatus).toBe('selecting');
        expect(state.routeSelection).toEqual({
            originNodeId: 'node-1',
            waypointNodeIds: [],
        });
        expect(state.routeResult).toBeUndefined();
    });

    it('keeps route state consistent when an accepted road is deleted', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        editor.selectTool('route');
        editor.selectRouteNode('node-1');
        editor.selectRouteNode('node-2');
        editor.setSegmentAvailability('segment-1', false);
        editor.selectRoad('segment-1');
        editor.deleteSelectedRoad();

        const deleted = useRoadEditorStore.getState();
        expect(deleted.unavailableSegmentIds).toEqual([]);
        expect(deleted.routeSelection).toEqual({ waypointNodeIds: [] });
        expect(deleted.routeResult).toBeUndefined();
        expect(deleted.routeConstructionStatus).toBe('selecting');

        editor.undo();
        const restored = useRoadEditorStore.getState();
        expect(restored.unavailableSegmentIds).toEqual([]);
        expect(restored.routeSelection).toEqual({ waypointNodeIds: [] });
        expect(restored.routeResult).toBeUndefined();

        editor.selectRouteNode('node-1');
        editor.selectRouteNode('node-2');
        expect(useRoadEditorStore.getState().routeResult).toMatchObject({
            kind: 'found',
            segmentIds: ['segment-1'],
        });
    });

    it('filters a deleted waypoint while preserving a valid route', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 20, z: 0 });
        commitRoad(editor, { x: 0, z: 0 }, { x: 0, z: 10 });
        editor.selectTool('route');
        editor.selectRouteNode('node-1');
        editor.selectRouteNode('node-3');
        editor.selectRouteNode('node-2');

        expect(useRoadEditorStore.getState().routeSelection).toEqual({
            originNodeId: 'node-1',
            waypointNodeIds: ['node-3'],
            destinationNodeId: 'node-2',
        });

        editor.selectRoad('segment-2');
        editor.deleteSelectedRoad();

        const deleted = useRoadEditorStore.getState();
        expect(deleted.routeSelection).toEqual({
            originNodeId: 'node-1',
            waypointNodeIds: [],
            destinationNodeId: 'node-2',
        });
        expect(deleted.routeResult).toMatchObject({
            kind: 'found',
            segmentIds: ['segment-1'],
        });
        expect(deleted.routeConstructionStatus).toBe('selecting');
    });

    it('preserves a valid origin when the selected destination is deleted', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 20, z: 0 });
        commitRoad(editor, { x: 0, z: 0 }, { x: 0, z: 10 });
        editor.selectTool('route');
        editor.selectRouteNode('node-1');
        editor.selectRouteNode('node-3');

        editor.selectRoad('segment-2');
        editor.deleteSelectedRoad();

        const deleted = useRoadEditorStore.getState();
        expect(deleted.routeSelection).toEqual({
            originNodeId: 'node-1',
            waypointNodeIds: [],
        });
        expect(deleted.routeResult).toBeUndefined();
        expect(deleted.routeConstructionStatus).toBe('selecting');

        editor.selectRouteNode('node-2');
        expect(useRoadEditorStore.getState().routeResult).toMatchObject({
            kind: 'found',
            segmentIds: ['segment-1'],
        });
    });

    it('cancels preview without deleting accepted roads', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.beginConstruction({ x: 5, z: 0 });
        editor.updatePreview({ x: 5, z: 8 });
        editor.cancelConstruction();

        const state = useRoadEditorStore.getState();
        expect(Object.keys(state.network.segments)).toHaveLength(1);
        expect(state.compiledGeometry).toBeDefined();
        expect(state.constructionStart).toBeUndefined();
    });

    it('cancels a preview without changing accepted geometry or history', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });

        const accepted = useRoadEditorStore.getState();
        const acceptedNetwork = accepted.network;
        const acceptedGeometry = accepted.compiledGeometry;
        const acceptedPast = accepted.past;

        editor.beginConstruction({ x: 10, z: 0 });
        editor.updatePreview({ x: 10, z: 10 });
        editor.cancelConstruction();

        const cancelled = useRoadEditorStore.getState();
        expect(cancelled.network).toBe(acceptedNetwork);
        expect(cancelled.compiledGeometry).toBe(acceptedGeometry);
        expect(cancelled.past).toBe(acceptedPast);
        expect(cancelled.constructionStart).toBeUndefined();
        expect(cancelled.previewEnd).toBeUndefined();

        editor.beginConstruction({ x: 10, z: 0 });
        editor.commitConstruction({ x: 10, z: 10 });
        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toHaveLength(2);
    });

    it('keeps rejected candidate diagnostics after pointer movement', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 0, z: 0 });
        editor.updatePreview({ x: 4, z: 0 });

        const state = useRoadEditorStore.getState();
        expect(state.lastAttempt?.status).toBe('rejected');
        expect(state.lastAttempt?.diagnostics[0]?.code).toBe(
            'ZERO_LENGTH_SEGMENT',
        );
        expect(state.previewEnd).toEqual({ x: 4, z: 0 });
        expect(state.network.segments).toEqual({});
        expect(state.lastRejectedCandidate).toBeDefined();
    });

    it('rejects duplicate construction atomically after an accepted road', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        const acceptedState = useRoadEditorStore.getState();
        const acceptedNetwork = acceptedState.network;
        const acceptedGeometry = acceptedState.compiledGeometry;
        expect(acceptedGeometry).toBeDefined();
        if (acceptedGeometry === undefined) {
            return;
        }
        const acceptedMarkings = calculateRoadLaneMarkings(
            acceptedNetwork,
            acceptedGeometry,
        );

        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });

        const state = useRoadEditorStore.getState();
        expect(state.network).toBe(acceptedNetwork);
        expect(state.compiledGeometry).toBe(acceptedGeometry);
        expect(
            calculateRoadLaneMarkings(state.network, acceptedGeometry),
        ).toEqual(acceptedMarkings);
        expect(state.lastAttempt?.diagnostics[0]?.code).toBe(
            'DUPLICATE_SEGMENT',
        );
    });

    it('changes the selected profile while preserving source identity', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.selectTool('select');
        editor.selectRoad('segment-1');
        const localGeometry = useRoadEditorStore.getState().compiledGeometry;

        editor.changeSelectedProfile('wide');

        const state = useRoadEditorStore.getState();
        expect(state.selectedSegmentId).toBe('segment-1');
        expect(state.network.segments['segment-1']?.profileId).toBe('wide');
        expect(state.network.profiles.wide?.width).toBe(4);
        expect(state.compiledGeometry).not.toBe(localGeometry);

        editor.changeSelectedProfile('local');
        expect(
            useRoadEditorStore.getState().network.segments['segment-1']
                ?.profileId,
        ).toBe('local');
    });

    it('deletes the final road and publishes a valid empty network', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.selectTool('select');
        editor.selectRoad('segment-1');
        editor.deleteSelectedRoad();

        const state = useRoadEditorStore.getState();
        expect(state.network.nodes).toEqual({});
        expect(state.network.segments).toEqual({});
        expect(state.compiledGeometry?.triangles).toEqual([]);
        expect(state.selectedSegmentId).toBeUndefined();
        expect(state.lastAttempt?.operation).toBe('delete');
        expect(state.lastAttempt?.status).toBe('valid');
    });

    it('deletes one crossing source road without deleting the other', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: -10, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.beginConstruction({ x: 0, z: -10 });
        editor.commitConstruction({ x: 0, z: 10 });
        editor.selectTool('select');
        editor.selectRoad('segment-1');
        editor.deleteSelectedRoad();

        const state = useRoadEditorStore.getState();
        expect(state.network.segments['segment-1']).toBeUndefined();
        expect(state.network.segments['segment-2']).toBeDefined();
        expect(state.compiledGeometry?.junctions).toEqual([]);
    });

    it('rejects an invalid profile edit atomically and keeps selection', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.selectTool('select');
        editor.selectRoad('segment-1');
        const acceptedNetwork = useRoadEditorStore.getState().network;
        const acceptedGeometry = useRoadEditorStore.getState().compiledGeometry;
        const acceptedHistory = getRoadEditorSnapshot().history;

        editor.changeSelectedProfile('missing');

        const state = useRoadEditorStore.getState();
        expect(state.network).toBe(acceptedNetwork);
        expect(state.compiledGeometry).toBe(acceptedGeometry);
        expect(state.selectedSegmentId).toBe('segment-1');
        expect(state.lastAttempt?.operation).toBe('change-profile');
        expect(state.lastAttempt?.diagnostics[0]?.code).toBe('UNKNOWN_PROFILE');
        expect(state.lastRejectedCandidate).toBeDefined();
        expect(getRoadEditorSnapshot().history).toEqual(acceptedHistory);
    });

    it('clears unfinished construction when switching to Select', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.selectTool('select');

        const state = useRoadEditorStore.getState();
        expect(state.constructionStart).toBeUndefined();
        expect(state.previewEnd).toBeUndefined();
        expect(state.activeTool).toBe('select');
    });

    it('cancels construction before clearing selection on Escape', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.selectRoad('future-segment');
        editor.handleEscape();

        expect(useRoadEditorStore.getState().constructionStart).toBeUndefined();
        expect(useRoadEditorStore.getState().selectedSegmentId).toBe(
            'future-segment',
        );

        editor.handleEscape();
        expect(useRoadEditorStore.getState().selectedSegmentId).toBeUndefined();
    });

    it('undoes and redoes construction with exact IDs and geometry', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        const accepted = getRoadEditorSnapshot();
        const acceptedState = useRoadEditorStore.getState();
        expect(accepted.lastSuccessfulOperation).toBe('construction');
        expect(acceptedState.compiledGeometry).toBeDefined();
        if (acceptedState.compiledGeometry === undefined) {
            return;
        }
        const acceptedMarkings = calculateRoadLaneMarkings(
            acceptedState.network,
            acceptedState.compiledGeometry,
        );

        editor.undo();
        const undoneState = useRoadEditorStore.getState();
        expect(undoneState.network.segments).toEqual({});
        expect(undoneState.compiledGeometry?.triangles).toEqual([]);
        expect(
            undoneState.compiledGeometry === undefined
                ? []
                : calculateRoadLaneMarkings(
                      undoneState.network,
                      undoneState.compiledGeometry,
                  ),
        ).toEqual([]);
        expect(getRoadEditorSnapshot().history).toMatchObject({
            canUndo: false,
            canRedo: true,
            pastDepth: 0,
            futureDepth: 1,
        });

        editor.redo();
        const restored = getRoadEditorSnapshot();
        expect(restored.acceptedSegmentIds).toEqual(
            accepted.acceptedSegmentIds,
        );
        expect(restored.acceptedNodeIds).toEqual(accepted.acceptedNodeIds);
        expect(restored.acceptedCompiled).toEqual(accepted.acceptedCompiled);
        const redoneState = useRoadEditorStore.getState();
        expect(redoneState.network).toEqual(acceptedState.network);
        expect(redoneState.compiledGeometry).toEqual(
            acceptedState.compiledGeometry,
        );
        expect(
            redoneState.compiledGeometry === undefined
                ? []
                : calculateRoadLaneMarkings(
                      redoneState.network,
                      redoneState.compiledGeometry,
                  ),
        ).toEqual(acceptedMarkings);
    });

    it('undoes only the latest construction in a crossing and redoes its junction', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: -10, z: 0 }, { x: 10, z: 0 });
        commitRoad(editor, { x: 0, z: -10 }, { x: 0, z: 10 });

        editor.undo();
        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toEqual(['segment-1']);
        expect(
            useRoadEditorStore.getState().compiledGeometry?.junctions,
        ).toEqual([]);

        editor.redo();
        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toEqual(['segment-1', 'segment-2']);
        expect(
            useRoadEditorStore.getState().compiledGeometry?.junctions,
        ).toHaveLength(1);
    });

    it('undoes and redoes deletion of one crossing source road', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: -10, z: 0 }, { x: 10, z: 0 });
        commitRoad(editor, { x: 0, z: -10 }, { x: 0, z: 10 });
        const beforeDelete = useRoadEditorStore.getState();
        expect(beforeDelete.compiledGeometry).toBeDefined();
        if (beforeDelete.compiledGeometry === undefined) {
            return;
        }
        const beforeDeleteMarkings = calculateRoadLaneMarkings(
            beforeDelete.network,
            beforeDelete.compiledGeometry,
        );
        editor.selectTool('select');
        editor.selectRoad('segment-1');
        editor.deleteSelectedRoad();
        const afterDelete = useRoadEditorStore.getState();
        expect(afterDelete.compiledGeometry).toBeDefined();
        if (afterDelete.compiledGeometry === undefined) {
            return;
        }
        const afterDeleteMarkings = calculateRoadLaneMarkings(
            afterDelete.network,
            afterDelete.compiledGeometry,
        );

        editor.undo();
        const undone = useRoadEditorStore.getState();
        expect(undone.network.segments['segment-1']).toBeDefined();
        expect(undone.compiledGeometry?.junctions).toHaveLength(1);
        expect(
            undone.compiledGeometry === undefined
                ? []
                : calculateRoadLaneMarkings(
                      undone.network,
                      undone.compiledGeometry,
                  ),
        ).toEqual(beforeDeleteMarkings);

        editor.redo();
        const redone = useRoadEditorStore.getState();
        expect(redone.network.segments['segment-1']).toBeUndefined();
        expect(redone.compiledGeometry?.junctions).toHaveLength(0);
        expect(
            redone.compiledGeometry === undefined
                ? []
                : calculateRoadLaneMarkings(
                      redone.network,
                      redone.compiledGeometry,
                  ),
        ).toEqual(afterDeleteMarkings);
    });

    it('restores and re-removes the final road without stale selection', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        editor.selectTool('select');
        editor.selectRoad('segment-1');
        editor.deleteSelectedRoad();

        editor.undo();
        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toEqual(['segment-1']);
        expect(useRoadEditorStore.getState().selectedSegmentId).toBeUndefined();

        editor.redo();
        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toEqual([]);
        expect(
            useRoadEditorStore.getState().compiledGeometry?.triangles,
        ).toEqual([]);
    });

    it('undoes and redoes a profile change while preserving source identity', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        editor.selectTool('select');
        editor.selectRoad('segment-1');
        const localState = useRoadEditorStore.getState();
        expect(localState.compiledGeometry).toBeDefined();
        if (localState.compiledGeometry === undefined) {
            return;
        }
        const localMarkings = calculateRoadLaneMarkings(
            localState.network,
            localState.compiledGeometry,
        );
        editor.changeSelectedProfile('wide');
        expect(getRoadEditorSnapshot().lastSuccessfulOperation).toBe(
            'change-profile',
        );
        expect(
            useRoadEditorStore.getState().network.segments['segment-1']
                ?.profileId,
        ).toBe('wide');
        const wideState = useRoadEditorStore.getState();
        expect(wideState.compiledGeometry).toBeDefined();
        if (wideState.compiledGeometry === undefined) {
            return;
        }
        const wideMarkings = calculateRoadLaneMarkings(
            wideState.network,
            wideState.compiledGeometry,
        );

        editor.undo();
        const undone = useRoadEditorStore.getState();
        expect(undone.network.segments['segment-1']?.profileId).toBe('local');
        expect(undone.selectedSegmentId).toBe('segment-1');
        expect(undone.compiledGeometry).toBeDefined();
        if (undone.compiledGeometry !== undefined) {
            expect(
                calculateRoadLaneMarkings(
                    undone.network,
                    undone.compiledGeometry,
                ),
            ).toEqual(localMarkings);
        }

        editor.redo();
        const redone = useRoadEditorStore.getState();
        expect(redone.network.segments['segment-1']?.profileId).toBe('wide');
        expect(redone.compiledGeometry).toBeDefined();
        if (redone.compiledGeometry !== undefined) {
            expect(
                calculateRoadLaneMarkings(
                    redone.network,
                    redone.compiledGeometry,
                ),
            ).toEqual(wideMarkings);
        }
        const compiled = getRoadEditorSnapshot().acceptedCompiled;
        expect(compiled.status).toBe('valid');
        if (compiled.status === 'valid') {
            expect(compiled.area).toBeCloseTo(40);
        }
    });

    it('traverses mixed construction, profile, and deletion edits', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: -10, z: 0 }, { x: 10, z: 0 });
        commitRoad(editor, { x: 0, z: -10 }, { x: 0, z: 10 });
        editor.selectTool('select');
        editor.selectRoad('segment-1');
        editor.changeSelectedProfile('wide');
        editor.selectRoad('segment-2');
        editor.deleteSelectedRoad();

        editor.undo();
        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toEqual(['segment-1', 'segment-2']);
        expect(
            useRoadEditorStore.getState().network.segments['segment-1']
                ?.profileId,
        ).toBe('wide');
        editor.undo();
        expect(
            useRoadEditorStore.getState().network.segments['segment-1']
                ?.profileId,
        ).toBe('local');
        editor.undo();
        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toEqual(['segment-1']);

        editor.redo();
        editor.redo();
        editor.redo();
        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toEqual(['segment-1']);
        expect(
            useRoadEditorStore.getState().network.segments['segment-1']
                ?.profileId,
        ).toBe('wide');
        expect(getRoadEditorSnapshot().history.canRedo).toBe(false);
    });

    it('clears the redo branch only after a new successful edit', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        editor.undo();
        editor.selectRoad('segment-1');
        editor.deleteSelectedRoad();
        expect(getRoadEditorSnapshot().history.futureDepth).toBe(1);

        editor.selectTool('road');
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 0, z: 0 });
        expect(getRoadEditorSnapshot().history.futureDepth).toBe(1);
        expect(getRoadEditorSnapshot().history.pastDepth).toBe(0);

        editor.commitConstruction({ x: 10, z: 0 });
        expect(getRoadEditorSnapshot().history).toMatchObject({
            canRedo: false,
            pastDepth: 1,
        });
    });

    it('does not create history for a no-op profile change after undo', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        editor.selectTool('select');
        editor.selectRoad('segment-1');
        editor.changeSelectedProfile('wide');
        editor.undo();
        const before = getRoadEditorSnapshot().history;

        editor.changeSelectedProfile('local');

        expect(getRoadEditorSnapshot().history).toEqual(before);
    });

    it('keeps preview, selection, and cancellation outside history', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        const before = getRoadEditorSnapshot().history;
        editor.beginConstruction({ x: 4, z: 4 });
        editor.updatePreview({ x: 8, z: 4 });
        editor.selectRoad('segment-1');
        editor.cancelConstruction();
        editor.selectTool('select');

        expect(getRoadEditorSnapshot().history).toEqual(before);
    });

    it('bounds history and leaves the oldest retained state predictable', () => {
        const editor = useRoadEditorStore.getState();
        for (let index = 0; index < 51; index += 1) {
            commitRoad(editor, { x: 0, z: index * 3 }, { x: 10, z: index * 3 });
        }

        expect(getRoadEditorSnapshot().history).toMatchObject({
            pastDepth: 50,
            futureDepth: 0,
            capacity: 50,
        });
        for (let index = 0; index < 50; index += 1) {
            editor.undo();
        }
        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toHaveLength(1);
        expect(getRoadEditorSnapshot().history.canUndo).toBe(false);
    });

    it('leaves accepted state and history pointers unchanged when restore fails', () => {
        const editor = useRoadEditorStore.getState();
        commitRoad(editor, { x: 0, z: 0 }, { x: 10, z: 0 });
        const state = useRoadEditorStore.getState();
        const invalidTarget = {
            ...state.past[0],
            network: {
                ...state.past[0]!.network,
                segments: {
                    invalid: {
                        id: 'invalid',
                        startNodeId: 'missing',
                        endNodeId: 'missing-end',
                        profileId: 'local',
                    },
                },
            },
        };
        useRoadEditorStore.setState({ past: [invalidTarget] });
        const before = useRoadEditorStore.getState();

        editor.undo();

        const after = useRoadEditorStore.getState();
        expect(after.network).toBe(before.network);
        expect(after.compiledGeometry).toBe(before.compiledGeometry);
        expect(after.past).toBe(before.past);
        expect(after.lastHistoryFailure?.command).toBe('undo');
        expect(after.lastHistoryFailure?.diagnostics[0]?.code).toBe(
            'UNKNOWN_NODE',
        );
    });
});

function commitRoad(
    editor: ReturnType<typeof useRoadEditorStore.getState>,
    start: { readonly x: number; readonly z: number },
    end: { readonly x: number; readonly z: number },
): void {
    editor.beginConstruction(start);
    editor.commitConstruction(end);
}
