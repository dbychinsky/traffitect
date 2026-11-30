import { Line, Text } from '@react-three/drei';
import type { ReactElement } from 'react';
import type { RoadNetwork } from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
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

/**
 * Shows selectable junctions and approach controls in the road scene.
 */
export function ApproachPriorityOverlay({
    graph,
    network,
}: ApproachPriorityOverlayProps): ReactElement | null {
    const isActive = useApproachPriorityStore((state) => state.isActive);
    const nodeId = useApproachPriorityStore((state) => state.nodeId);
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
                    const control = controls.find(
                        (item) =>
                            item.nodeId === nodeId &&
                            item.segmentId === placement.segmentId,
                    )?.control;
                    return (
                        <Marker
                            key={placement.segmentId}
                            point={placement.position}
                            control={control?.toUpperCase() ?? 'AUTO'}
                        />
                    );
                })}
        </group>
    );
}

function Marker({
    point,
    control,
}: {
    readonly point: RoadPoint;
    readonly control: string;
}): ReactElement {
    const color: string =
        control === 'STOP'
            ? sceneColors.approachPriorityStop
            : control === 'YIELD'
              ? sceneColors.approachPriorityYield
              : control === 'junction'
                ? sceneColors.roadMagnet
                : sceneColors.approachPriorityAuto;
    return (
        <group position={[point.x, ELEVATION, point.z]}>
            <Line
                points={ringPoints()}
                color={color}
                lineWidth={2}
                raycast={() => {}}
            />
            {control !== 'junction' ? (
                <Text
                    position={[0, 0.04, 0]}
                    fontSize={0.2}
                    color="#ffffff"
                    outlineWidth={0.02}
                    outlineColor="#17202a"
                    anchorX="center"
                    anchorY="middle"
                    raycast={() => {}}
                >
                    {control}
                </Text>
            ) : null}
        </group>
    );
}

function ringPoints(): readonly [number, number, number][] {
    return Array.from({ length: 33 }, (_, index) => {
        const angle: number = (index / 32) * Math.PI * 2;
        return [Math.cos(angle) * RADIUS, 0, Math.sin(angle) * RADIUS];
    });
}
