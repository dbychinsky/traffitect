import type { RoadNetwork } from '#/roads/network';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    generateAutomaticSignalProgram,
    validateTrafficSignalController,
    type JunctionTrafficSignalController,
} from '#/traffic/signals/trafficSignalProgram';

const MINIMUM_JUNCTION_ROADS: number = 3;

/**
 * Plans signals again where their phases do not fit the lanes after a road
 * edit. Otherwise these signals would stop working.
 *
 * Programs that still fit stay unchanged, and so does the program of a node
 * that is no junction any more.
 */
export function refreshTrafficSignals(network: RoadNetwork): RoadNetwork {
    const controllers = network.trafficSignalControllers ?? [];
    if (controllers.length === 0) return network;

    const graph = buildLaneGraph(network);
    const updated: readonly JunctionTrafficSignalController[] = controllers.map(
        (controller) => {
            const { nodeId } = controller;
            const roadCount: number = network.segments.filter(
                ({ endNodeId, startNodeId }) =>
                    endNodeId === nodeId || startNodeId === nodeId,
            ).length;
            if (
                roadCount < MINIMUM_JUNCTION_ROADS ||
                validateTrafficSignalController(graph, controller) === null
            ) {
                return controller;
            }
            const program = generateAutomaticSignalProgram(graph, nodeId);
            if (!program.success) return controller;

            return {
                ...program.controller,
                enabled: controller.enabled,
                ...(controller.rightOnRedPolicy === undefined
                    ? {}
                    : { rightOnRedPolicy: controller.rightOnRedPolicy }),
            };
        },
    );

    return updated.every(
        (controller, index) => controller === controllers[index],
    )
        ? network
        : { ...network, trafficSignalControllers: updated };
}
