import type { RoadNetwork } from '#/geometry/roadGeometryTypes';

export const ROAD_EDITOR_HISTORY_CAPACITY = 50;

export type RoadEditorHistoryCommand = 'edit' | 'undo' | 'redo';

export interface RoadEditorHistorySnapshot {
    readonly network: RoadNetwork;
    readonly unavailableSegmentIds: readonly string[];
}

/** Clones the source graph so history entries do not share mutable records. */
export function cloneRoadNetwork(network: RoadNetwork): RoadNetwork {
    return {
        nodes: Object.fromEntries(
            Object.entries(network.nodes).map(([id, node]) => [
                id,
                { ...node, position: { ...node.position } },
            ]),
        ),
        segments: Object.fromEntries(
            Object.entries(network.segments).map(([id, segment]) => [
                id,
                {
                    ...segment,
                    ...(segment.geometry?.kind === 'cubic-bezier'
                        ? {
                              geometry: {
                                  kind: 'cubic-bezier' as const,
                                  startControl: {
                                      ...segment.geometry.startControl,
                                  },
                                  endControl: {
                                      ...segment.geometry.endControl,
                                  },
                              },
                          }
                        : segment.geometry === undefined
                          ? {}
                          : { geometry: { kind: 'straight' as const } }),
                },
            ]),
        ),
        profiles: Object.fromEntries(
            Object.entries(network.profiles).map(([id, profile]) => [
                id,
                { ...profile },
            ]),
        ),
        ...(network.identity === undefined
            ? {}
            : { identity: { ...network.identity } }),
    };
}

/** Appends one accepted predecessor while retaining the newest bounded entries. */
export function appendHistorySnapshot(
    past: readonly RoadEditorHistorySnapshot[],
    network: RoadNetwork,
    unavailableSegmentIds: readonly string[],
): readonly RoadEditorHistorySnapshot[] {
    return [
        ...past,
        {
            network: cloneRoadNetwork(network),
            unavailableSegmentIds: [...unavailableSegmentIds],
        },
    ].slice(-ROAD_EDITOR_HISTORY_CAPACITY);
}
