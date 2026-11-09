import { beforeEach, describe, expect, it } from 'vitest';
import { createRoadNetwork } from '#/roads/network';
import { useRoadEditorStore } from './roadEditorStore';

describe('useRoadEditorStore', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            network: createRoadNetwork(),
            roads: [],
            draft: null,
            isRoadToolActive: false,
            isAngleSnapEnabled: true,
            selectedRoadShape: 'straight',
            selectedRoadDirection: 'two-way',
            hoveredRoadNodeId: null,
        });
    });

    it('starts a straight road draft with the first click', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });

        expect(useRoadEditorStore.getState().draft).toEqual({
            points: [{ x: 0, z: 0 }],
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

    it('starts a new draft on the third click instead of extending the road', () => {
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

    it('commits a short angled continuation as a straight segment', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 4, z: 0 });
        const endpointNodeId =
            useRoadEditorStore.getState().network.nodes[1].id;
        roadEditor.placeRoadPoint({ x: 4, z: 0 }, endpointNodeId);
        roadEditor.placeRoadPoint({ x: 0.93, z: 2.35 });

        expect(useRoadEditorStore.getState().network.segments).toHaveLength(2);
        expect(useRoadEditorStore.getState().draft).toBeNull();
    });

    it('keeps three consecutive angled roads as direct network segments', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });
        const firstEndNodeId =
            useRoadEditorStore.getState().network.nodes[1].id;
        roadEditor.placeRoadPoint({ x: 10, z: 0 }, firstEndNodeId);
        roadEditor.placeRoadPoint({ x: 10, z: 10 });
        const secondEndNodeId =
            useRoadEditorStore.getState().network.nodes[2].id;
        roadEditor.placeRoadPoint({ x: 10, z: 10 }, secondEndNodeId);
        roadEditor.placeRoadPoint({ x: 0, z: 10 });

        const network = useRoadEditorStore.getState().network;

        expect(network.segments).toHaveLength(3);
        expect(network.nodes.map((node) => node.point)).toEqual([
            { x: 0, z: 0 },
            { x: 10, z: 0 },
            { x: 10, z: 10 },
            { x: 0, z: 10 },
        ]);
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

    it('preserves the legacy non-straight editor path', () => {
        useRoadEditorStore.setState({ selectedRoadShape: 'curved' });
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 5 });
        roadEditor.finishRoad();

        expect(useRoadEditorStore.getState().roads[0].points).toEqual([
            { x: 0, z: 0 },
            { x: 5, z: 0 },
            { x: 5, z: 5 },
        ]);
    });
});
