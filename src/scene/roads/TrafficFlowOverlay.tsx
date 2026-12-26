import { memo, useMemo, type ReactElement } from 'react';
import {
    CustomBlending,
    DoubleSide,
    OneFactor,
    OneMinusSrcAlphaFactor,
    SrcAlphaFactor,
    type BufferGeometry,
} from 'three';
import { getRoadProfileLaneCount } from '#/roads/model';
import type { RoadRenderSection } from '#/roads/roadGeometry';
import {
    createDirectionStripGeometry,
    ROAD_ELEVATION,
    ROAD_FLOW_OVERLAY_RENDER_ORDER,
} from '#/scene/roads/roadRenderGeometry';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';
import { getTrafficFlowColor } from '#/shared/theme/trafficFlowColors';
import { useHudStore } from '#/state/hudStore';
import {
    EMPTY_DIRECTION_EFFICIENCIES,
    useTrafficStatisticsStore,
} from '#/state/trafficStatisticsStore';
import { createRoadDirectionId } from '#/traffic/analytics/directionFlow';
import type { LaneDirection } from '#/traffic/lanes/laneGraph';

/** Keeps the asphalt texture visible and the markings readable. */
const OVERLAY_OPACITY: number = 0.62;
const DIRECTIONS: readonly LaneDirection[] = ['forward', 'backward'];

interface TrafficFlowOverlayProps {
    readonly sections: readonly RoadRenderSection[];
}

/**
 * Tints each travel direction of every road by its recent flow efficiency.
 */
export function TrafficFlowOverlay({
    sections,
}: TrafficFlowOverlayProps): ReactElement | null {
    const isVisible: boolean = useHudStore(
        (state) => state.isTrafficFlowVisible,
    );

    return isVisible ? <TrafficFlowStrips sections={sections} /> : null;
}

/**
 * Subscribes to the statistics only while the overlay is shown.
 */
function TrafficFlowStrips({
    sections,
}: TrafficFlowOverlayProps): ReactElement {
    const efficiencies = useTrafficStatisticsStore(
        (state) =>
            state.snapshot?.directionEfficiencies ??
            EMPTY_DIRECTION_EFFICIENCIES,
    );

    return (
        <group>
            {sections.flatMap((section) =>
                DIRECTIONS.filter(
                    (direction) =>
                        getRoadProfileLaneCount(section.profile, direction) > 0,
                ).map((direction) => {
                    const id = createRoadDirectionId(section.id, direction);

                    return (
                        <TrafficFlowStrip
                            key={id}
                            color={getTrafficFlowColor(efficiencies.get(id))}
                            direction={direction}
                            section={section}
                        />
                    );
                }),
            )}
        </group>
    );
}

interface TrafficFlowStripProps {
    readonly color: string;
    readonly direction: LaneDirection;
    readonly section: RoadRenderSection;
}

/**
 * Keeps its geometry until the road changes; new statistics replace the colour.
 *
 * Custom blending keeps the material in the opaque pass. The render order can
 * then place the tint after the asphalt and before markings and junctions, so
 * no height difference is needed that would flicker at a distance.
 */
const TrafficFlowStrip = memo(function TrafficFlowStrip({
    color,
    direction,
    section,
}: TrafficFlowStripProps): ReactElement {
    const geometry: BufferGeometry = useMemo(
        () =>
            createDirectionStripGeometry(
                section.pathPoints,
                section.profile,
                direction,
                ROAD_ELEVATION,
            ),
        [direction, section],
    );
    useResourceDisposal(geometry, disposeResource);

    return (
        <mesh
            geometry={geometry}
            raycast={ignoreRaycast}
            renderOrder={ROAD_FLOW_OVERLAY_RENDER_ORDER}
        >
            <meshBasicMaterial
                blendDst={OneMinusSrcAlphaFactor}
                blendDstAlpha={OneMinusSrcAlphaFactor}
                blendSrc={SrcAlphaFactor}
                blendSrcAlpha={OneFactor}
                blending={CustomBlending}
                color={color}
                depthWrite={false}
                opacity={OVERLAY_OPACITY}
                polygonOffset
                polygonOffsetFactor={-1}
                polygonOffsetUnits={-1}
                side={DoubleSide}
                toneMapped={false}
            />
        </mesh>
    );
});

/** Lets every pointer event reach the road editor. */
function ignoreRaycast(): void {}
