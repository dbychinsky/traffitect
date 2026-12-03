import { beforeEach, describe, expect, it } from 'vitest';
import {
    ASYMMETRIC_ROAD_PROFILES,
    connectRoad,
    createAsymmetricTJunctionNetwork,
    createStraightAsymmetricNetwork,
} from '#/roads/asymmetricNetwork.fixture';
import { DEFAULT_MAP_SETTINGS } from '#/config/regions/regionConfig';
import type { RoadPoint } from '#/roads/model';
import { createRoadNetwork, type RoadNetwork } from '#/roads/network';
import { findRoadProfileSupportIssues } from '#/roads/roadProfileSupport';
import {
    createMemoizedRoadConstructionValidator,
    validateRoadConstruction,
} from '#/state/roadConstructionValidation';
import {
    useRoadEditorStore,
    type RoadEditorState,
} from '#/state/roadEditorStore';

function getEditor(): RoadEditorState {
    return useRoadEditorStore.getState();
}

function getNetwork(): RoadNetwork {
    return getEditor().network;
}

function setNetwork(network: RoadNetwork): void {
    useRoadEditorStore.setState({ network, undoStack: [], redoStack: [] });
}

describe('asymmetric roads in the road editor state', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            mapSettings: DEFAULT_MAP_SETTINGS,
            network: createRoadNetwork(),
            undoStack: [],
            redoStack: [],
            draft: null,
            isRoadToolActive: false,
            isRoadRemovalToolActive: false,
            isRoadMagnetEnabled: false,
            isAngleSnapEnabled: false,
            selectedRoadShape: 'straight',
            selectedRoadProfile: 'two-lane',
            hoveredRoadConnection: null,
            hoveredRoadSegment: null,
        });
    });

    it.each(ASYMMETRIC_ROAD_PROFILES)(
        'stores %s in straight and curved segments and restores them with undo and redo',
        (profile) => {
            getEditor().selectRoadTool(profile, 'straight');
            getEditor().placeRoadPoint({ x: 0, z: 0 });
            getEditor().placeRoadPoint({ x: 10, z: 0 });

            const straightNetwork: RoadNetwork = getNetwork();

            expect(straightNetwork.segments).toHaveLength(1);
            expect(straightNetwork.segments[0].profile).toBe(profile);

            getEditor().selectRoadTool(profile, 'curved');
            getEditor().placeRoadPoint({ x: 0, z: 10 });
            getEditor().placeRoadPoint({ x: 5, z: 14 });
            getEditor().placeRoadPoint({ x: 10, z: 10 });

            const curvedNetwork: RoadNetwork = getNetwork();
            const curvedSegment = curvedNetwork.segments[1];

            expect(curvedNetwork.segments).toHaveLength(2);
            expect(curvedSegment.profile).toBe(profile);
            expect(curvedSegment.controlPoint).toEqual({ x: 5, z: 14 });

            getEditor().undo();
            expect(getNetwork()).toEqual(straightNetwork);
            getEditor().undo();
            expect(getNetwork().segments).toEqual([]);
            getEditor().redo();
            getEditor().redo();
            expect(getNetwork()).toEqual(curvedNetwork);
        },
    );

    it('keeps the profile and start-to-end orientation of both pieces when a new road splits an asymmetric road', () => {
        setNetwork(
            createStraightAsymmetricNetwork('asymmetric-1-forward-2-backward'),
        );
        const before: RoadNetwork = getNetwork();

        getEditor().selectRoadTool('two-lane', 'straight');
        getEditor().placeRoadPoint({ x: 0, z: -8 });
        getEditor().placeRoadPoint({ x: 0, z: 8 });

        const after: RoadNetwork = getNetwork();
        const asymmetricPieces = after.segments.filter(
            (segment) => segment.profile === 'asymmetric-1-forward-2-backward',
        );

        expect(asymmetricPieces).toHaveLength(2);
        expect(asymmetricPieces[0]).toMatchObject({
            id: before.segments[0].id,
            startNodeId: before.segments[0].startNodeId,
        });
        expect(asymmetricPieces[1].endNodeId).toBe(
            before.segments[0].endNodeId,
        );

        getEditor().undo();
        expect(getNetwork()).toEqual(before);
    });

    it('rejects a road that would continue an asymmetric road with a different profile', () => {
        setNetwork(
            createStraightAsymmetricNetwork('asymmetric-2-forward-3-backward'),
        );
        const before: RoadNetwork = getNetwork();
        const endNodeId: string = before.segments[0].endNodeId;
        const validation = validateRoadConstruction(before, {
            endNodeId: null,
            endPoint: { x: 20, z: 0 },
            profile: 'two-lane',
            startNodeId: endNodeId,
            startPoint: { x: 10, z: 0 },
        });

        expect(validation).toEqual({
            isValid: false,
            reason: 'unsupported-profile-geometry',
        });

        getEditor().selectRoadTool('two-lane', 'straight');
        getEditor().updateRoadPreview({ x: 10, z: 0 });
        getEditor().placeRoadPoint({ x: 10, z: 0 });
        getEditor().updateRoadPreview({ x: 20, z: 0 });
        getEditor().placeRoadPoint({ x: 20, z: 0 });

        expect(getNetwork()).toEqual(before);
        expect(getEditor().undoStack).toEqual([]);
        expect(getEditor().draft?.previewValidation).toEqual({
            isValid: false,
            reason: 'unsupported-profile-geometry',
        });
    });

    it('accepts a road that continues an asymmetric road with the same profile', () => {
        setNetwork(
            createStraightAsymmetricNetwork('asymmetric-2-forward-3-backward'),
        );
        const before: RoadNetwork = getNetwork();

        expect(
            validateRoadConstruction(before, {
                endNodeId: null,
                endPoint: { x: 20, z: 0 },
                profile: 'asymmetric-2-forward-3-backward',
                startNodeId: before.segments[0].endNodeId,
                startPoint: { x: 10, z: 0 },
            }),
        ).toEqual({ isValid: true });
    });

    it('does not change how balanced roads are validated', () => {
        const base: RoadNetwork = connectRoad(
            createRoadNetwork(),
            { x: -10, z: 0 },
            { x: 0, z: 0 },
            'two-lane',
        );
        const validate = createMemoizedRoadConstructionValidator();

        expect(
            validate(base, {
                endNodeId: null,
                endPoint: { x: 10, z: 0 },
                profile: 'two-lane',
                startNodeId: base.segments[0].endNodeId,
                startPoint: { x: 0, z: 0 },
            }),
        ).toEqual({ isValid: true });
    });

    it('removes a branch of an asymmetric junction and restores it with undo and redo', () => {
        setNetwork(createAsymmetricTJunctionNetwork());
        const before: RoadNetwork = getNetwork();
        const point: RoadPoint = { x: 0, z: 9 };

        getEditor().selectRoadRemovalTool();
        getEditor().removeRoadAtPoint(point);

        const after: RoadNetwork = getNetwork();

        expect(after.segments.length).toBeGreaterThan(0);
        expect(after).not.toEqual(before);
        expect(findRoadProfileSupportIssues(after)).toEqual([]);
        expect(
            after.segments.find((segment) => segment.id === 'segment-1'),
        ).toEqual(before.segments[0]);

        getEditor().undo();
        expect(getNetwork()).toEqual(before);
        getEditor().redo();
        expect(getNetwork()).toEqual(after);
    });

    it('keeps the network unchanged when a removal would leave an unsupported profile join', () => {
        let network: RoadNetwork = connectRoad(
            createRoadNetwork(),
            { x: -10, z: 0 },
            { x: 0, z: 0 },
            'asymmetric-2-forward-3-backward',
        );

        network = connectRoad(
            network,
            { x: 0, z: 0 },
            { x: 10, z: 0 },
            'asymmetric-3-forward-2-backward',
        );
        network = connectRoad(
            network,
            { x: 0, z: 0 },
            { x: 0, z: 4 },
            'two-lane',
        );
        setNetwork(network);

        expect(findRoadProfileSupportIssues(network)).toEqual([]);

        getEditor().selectRoadRemovalTool();
        getEditor().removeRoadAtPoint({ x: 0, z: 2 });

        expect(getNetwork()).toEqual(network);
        expect(getEditor().undoStack).toEqual([]);
    });
});
