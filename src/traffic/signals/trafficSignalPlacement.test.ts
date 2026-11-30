import { describe, expect, it } from 'vitest';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { generateAutomaticSignalProgram } from '#/traffic/signals/trafficSignalProgram';
import { createTrafficSignalPlacements } from '#/traffic/signals/trafficSignalPlacement';

describe('traffic signal placement', () => {
    it('places heads and one stop line/support per incoming road approach', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) {
            throw new Error('Expected the T-junction to support signals.');
        }
        const network = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            trafficSignalControllers: [generated.controller],
        };
        const placements = createTrafficSignalPlacements(network, graph);
        const incomingApproachCount = new Set(
            graph.connections
                .filter((connection) => connection.nodeId === 'junction')
                .map(
                    (connection) =>
                        graph.lanes.find(
                            (lane) => lane.id === connection.sourceLaneId,
                        )?.segmentId,
                ),
        ).size;

        expect(placements.length).toBeGreaterThan(incomingApproachCount);
        expect(
            placements.filter((placement) => placement.isStopLinePrimary),
        ).toHaveLength(incomingApproachCount);
        expect(
            placements.filter((placement) => placement.isSupportPrimary),
        ).toHaveLength(incomingApproachCount);
        expect(
            placements.every(
                (placement) =>
                    Number.isFinite(placement.headPosition.x) &&
                    Number.isFinite(placement.headPosition.z) &&
                    Number.isFinite(placement.rotationY),
            ),
        ).toBe(true);
    });

    it('keeps disabled controllers present with unlit signal placements', () => {
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);
        const generated = generateAutomaticSignalProgram(graph, 'junction');
        if (!generated.success) {
            throw new Error('Expected the T-junction to support signals.');
        }
        const placements = createTrafficSignalPlacements(
            {
                ...PERPENDICULAR_T_JUNCTION_NETWORK,
                trafficSignalControllers: [
                    { ...generated.controller, enabled: false },
                ],
            },
            graph,
        );

        expect(placements.length).toBeGreaterThan(0);
        expect(placements.every((placement) => !placement.isEnabled)).toBe(
            true,
        );
    });
});
