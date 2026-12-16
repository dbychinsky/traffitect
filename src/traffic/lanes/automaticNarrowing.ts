import type {
    LaneConnection,
    LaneConnectionTrajectory,
    PhysicalLane,
} from '#/traffic/lanes/laneGraph';

/**
 * Limits automatic through lanes where safe turn alternatives are available.
 *
 * Candidate connections are not modified, so manual connectors can still
 * select a geometrically valid merge.
 */
export function resolveAutomaticNarrowing(
    lanes: readonly PhysicalLane[],
    automatic: readonly LaneConnection[],
    candidates: readonly LaneConnection[],
    safeTrajectories: readonly LaneConnectionTrajectory[],
    junctions: ReadonlySet<string>,
    preservesConnectivity: (
        previous: readonly LaneConnection[],
        proposed: readonly LaneConnection[],
        removed: readonly LaneConnection[],
    ) => boolean,
): readonly LaneConnection[] {
    const laneById = new Map(lanes.map((lane) => [lane.id, lane]));
    const safeIds = new Set(safeTrajectories.map((item) => item.connectionId));
    const groups = new Map<string, LaneConnection[]>();
    for (const connection of automatic) {
        if (
            connection.movement !== 'straight' ||
            !junctions.has(connection.nodeId)
        )
            continue;
        const source = laneById.get(connection.sourceLaneId);
        const target = laneById.get(connection.targetLaneId);
        if (source === undefined || target === undefined) continue;
        const key = `${connection.nodeId}|${source.segmentId}|${target.segmentId}`;
        const group = groups.get(key) ?? [];
        group.push(connection);
        groups.set(key, group);
    }

    const removed = new Set<string>();
    const replacements: LaneConnection[] = [];
    for (const group of groups.values()) {
        const sourceLanes = group
            .map((item) => laneById.get(item.sourceLaneId))
            .filter((lane): lane is PhysicalLane => lane !== undefined)
            .sort((a, b) => a.index - b.index);
        const first = group[0];
        if (first === undefined || sourceLanes.length < 2) continue;
        const target = laneById.get(first.targetLaneId);
        if (target === undefined) continue;
        const targetLanes = lanes
            .filter(
                (lane) =>
                    lane.segmentId === target.segmentId &&
                    lane.startNodeId === first.nodeId,
            )
            .sort((a, b) => a.index - b.index);
        const excess = sourceLanes.length - targetLanes.length;
        if (excess <= 0) continue;
        const turnLaneIds = new Set(
            automatic
                .filter(
                    (item) =>
                        item.nodeId === first.nodeId &&
                        item.movement !== 'straight' &&
                        safeIds.has(item.id),
                )
                .map((item) => item.sourceLaneId),
        );
        const removable = [...sourceLanes]
            .reverse()
            .filter((lane) => turnLaneIds.has(lane.id))
            .slice(0, excess);
        const remaining = sourceLanes.filter(
            (lane) => !removable.includes(lane),
        );
        const mapped = remaining.map((source, index) =>
            candidates.find(
                (candidate) =>
                    candidate.nodeId === first.nodeId &&
                    candidate.sourceLaneId === source.id &&
                    candidate.targetLaneId === targetLanes[index]?.id &&
                    candidate.movement === 'straight' &&
                    safeIds.has(candidate.id),
            ),
        );
        if (
            removable.length !== excess ||
            mapped.some((item) => item === undefined)
        ) {
            continue;
        }
        const previous = [
            ...automatic.filter((item) => !removed.has(item.id)),
            ...replacements,
        ];
        const proposed = [
            ...previous.filter((item) => !group.includes(item)),
            ...mapped.filter(
                (item): item is LaneConnection => item !== undefined,
            ),
        ];
        if (!preservesConnectivity(previous, proposed, group)) continue;
        for (const connection of group) removed.add(connection.id);
        for (const connection of mapped) {
            if (connection !== undefined) replacements.push(connection);
        }
    }
    return [
        ...automatic.filter((item) => !removed.has(item.id)),
        ...replacements,
    ].sort((a, b) => a.id.localeCompare(b.id));
}
