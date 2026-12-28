import { beforeEach, describe, expect, it } from 'vitest';
import {
    createRoadNetwork,
    insertRoadSegment,
    type RoadNetwork,
    type InsertRoadSegmentResult,
    type RoadNode,
} from '#/roads/network';
import { DEFAULT_MAP_SETTINGS } from '#/config/regions/regionConfig';
import {
    MAXIMUM_HISTORY_ENTRIES,
    useRoadEditorStore,
    type MapSnapshot,
    type RoadEditorState,
} from '#/state/roadEditorStore';
import type { RoadPoint, RoadPreviewValidation } from '#/roads/model';

describe('useRoadEditorStore', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            mapSettings: DEFAULT_MAP_SETTINGS,
            network: createRoadNetwork(),
            undoStack: [],
            redoStack: [],
            draft: null,
            isRoadToolActive: false,
            isRoadRemovalToolActive: false,
            trafficSignEditMode: null,
            hoveredTrafficSignApproach: null,
            crosswalkEditMode: null,
            hoveredCrosswalkApproach: null,
            isRoadMagnetEnabled: true,
            isAngleSnapEnabled: true,
            selectedRoadShape: 'straight',
            selectedRoadProfile: 'two-lane',
            hoveredRoadConnection: null,
            hoveredRoadSegment: null,
        });
    });

    it('keeps map-level regional settings outside the road network', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        expect(roadEditor.mapSettings).toBe(DEFAULT_MAP_SETTINGS);
        expect(roadEditor.network).not.toHaveProperty('regionId');
    });

    it('starts a straight road draft with the first click', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });

        expect(useRoadEditorStore.getState().draft).toEqual({
            points: [{ x: 0, z: 0 }],
            profile: 'two-lane',
            startNodeId: null,
            previewPoint: null,
        });
        expect(useRoadEditorStore.getState().network.segments).toEqual([]);
    });

    it('commits exactly one network segment on the second click', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.updateRoadPreview({ x: 5, z: 0 });
        const previewPoint: RoadPoint | null | undefined =
            useRoadEditorStore.getState().draft?.previewPoint;
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().network.nodes).toHaveLength(2);
        expect(useRoadEditorStore.getState().network.segments).toHaveLength(1);
        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(
            useRoadEditorStore
                .getState()
                .network.nodes.map((node) => node.point),
        ).toEqual([{ x: 0, z: 0 }, previewPoint]);
    });

    it('drops the oldest Undo snapshots beyond the history limit', () => {
        const marker: MapSnapshot = {
            depots: [],
            network: createRoadNetwork(),
            scenery: [],
        };
        const fullStack: readonly MapSnapshot[] = Array.from(
            { length: MAXIMUM_HISTORY_ENTRIES },
            () => marker,
        );

        useRoadEditorStore.setState({ undoStack: fullStack });

        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        const { undoStack } = useRoadEditorStore.getState();

        expect(undoStack).toHaveLength(MAXIMUM_HISTORY_ENTRIES);
        expect(undoStack.at(-1)).not.toBe(marker);
        expect(undoStack.at(-2)).toBe(marker);
    });

    it('undoes and redoes committed road actions in order', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 15, z: 0 });

        const networkAfterThreeRoads: RoadNetwork =
            useRoadEditorStore.getState().network;
        expect(networkAfterThreeRoads.segments).toHaveLength(3);

        roadEditor.undo();
        expect(useRoadEditorStore.getState().network.segments).toHaveLength(2);
        roadEditor.undo();
        expect(useRoadEditorStore.getState().network.segments).toHaveLength(1);

        roadEditor.redo();
        expect(useRoadEditorStore.getState().network.segments).toHaveLength(2);
        roadEditor.redo();
        expect(useRoadEditorStore.getState().network).toEqual(
            networkAfterThreeRoads,
        );
    });

    it('undoes and redoes road removal with its connections', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 20, z: 0 });

        const networkBeforeRemoval: RoadNetwork =
            useRoadEditorStore.getState().network;
        roadEditor.selectRoadRemovalTool();
        roadEditor.removeRoadAtPoint({ x: 12, z: 0 });
        const networkAfterRemoval: RoadNetwork =
            useRoadEditorStore.getState().network;

        roadEditor.undo();
        expect(useRoadEditorStore.getState().network).toEqual(
            networkBeforeRemoval,
        );
        roadEditor.redo();
        expect(useRoadEditorStore.getState().network).toEqual(
            networkAfterRemoval,
        );
    });

    it.each(['undo', 'redo'] as const)(
        'clears picked-up persisted marking selections on %s',
        (action) => {
            const roadEditor: RoadEditorState = useRoadEditorStore.getState();
            roadEditor.activateRoadTool();
            roadEditor.placeRoadPoint({ x: 0, z: 0 });
            roadEditor.placeRoadPoint({ x: 5, z: 0 });
            if (action === 'redo') {
                roadEditor.undo();
            }
            useRoadEditorStore.setState({
                crosswalkEditMode: 'move-crosswalk',
                selectedSegmentCrosswalkId: 'segment-crosswalk:stale',
                selectedPavementWordId: 'pavement-word:stale',
            });

            roadEditor[action]();

            const state: RoadEditorState = useRoadEditorStore.getState();
            expect(state.crosswalkEditMode).toBe('move-crosswalk');
            expect(state.selectedSegmentCrosswalkId).toBeNull();
            expect(state.selectedPavementWordId).toBeNull();
            expect(state.hoveredPavementWord).toBeNull();
            expect(state.hoveredTrafficSignApproach).toBeNull();
        },
    );

    it('stops pavement-word editing when the network is replaced', () => {
        useRoadEditorStore.setState({
            pavementWordEditMode: { action: 'move', templateId: 'STOP' },
            selectedPavementWordId: 'pavement-word:stale',
        });

        useRoadEditorStore.getState().replaceNetwork(createRoadNetwork());

        const state: RoadEditorState = useRoadEditorStore.getState();
        expect(state.pavementWordEditMode).toBeNull();
        expect(state.selectedPavementWordId).toBeNull();
    });

    it('clears redo history after a new road action', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.undo();
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 15, z: 0 });
        roadEditor.redo();

        expect(useRoadEditorStore.getState().network.segments).toHaveLength(1);
        expect(useRoadEditorStore.getState().network.nodes).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ point: { x: 10, z: 0 } }),
                expect.objectContaining({ point: { x: 15, z: 0 } }),
            ]),
        );
    });

    it('snaps a straight road parallel to a nearby road', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 0, z: 2 });
        roadEditor.updateRoadPreview({ x: 10, z: 2.5 });

        expect(
            useRoadEditorStore.getState().draft?.previewPoint?.z,
        ).toBeCloseTo(2);
        expect(useRoadEditorStore.getState().draft?.magnetAngle).toBeCloseTo(0);
        expect(useRoadEditorStore.getState().draft?.magnetPoint).toEqual({
            x: 10,
            z: 0,
        });
    });

    it('snaps a straight road perpendicular to a nearby road and keeps the lock', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: -6 });
        roadEditor.updateRoadPreview({ x: 5.4, z: -2 });

        const draft = useRoadEditorStore.getState().draft;

        expect(draft?.previewPoint?.x).toBeCloseTo(5);
        expect(draft?.previewPoint?.z).toBeCloseTo(-6 + Math.hypot(0.4, 4), 0);
        expect(Math.abs(Math.sin(draft?.magnetAngle ?? 0))).toBeCloseTo(1);
        expect(draft?.magnetReferenceAngle).toBeCloseTo(0);

        // The lock holds while the pointer stays within the release angle.
        roadEditor.updateRoadPreview({ x: 5.6, z: -2 });

        expect(
            useRoadEditorStore.getState().draft?.previewPoint?.x,
        ).toBeCloseTo(5);
    });

    it('releases the magnet when the pointer is far to the side of a long road', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: -20 });
        roadEditor.updateRoadPreview({ x: 5.4, z: -2 });
        roadEditor.updateRoadPreview({ x: 7.5, z: -10 });

        // About 2.5 m to the side, but only 7 degrees off the locked line.
        expect(useRoadEditorStore.getState().draft?.previewPoint).toEqual({
            x: 7.5,
            z: -10,
        });
    });

    it('does not snap perpendicular when the road magnet is disabled', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.setRoadMagnetEnabled(false);
        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: -6 });
        roadEditor.updateRoadPreview({ x: 5.4, z: -2 });

        expect(useRoadEditorStore.getState().draft?.previewPoint).toEqual({
            x: 5.4,
            z: -2,
        });
    });

    it('does not use the road magnet when it is disabled', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.setRoadMagnetEnabled(false);
        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 0, z: 2 });
        roadEditor.updateRoadPreview({ x: 10, z: 2.5 });

        expect(useRoadEditorStore.getState().draft?.previewPoint).toEqual({
            x: 10,
            z: 2.5,
        });
        expect(
            useRoadEditorStore.getState().draft?.magnetAngle,
        ).toBeUndefined();
        expect(
            useRoadEditorStore.getState().draft?.magnetProfile,
        ).toBeUndefined();
    });

    it('snaps a curved road endpoint parallel to a nearby road', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.selectRoadShape('curved');
        roadEditor.placeRoadPoint({ x: 0, z: 2 });
        roadEditor.placeRoadPoint({ x: 5, z: 3 });
        roadEditor.updateRoadPreview({ x: 10, z: 2.5 });

        expect(
            useRoadEditorStore.getState().draft?.previewPoint?.z,
        ).toBeCloseTo(3);
        expect(
            useRoadEditorStore.getState().draft?.magnetAngle,
        ).toBeUndefined();
    });

    it('uses the reference road profile for the magnet marker position', () => {
        const roadResult: InsertRoadSegmentResult = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: 0, z: 0 },
            null,
            { x: 10, z: 0 },
            'four-lane',
        );
        if (!roadResult.success) {
            throw new Error('Failed to create magnet profile fixture.');
        }

        useRoadEditorStore.setState({
            network: roadResult.network,
            selectedRoadShape: 'curved',
            selectedRoadProfile: 'two-lane',
        });
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 1.5 });
        roadEditor.updateRoadPreview({ x: 5, z: 1.6 });

        expect(useRoadEditorStore.getState().draft?.magnetProfile).toBe(
            'four-lane',
        );
    });

    it('uses the curved control point road before the start-road fallback', () => {
        const sourceRoad: InsertRoadSegmentResult = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: -10, z: 0 },
            null,
            { x: 10, z: 0 },
            'two-lane',
        );
        const networkResult: InsertRoadSegmentResult = insertRoadSegment(
            sourceRoad.success ? sourceRoad.network : createRoadNetwork(),
            null,
            { x: 0, z: 5 },
            null,
            { x: 0, z: 15 },
            'one-way-one-lane',
        );
        if (!networkResult.success) {
            throw new Error('Failed to create curved magnet fixture.');
        }

        useRoadEditorStore.setState({
            network: networkResult.network,
            selectedRoadShape: 'curved',
            selectedRoadProfile: 'two-lane',
        });
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 1.5 });
        roadEditor.updateRoadPreview({ x: 0.4, z: 6 });

        expect(useRoadEditorStore.getState().draft?.magnetAngle).toBeCloseTo(
            Math.PI / 2,
        );
        expect(useRoadEditorStore.getState().draft?.magnetProfile).toBe(
            'one-way-one-lane',
        );
        expect(useRoadEditorStore.getState().draft?.magnetSide).toBe('right');
    });

    it('keeps a curve control point in the opposite magnetic direction', () => {
        const referenceRoad: InsertRoadSegmentResult = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: 0, z: 0 },
            null,
            { x: 10, z: 0 },
            'one-way-two-lane',
        );
        if (!referenceRoad.success) {
            throw new Error('Failed to create one-way curve magnet fixture.');
        }

        useRoadEditorStore.setState({
            network: referenceRoad.network,
            selectedRoadShape: 'curved',
        });
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.updateRoadPreview({ x: 2, z: 0 });
        roadEditor.updateRoadPreview({ x: 1, z: 0 });

        expect(
            useRoadEditorStore.getState().draft?.previewPoint?.x,
        ).toBeCloseTo(1);
        expect(
            useRoadEditorStore.getState().draft?.previewPoint?.z,
        ).toBeCloseTo(0);
        expect(useRoadEditorStore.getState().draft?.magnetAngle).toBeCloseTo(
            Math.PI,
        );
    });

    it('keeps a curve control point in either two-way reference direction', () => {
        const referenceRoad: InsertRoadSegmentResult = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: 0, z: 0 },
            null,
            { x: 10, z: 0 },
            'two-lane',
        );
        if (!referenceRoad.success) {
            throw new Error('Failed to create two-way curve magnet fixture.');
        }

        useRoadEditorStore.setState({
            network: referenceRoad.network,
            selectedRoadShape: 'curved',
        });
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.updateRoadPreview({ x: 2, z: 0 });

        expect(
            useRoadEditorStore.getState().draft?.previewPoint?.x,
        ).toBeCloseTo(2);
        expect(
            useRoadEditorStore.getState().draft?.previewPoint?.z,
        ).toBeCloseTo(0);
    });

    it('uses a curved road start as the magnet reference for a distant endpoint', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.selectRoadShape('curved');
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 13, z: 0.4 });
        roadEditor.updateRoadPreview({ x: 18, z: 3 });

        expect(useRoadEditorStore.getState().draft?.points[1].z).toBeCloseTo(0);
        expect(useRoadEditorStore.getState().draft?.previewPoint).toEqual({
            x: 18,
            z: 3,
        });
        expect(
            useRoadEditorStore.getState().draft?.magnetAngle,
        ).toBeUndefined();
    });

    it('previews and builds an intersection between one-way two-lane roads', () => {
        const baseRoad: InsertRoadSegmentResult = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: -20, z: 0 },
            null,
            { x: 20, z: 0 },
            'one-way-two-lane',
        );
        if (!baseRoad.success)
            throw new Error('Failed to create road fixture.');
        useRoadEditorStore.setState({
            network: baseRoad.network,
            selectedRoadProfile: 'one-way-two-lane',
            selectedRoadShape: 'straight',
            isRoadMagnetEnabled: false,
        });
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();
        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: -20 });
        roadEditor.updateRoadPreview({ x: 0, z: 20 });

        expect(useRoadEditorStore.getState().draft?.previewValidation).toEqual({
            isValid: true,
        });
        roadEditor.placeRoadPoint({ x: 0, z: 20 });
        expect(useRoadEditorStore.getState().network.segments).toHaveLength(4);
    });

    it('shows an invalid preview and blocks a curve on the same road segment', () => {
        const baseRoad: InsertRoadSegmentResult = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: -10, z: 0 },
            null,
            { x: 10, z: 0 },
        );
        if (!baseRoad.success) {
            throw new Error(
                'Failed to create same-segment validation fixture.',
            );
        }

        useRoadEditorStore.setState({
            network: baseRoad.network,
            selectedRoadShape: 'curved',
        });
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: -5, z: 0 });
        roadEditor.placeRoadPoint({ x: 0, z: 8 });
        roadEditor.updateRoadPreview({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().draft?.previewValidation).toEqual({
            isValid: false,
            reason: 'same-road-segment',
        });

        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().network).toEqual(baseRoad.network);
        expect(useRoadEditorStore.getState().draft).not.toBeNull();
    });

    it('moves the preview without validation when validation is skipped', () => {
        const baseRoad: InsertRoadSegmentResult = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: -10, z: 0 },
            null,
            { x: 10, z: 0 },
        );
        if (!baseRoad.success) {
            throw new Error('Failed to create preview validation fixture.');
        }

        useRoadEditorStore.setState({
            network: baseRoad.network,
            selectedRoadShape: 'curved',
        });
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: -5, z: 0 });
        roadEditor.placeRoadPoint({ x: 0, z: 8 });
        roadEditor.updateRoadPreview({ x: 5, z: 0 });
        const invalidValidation: RoadPreviewValidation | undefined =
            useRoadEditorStore.getState().draft?.previewValidation;

        expect(invalidValidation).toEqual({
            isValid: false,
            reason: 'same-road-segment',
        });

        roadEditor.updateRoadPreview({ x: 6, z: 12 }, false);

        expect(useRoadEditorStore.getState().draft?.previewPoint).toEqual({
            x: 6,
            z: 12,
        });
        expect(useRoadEditorStore.getState().draft?.previewValidation).toBe(
            invalidValidation,
        );

        roadEditor.updateRoadPreview({ x: 6, z: 12 });

        expect(useRoadEditorStore.getState().draft?.previewValidation).toEqual({
            isValid: true,
        });
    });

    it('does not reuse the curved start magnet for a different final approach', () => {
        const sourceRoad: InsertRoadSegmentResult = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: 0, z: 0 },
            null,
            { x: 10, z: 0 },
            'two-lane',
        );
        const networkResult: InsertRoadSegmentResult = insertRoadSegment(
            sourceRoad.success ? sourceRoad.network : createRoadNetwork(),
            null,
            { x: 8, z: 14 },
            null,
            { x: 9.736481776669303, z: 23.84807753012208 },
            'one-way-one-lane',
        );
        if (!networkResult.success) {
            throw new Error('Failed to create magnet regression fixture.');
        }

        useRoadEditorStore.setState({
            network: networkResult.network,
            selectedRoadShape: 'curved',
            selectedRoadProfile: 'two-lane',
        });
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 2 });
        roadEditor.updateRoadPreview({ x: 5, z: 2.4 });
        roadEditor.placeRoadPoint({ x: 5, z: 2.4 });
        const controlPoint: RoadPoint | undefined = useRoadEditorStore
            .getState()
            .draft?.points.at(-1);
        expect(controlPoint).toBeDefined();
        if (controlPoint === undefined) {
            return;
        }
        const finalPointer: { x: number; z: number } = { x: 6.59, z: 15.26 };
        const finalDistance: number = Math.hypot(
            finalPointer.x - controlPoint.x,
            finalPointer.z - controlPoint.z,
        );
        roadEditor.updateRoadPreview(finalPointer);

        expect(
            useRoadEditorStore.getState().draft?.previewPoint?.x,
        ).toBeCloseTo(
            controlPoint.x + Math.cos((80 * Math.PI) / 180) * finalDistance,
        );
        expect(
            useRoadEditorStore.getState().draft?.previewPoint?.z,
        ).toBeCloseTo(
            controlPoint.z + Math.sin((80 * Math.PI) / 180) * finalDistance,
        );
        expect(
            useRoadEditorStore.getState().draft?.magnetAngle,
        ).toBeUndefined();
    });

    it('keeps a magnetic direction after the pointer leaves the nearby road', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 0, z: 2 });
        roadEditor.updateRoadPreview({ x: 10, z: 2.5 });
        roadEditor.updateRoadPreview({ x: 30, z: 2 });

        expect(useRoadEditorStore.getState().draft?.previewPoint).toEqual({
            x: 30,
            z: 2,
        });
        expect(useRoadEditorStore.getState().draft?.magnetPoint).toEqual({
            x: 10,
            z: 0,
        });
    });

    it('releases the magnetic direction after a deliberate angle change', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.placeRoadPoint({ x: 0, z: 2 });
        roadEditor.updateRoadPreview({ x: 10, z: 2.5 });
        roadEditor.updateRoadPreview({ x: 10, z: 6 });

        expect(useRoadEditorStore.getState().draft?.previewPoint).toEqual({
            x: 10,
            z: 6,
        });
        expect(
            useRoadEditorStore.getState().draft?.magnetAngle,
        ).toBeUndefined();
        expect(useRoadEditorStore.getState().draft?.magnetPoint).toEqual({
            x: 10,
            z: 0,
        });
        expect(
            useRoadEditorStore.getState().draft?.magnetReferenceAngle,
        ).toBeCloseTo(0);

        roadEditor.updateRoadPreview({ x: 30, z: 2 });

        expect(useRoadEditorStore.getState().draft?.previewPoint).toEqual({
            x: 30,
            z: 2,
        });
        expect(useRoadEditorStore.getState().draft?.magnetAngle).toBeCloseTo(0);
    });

    it('keeps the straight tool active after committing a road', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });

    it('starts a new one-segment draft on the third click', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });

        expect(useRoadEditorStore.getState().network.segments).toHaveLength(1);
        expect(useRoadEditorStore.getState().draft?.points).toEqual([
            { x: 10, z: 0 },
        ]);
    });

    it('reuses a selected endpoint node when continuing a road', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        const endpointNodeId: string =
            useRoadEditorStore.getState().network.nodes[1].id;
        roadEditor.placeRoadPoint({ x: 5, z: 0 }, endpointNodeId);
        roadEditor.placeRoadPoint({ x: 10, z: 0 });

        expect(useRoadEditorStore.getState().network.nodes).toHaveLength(3);
        expect(
            useRoadEditorStore.getState().network.segments[1].startNodeId,
        ).toBe(endpointNodeId);
    });

    it('creates a connected intersection when a new road crosses a segment', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: -5, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.finishRoadWithoutPreviewSection();
        roadEditor.placeRoadPoint({ x: 0, z: -5 });
        roadEditor.placeRoadPoint({ x: 0, z: 5 });

        expect(useRoadEditorStore.getState().network.nodes).toHaveLength(5);
        expect(useRoadEditorStore.getState().network.segments).toHaveLength(4);
    });

    it('cancels only the unfinished straight draft on a short right click', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.updateRoadPreview({ x: 5, z: 0 });
        roadEditor.finishRoadWithoutPreviewSection();

        expect(useRoadEditorStore.getState().network.segments).toEqual([]);
        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });

    it('deactivates the straight tool on a short right click while idle', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.finishRoadWithoutPreviewSection();

        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(false);
    });

    it('does not create zero-length or duplicate network segments', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 0.1, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().network.segments).toHaveLength(1);
    });

    it('cancels a current draft without deactivating the selected tool', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.cancelRoad();

        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });

    it('returns a straight draft to initial point selection without removing roads', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.returnToPreviousRoadPoint();

        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().network.segments).toEqual([]);
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });

    it('uses the second click as the curved road control point', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.selectRoadShape('curved');
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().network.segments).toEqual([]);
        expect(useRoadEditorStore.getState().draft?.points).toEqual([
            { x: 0, z: 0 },
            { x: 5, z: 0 },
        ]);
    });

    it('returns a curved draft from endpoint selection to direction selection', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.selectRoadShape('curved');
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.returnToPreviousRoadPoint();

        expect(useRoadEditorStore.getState().draft?.points).toEqual([
            { x: 0, z: 0 },
        ]);
        expect(useRoadEditorStore.getState().network.segments).toEqual([]);
    });

    it('commits a curved road on the third click', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.selectRoadShape('curved');
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 5 });

        expect(useRoadEditorStore.getState().network.segments[0]).toEqual(
            expect.objectContaining({
                controlPoint: { x: 5, z: 0 },
                profile: 'two-lane',
            }),
        );
        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });

    it('stores the selected four-lane profile in straight network segments', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.selectRoadTool('four-lane', 'straight');
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().network.segments[0].profile).toBe(
            'four-lane',
        );
    });

    it('stores the selected four-lane profile in curved roads', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.selectRoadTool('four-lane', 'curved');
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 5 });

        expect(useRoadEditorStore.getState().network.segments[0].profile).toBe(
            'four-lane',
        );
    });

    it('stores a selected one-way profile with start-to-end direction', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.selectRoadTool('one-way-four-lane', 'straight');
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().network.segments[0]).toEqual(
            expect.objectContaining({
                startNodeId: 'node-1',
                endNodeId: 'node-2',
                profile: 'one-way-four-lane',
            }),
        );
    });

    it('keeps the one-lane road one-way', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.selectRoadTool('four-lane', 'curved');
        roadEditor.selectRoadTool('one-way-one-lane', 'straight');
        roadEditor.toggleOneWayRoad();

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'one-way-one-lane',
        );
        expect(useRoadEditorStore.getState().selectedRoadShape).toBe(
            'straight',
        );
    });

    it('toggles direction without changing a two-lane road profile', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.selectRoadTool('two-lane', 'straight');
        roadEditor.toggleOneWayRoad();

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'one-way-two-lane',
        );
    });

    it('removes a road section while keeping the removal tool active', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.selectRoadRemovalTool();
        roadEditor.removeRoadAtPoint({ x: 2, z: 0 });

        const state: RoadEditorState = useRoadEditorStore.getState();
        expect(state.network.nodes.map((node) => node.point)).toEqual(
            expect.arrayContaining([
                { x: 2, z: 0 },
                { x: 10, z: 0 },
            ]),
        );
        expect(state.network.segments).toHaveLength(1);
        expect(state.isRoadRemovalToolActive).toBe(true);
    });

    it('keeps a draft when selecting the active road shape again', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.selectRoadShape('curved');
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.selectRoadShape('curved');

        expect(useRoadEditorStore.getState().draft?.points).toEqual([
            { x: 0, z: 0 },
            { x: 5, z: 0 },
        ]);
    });

    it.each(['endpoint', 'midpoint'] as const)(
        'preserves a snapped curve %s instead of moving it to the angle grid',
        (connectionKind) => {
            const editor: RoadEditorState = useRoadEditorStore.getState();
            editor.placeRoadPoint({ x: 5, z: 5.4 });
            editor.placeRoadPoint({ x: 15, z: 5.4 });
            const target: { x: number; z: number } = {
                x: connectionKind === 'endpoint' ? 5 : 10,
                z: 5.4,
            };
            const nodeId: string | null =
                connectionKind === 'endpoint'
                    ? useRoadEditorStore.getState().network.nodes[0].id
                    : null;
            editor.selectRoadShape('curved');
            editor.placeRoadPoint({ x: target.x - 5, z: 0 });
            editor.placeRoadPoint({ x: target.x - 5, z: 3 });
            editor.updateRoadPreview(target);
            expect(useRoadEditorStore.getState().draft?.previewPoint).toEqual(
                target,
            );
            editor.placeRoadPoint(target, nodeId);
            const state: RoadEditorState = useRoadEditorStore.getState();
            expect(state.draft).toBeNull();
            const junction: RoadNode | undefined = state.network.nodes.find(
                (node) =>
                    node.point.x === target.x && node.point.z === target.z,
            );
            expect(junction).toBeDefined();
            expect(
                state.network.segments.filter(
                    (segment) =>
                        segment.startNodeId === junction?.id ||
                        segment.endNodeId === junction?.id,
                ),
            ).toHaveLength(connectionKind === 'endpoint' ? 2 : 3);
        },
    );

    it('keeps the draft when a road would join at a sharp angle', () => {
        const editor: RoadEditorState = useRoadEditorStore.getState();
        editor.placeRoadPoint({ x: -20, z: 0 });
        editor.placeRoadPoint({ x: 20, z: 0 });
        const network = useRoadEditorStore.getState().network;

        editor.placeRoadPoint({ x: -10, z: 0 });
        editor.placeRoadPoint({ x: 30, z: 10 });

        const state: RoadEditorState = useRoadEditorStore.getState();
        expect(state.network).toBe(network);
        expect(state.draft?.previewValidation).toEqual({
            isValid: false,
            reason: 'junction-too-acute',
        });
    });

    it('cancels a draft when changing the road shape', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();

        roadEditor.selectRoadShape('curved');
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.selectRoadShape('straight');

        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().selectedRoadShape).toBe(
            'straight',
        );
    });
});
