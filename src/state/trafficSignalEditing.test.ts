import { beforeEach, describe, expect, it } from 'vitest';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    generateAndEnableTrafficSignals,
    restoreAutomaticTrafficSignalProgram,
} from '#/state/trafficSignalEditing';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

describe('automatic traffic signal editing', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            network: PERPENDICULAR_T_JUNCTION_NETWORK,
            redoStack: [],
            undoStack: [],
        });
    });

    it('preserves independent red-turn policies when restoring automatic phases', () => {
        expect(generateAndEnableTrafficSignals('junction')).toEqual({
            success: true,
        });
        const network = useRoadEditorStore.getState().network;
        const controller = network.trafficSignalControllers?.[0];
        const rightTurn = buildLaneGraph(network).connections.find(
            (connection) =>
                connection.nodeId === 'junction' &&
                connection.movement === 'right',
        );
        if (controller === undefined || rightTurn === undefined) {
            throw new Error('Expected installed controller and right turn.');
        }
        useRoadEditorStore.setState({
            network: {
                ...network,
                trafficSignalControllers: [
                    {
                        ...controller,
                        rightOnRedPolicy: 'allowed',
                        movementPermissions:
                            controller.movementPermissions?.map((permission) =>
                                permission.connectionId === rightTurn.id
                                    ? {
                                          ...permission,
                                          rightOnRedPolicy: 'prohibited',
                                      }
                                    : permission,
                            ),
                    },
                ],
            },
        });
        expect(restoreAutomaticTrafficSignalProgram('junction')).toEqual({
            success: true,
        });
        const restored =
            useRoadEditorStore.getState().network.trafficSignalControllers?.[0];
        expect(restored?.rightOnRedPolicy).toBe('allowed');
        expect(
            restored?.movementPermissions?.find(
                (permission) => permission.connectionId === rightTurn.id,
            )?.rightOnRedPolicy,
        ).toBe('prohibited');
    });
});
