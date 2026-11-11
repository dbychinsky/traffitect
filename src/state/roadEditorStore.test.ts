import { beforeEach, describe, expect, it } from 'vitest';
import { createRoadNetwork } from '#/roads/network';
import { useRoadEditorStore } from './roadEditorStore';

describe('useRoadEditorStore', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            network: createRoadNetwork(),
            draft: null,
            isRoadToolActive: false,
            isRoadRemovalToolActive: false,
            isAngleSnapEnabled: true,
            selectedRoadShape: 'straight',
            selectedRoadProfile: 'two-lane',
            hoveredRoadConnection: null,
            hoveredRoadSegment: null,
        });
    });

    it('starts a straight road draft with the first click', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });

        expect(useRoadEditorStore.getState().draft).toEqual({
            points: [{ x: 0, z: 0 }],
            profile: 'two-lane',
            startNodeId: null,
            previewPoint: null,
            isPreviewAngleSnapped: false,
        });
        expect(useRoadEditorStore.getState().network.segments).toEqual([]);
    });

    it('commits exactly one network segment on the second click', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.updateRoadPreview({ x: 5, z: 0 });
        const previewPoint = useRoadEditorStore.getState().draft?.previewPoint;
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

    it('keeps the straight tool active after committing a road', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });

    it('starts a new one-segment draft on the third click', () => {
        const roadEditor = useRoadEditorStore.getState();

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
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        const endpointNodeId =
            useRoadEditorStore.getState().network.nodes[1].id;
        roadEditor.placeRoadPoint({ x: 5, z: 0 }, endpointNodeId);
        roadEditor.placeRoadPoint({ x: 10, z: 0 });

        expect(useRoadEditorStore.getState().network.nodes).toHaveLength(3);
        expect(
            useRoadEditorStore.getState().network.segments[1].startNodeId,
        ).toBe(endpointNodeId);
    });

    it('creates a connected intersection when a new road crosses a segment', () => {
        const roadEditor = useRoadEditorStore.getState();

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
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.updateRoadPreview({ x: 5, z: 0 });
        roadEditor.finishRoadWithoutPreviewSection();

        expect(useRoadEditorStore.getState().network.segments).toEqual([]);
        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });

    it('deactivates the straight tool on a short right click while idle', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.finishRoadWithoutPreviewSection();

        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(false);
    });

    it('does not create zero-length or duplicate network segments', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 0.1, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().network.segments).toHaveLength(1);
    });

    it('cancels a current draft without deactivating the selected tool', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.cancelRoad();

        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });

    it('uses the second click as the curved road control point', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.selectRoadShape('curved');
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().network.segments).toEqual([]);
        expect(useRoadEditorStore.getState().draft?.points).toEqual([
            { x: 0, z: 0 },
            { x: 5, z: 0 },
        ]);
    });

    it('commits a curved road on the third click', () => {
        const roadEditor = useRoadEditorStore.getState();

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
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.selectRoadTool('four-lane', 'straight');
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().network.segments[0].profile).toBe(
            'four-lane',
        );
    });

    it('stores the selected four-lane profile in curved roads', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.selectRoadTool('four-lane', 'curved');
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 5 });

        expect(useRoadEditorStore.getState().network.segments[0].profile).toBe(
            'four-lane',
        );
    });

    it('removes a road section while keeping the removal tool active', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        roadEditor.selectRoadRemovalTool();
        roadEditor.removeRoadAtPoint({ x: 2, z: 0 });

        const state = useRoadEditorStore.getState();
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
        const roadEditor = useRoadEditorStore.getState();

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
            const editor = useRoadEditorStore.getState();
            editor.placeRoadPoint({ x: 5, z: 5.4 });
            editor.placeRoadPoint({ x: 15, z: 5.4 });
            const target = {
                x: connectionKind === 'endpoint' ? 5 : 10,
                z: 5.4,
            };
            const nodeId =
                connectionKind === 'endpoint'
                    ? useRoadEditorStore.getState().network.nodes[0].id
                    : null;
            editor.selectRoadShape('curved');
            editor.placeRoadPoint({ x: target.x - 5, z: 0 });
            editor.placeRoadPoint({ x: target.x - 5, z: 5 });
            editor.updateRoadPreview(target);
            expect(useRoadEditorStore.getState().draft?.previewPoint).toEqual(
                target,
            );
            editor.placeRoadPoint(target, nodeId);
            const state = useRoadEditorStore.getState();
            expect(state.draft).toBeNull();
            const junction = state.network.nodes.find(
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

    it('cancels a draft when changing the road shape', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.selectRoadShape('curved');
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.selectRoadShape('straight');

        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().selectedRoadShape).toBe(
            'straight',
        );
    });
});
