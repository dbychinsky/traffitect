import {
    useEffect,
    useMemo,
    useSyncExternalStore,
    type ReactElement,
} from 'react';
import { BufferGeometry, Line, LineBasicMaterial, Vector3 } from 'three';
import type { RoadNetwork } from '#/roads/network';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import { buildIntersectionConflicts } from '#/traffic/intersections/intersectionConflicts';
import type { TrafficSignalPhase } from '#/traffic/signals/trafficSignalProgram';
import {
    getTrafficSignalPresentationSnapshot,
    subscribeToTrafficSignalPresentation,
} from '#/traffic/signals/trafficSignalPresentation';
import { sceneColors } from '#/shared/theme/colors';
import { useHudStore } from '#/state/hudStore';
import { useTrafficSignalPreviewStore } from '#/state/trafficSignalPreviewStore';

const MOVEMENT_COLORS = Object.freeze({
    conflicting: sceneColors.signalMovementConflicting,
    inactive: sceneColors.signalMovementInactive,
    permitted: sceneColors.signalMovementPermitted,
    stopped: sceneColors.signalMovementStopped,
    transition: sceneColors.signalMovementTransition,
});

interface TrafficSignalMovementOverlayProps {
    readonly graph: LaneGraph;
    readonly network: RoadNetwork;
}

interface MovementLine {
    readonly connectionId: string;
    readonly geometry: BufferGeometry;
    readonly material: LineBasicMaterial;
    readonly nodeId: string;
    readonly object: Line;
}

export function TrafficSignalMovementOverlay({
    graph,
    network,
}: TrafficSignalMovementOverlayProps): ReactElement | null {
    const selection = useHudStore((state) => state.selectedObject);
    const category = useHudStore((state) => state.activeCategory);
    const selectedTool = useHudStore(
        (state) => state.lastToolByCategory.junctions,
    );
    const preview = useTrafficSignalPreviewStore((state) => state.preview);
    const nodeId = selection?.kind === 'junction' ? selection.id : null;
    const isVisible =
        category === 'junctions' && selectedTool === 'traffic-lights';
    const snapshot = useSyncExternalStore(
        subscribeToTrafficSignalPresentation,
        () =>
            nodeId === null
                ? null
                : getTrafficSignalPresentationSnapshot(nodeId),
        () => null,
    );
    const controller = network.trafficSignalControllers?.find(
        (candidate) => candidate.nodeId === nodeId && candidate.enabled,
    );
    const conflicts = useMemo(
        () => buildIntersectionConflicts(graph).conflicts,
        [graph],
    );
    const lines: readonly MovementLine[] = useMemo(() => {
        if (
            !isVisible ||
            nodeId === null ||
            (controller === undefined && preview?.nodeId !== nodeId)
        ) {
            return [];
        }
        const trajectories = new Map(
            graph.trajectories.map((trajectory) => [
                trajectory.connectionId,
                trajectory,
            ]),
        );
        return graph.connections
            .filter((connection) => connection.nodeId === nodeId)
            .flatMap((connection) => {
                const trajectory = trajectories.get(connection.id);
                if (trajectory === undefined) {
                    return [];
                }
                const geometry = new BufferGeometry().setFromPoints(
                    trajectory.points.map(
                        (point) => new Vector3(point.x, 0.12, point.z),
                    ),
                );
                const material = new LineBasicMaterial({
                    color: MOVEMENT_COLORS.stopped,
                    depthTest: false,
                    transparent: true,
                    linewidth: 2,
                });
                const object = new Line(geometry, material);
                object.renderOrder = 8;
                return [
                    {
                        connectionId: connection.id,
                        geometry,
                        material,
                        nodeId,
                        object,
                    },
                ];
            });
    }, [controller, graph, isVisible, nodeId, preview?.nodeId]);
    useEffect(
        () => () => {
            for (const line of lines) {
                line.geometry.dispose();
                line.material.dispose();
            }
        },
        [lines],
    );

    const selectedPreview = preview?.nodeId === nodeId ? preview : null;
    const phase: TrafficSignalPhase | undefined =
        selectedPreview?.phase ?? controller?.phases[snapshot?.phaseIndex ?? 0];
    const greenConnectionIds: ReadonlySet<string> = new Set(
        selectedPreview !== null || snapshot?.interval === 'green'
            ? (phase?.movementConnectionIds ?? [])
            : [],
    );

    const displayedLines = lines.map((line) => {
        const isCurrentGreen = greenConnectionIds.has(line.connectionId);
        const isYellow =
            selectedPreview === null &&
            snapshot?.interval === 'yellow' &&
            phase?.movementConnectionIds.includes(line.connectionId) === true;
        const conflictsWithGreen = conflicts.some(
            (conflict) =>
                conflict.nodeId === line.nodeId &&
                ((conflict.firstConnectionId === line.connectionId &&
                    greenConnectionIds.has(conflict.secondConnectionId)) ||
                    (conflict.secondConnectionId === line.connectionId &&
                        greenConnectionIds.has(conflict.firstConnectionId))),
        );
        const color = isCurrentGreen
            ? MOVEMENT_COLORS.permitted
            : isYellow
              ? MOVEMENT_COLORS.transition
              : conflictsWithGreen
                ? selectedPreview === null
                    ? MOVEMENT_COLORS.conflicting
                    : MOVEMENT_COLORS.stopped
                : selectedPreview === null
                  ? MOVEMENT_COLORS.stopped
                  : MOVEMENT_COLORS.inactive;
        return { color, line };
    });

    return (
        <group>
            {displayedLines.map(({ color, line }) => (
                <TrafficSignalMovementLine
                    key={line.connectionId}
                    color={color}
                    line={line}
                />
            ))}
        </group>
    );
}

function TrafficSignalMovementLine({
    color,
    line,
}: {
    readonly color: string;
    readonly line: MovementLine;
}): ReactElement {
    useEffect(() => {
        line.material.color.set(color);
    }, [color, line]);

    return <primitive object={line.object} dispose={null} />;
}
