import { Line } from '@react-three/drei';
import { Suspense, type ReactElement } from 'react';
import type { RoadNetwork } from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import { SceneText } from '#/scene/text/SceneText';
import { sceneColors } from '#/shared/theme/colors';
import { getApproachControls } from '#/roads/markings/roadMarkingConfiguration';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import { createTrafficSignPlacements } from '#/traffic/signs/trafficSignPlacement';

interface ApproachPriorityOverlayProps {
    readonly graph: LaneGraph;
    readonly network: RoadNetwork;
}

const RADIUS: number = 0.38;
const ELEVATION: number = 0.24;

type ApproachPriorityMarkerControl = 'auto' | 'junction' | 'stop' | 'yield';

/**
 * Shows selectable junctions and approach controls in the road scene.
 */
export function ApproachPriorityOverlay({
    graph,
    network,
}: ApproachPriorityOverlayProps): ReactElement | null {
    const isActive = useApproachPriorityStore((state) => state.isActive);
    const nodeId = useApproachPriorityStore((state) => state.nodeId);
    const selectedSegmentId = useApproachPriorityStore(
        (state) => state.segmentId,
    );
    if (!isActive) return null;
    const placements = createTrafficSignPlacements(network, graph);
    if (nodeId === null) {
        const eligibleNodeIds = new Set(placements.map(({ nodeId }) => nodeId));
        return (
            <group>
                {network.nodes
                    .filter(({ id }) => eligibleNodeIds.has(id))
                    .map((node) => (
                        <Marker
                            key={node.id}
                            point={node.point}
                            control="junction"
                        />
                    ))}
            </group>
        );
    }
    const controls = getApproachControls(network);
    return (
        <group>
            {placements
                .filter((placement) => placement.nodeId === nodeId)
                .map((placement) => {
                    const control: ApproachPriorityMarkerControl =
                        controls.find(
                            (item) =>
                                item.nodeId === nodeId &&
                                item.segmentId === placement.segmentId,
                        )?.control ?? 'auto';
                    return (
                        <Marker
                            key={placement.segmentId}
                            point={placement.position}
                            control={control}
                            isSelected={
                                selectedSegmentId === placement.segmentId
                            }
                        />
                    );
                })}
        </group>
    );
}

function Marker({
    point,
    control,
    isSelected = false,
}: {
    readonly control: ApproachPriorityMarkerControl;
    readonly isSelected?: boolean;
    readonly point: RoadPoint;
}): ReactElement {
    const color: string =
        control === 'stop'
            ? sceneColors.approachPriorityStop
            : control === 'yield'
              ? sceneColors.approachPriorityYield
              : control === 'junction'
                ? sceneColors.roadMagnet
                : sceneColors.approachPriorityAuto;
    return (
        <group position={[point.x, ELEVATION, point.z]}>
            {isSelected ? (
                <Line
                    points={ringPoints(RADIUS * 1.45)}
                    color={sceneColors.laneHover}
                    lineWidth={4}
                    raycast={() => {}}
                />
            ) : null}
            <Line
                points={ringPoints()}
                color={isSelected ? sceneColors.laneHover : color}
                lineWidth={isSelected ? 4 : 2}
                raycast={() => {}}
            />
            {control !== 'junction' || isSelected ? (
                <Suspense fallback={null}>
                    <SceneText
                        position={[0, isSelected ? 0.22 : 0.04, 0]}
                        fontSize={isSelected ? 0.22 : 0.2}
                        color={sceneColors.approachPriorityLabel}
                        outlineWidth={0.02}
                        outlineColor={sceneColors.approachPriorityLabelOutline}
                        anchorX="center"
                        anchorY="middle"
                        raycast={() => {}}
                    >
                        {isSelected ? 'SELECTED' : control.toUpperCase()}
                    </SceneText>
                </Suspense>
            ) : null}
        </group>
    );
}

function ringPoints(
    radius: number = RADIUS,
): readonly [number, number, number][] {
    return Array.from({ length: 33 }, (_, index) => {
        const angle: number = (index / 32) * Math.PI * 2;
        return [Math.cos(angle) * radius, 0, Math.sin(angle) * radius];
    });
}
