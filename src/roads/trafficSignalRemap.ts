import type { RoadSegment } from '#/roads/network';
import type { JunctionTrafficSignalController } from '#/traffic/signals/trafficSignalProgram';

/**
 * Keeps signal programs valid when the pieces of a road replace it.
 *
 * Phases name lane connections, and those IDs contain the ID of the road. Each
 * end of the original road continues in the piece that touches its junction.
 */
export function remapTrafficSignalsForReplacedSegment(
    controllers: readonly JunctionTrafficSignalController[],
    originalSegment: RoadSegment,
    replacementSegments: readonly RoadSegment[],
): readonly JunctionTrafficSignalController[] {
    const first: RoadSegment | undefined = replacementSegments[0];
    const last: RoadSegment | undefined = replacementSegments.at(-1);
    if (first === undefined || last === undefined) {
        return controllers;
    }

    return controllers.map((controller) => {
        const replacement: RoadSegment | null =
            controller.nodeId === originalSegment.startNodeId
                ? first
                : controller.nodeId === originalSegment.endNodeId
                  ? last
                  : null;

        return replacement === null || replacement.id === originalSegment.id
            ? controller
            : renameSegment(controller, originalSegment.id, replacement.id);
    });
}

function renameSegment(
    controller: JunctionTrafficSignalController,
    previousId: string,
    nextId: string,
): JunctionTrafficSignalController {
    // A connection ID lists the junction, both lane IDs, and the movement. A
    // lane ID starts with the ID of its road, followed by the direction.
    const rename = (connectionId: string): string =>
        ['forward', 'backward'].reduce(
            (id, direction) =>
                id
                    .split(`:${previousId}:${direction}:`)
                    .join(`:${nextId}:${direction}:`),
            connectionId,
        );

    return {
        ...controller,
        phases: controller.phases.map((phase) => ({
            ...phase,
            movementConnectionIds: phase.movementConnectionIds.map(rename),
        })),
        ...(controller.movementPermissions === undefined
            ? {}
            : {
                  movementPermissions: controller.movementPermissions.map(
                      (permission) => ({
                          ...permission,
                          connectionId: rename(permission.connectionId),
                      }),
                  ),
              }),
    };
}
