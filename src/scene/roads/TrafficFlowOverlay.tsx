import { memo, useMemo, type ReactElement } from 'react';
import {
    CustomBlending,
    DoubleSide,
    OneFactor,
    OneMinusSrcAlphaFactor,
    SrcAlphaFactor,
    type BufferGeometry,
} from 'three';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import {
    createTrafficFlowPatches,
    disposeTrafficFlowPatches,
    type TrafficFlowPatch,
} from '#/scene/roads/trafficFlowPatches';
import { useResourceDisposal } from '#/scene/useResourceDisposal';
import { getTrafficFlowColor } from '#/shared/theme/trafficFlowColors';
import { useHudStore } from '#/state/hudStore';
import {
    EMPTY_EFFICIENCIES,
    useTrafficStatisticsStore,
} from '#/state/trafficStatisticsStore';

/** Keeps the asphalt texture visible and the markings readable. */
const OVERLAY_OPACITY: number = 0.62;

interface TrafficFlowOverlayProps {
    readonly layout: RoadRenderLayout;
}

/**
 * Tints each travel direction and intersection by its recent flow efficiency.
 */
export function TrafficFlowOverlay({
    layout,
}: TrafficFlowOverlayProps): ReactElement | null {
    const isVisible: boolean = useHudStore(
        (state) => state.isTrafficFlowVisible,
    );

    return isVisible ? <TrafficFlowSurfaces layout={layout} /> : null;
}

/**
 * Subscribes to the statistics only while the overlay is shown.
 *
 * It keeps the geometry until the road network changes; new statistics only
 * replace the colours.
 */
function TrafficFlowSurfaces({
    layout,
}: TrafficFlowOverlayProps): ReactElement {
    const directions = useTrafficStatisticsStore(
        (state) => state.snapshot?.directionEfficiencies ?? EMPTY_EFFICIENCIES,
    );
    const intersections = useTrafficStatisticsStore(
        (state) =>
            state.snapshot?.intersectionEfficiencies ?? EMPTY_EFFICIENCIES,
    );
    const patches: readonly TrafficFlowPatch[] = useMemo(
        () => createTrafficFlowPatches(layout),
        [layout],
    );
    useResourceDisposal(patches, disposeTrafficFlowPatches);

    return (
        <group>
            {patches.map(({ geometry, key, renderOrder, source }) => (
                <TrafficFlowSurface
                    key={key}
                    color={getTrafficFlowColor(
                        (source.kind === 'direction'
                            ? directions
                            : intersections
                        ).get(source.id),
                    )}
                    geometry={geometry}
                    renderOrder={renderOrder}
                />
            ))}
        </group>
    );
}

interface TrafficFlowSurfaceProps {
    readonly color: string;
    readonly geometry: BufferGeometry;
    readonly renderOrder: number;
}

/**
 * Custom blending keeps the material in the opaque pass. The render order can
 * then place the tint after the asphalt and before the markings on it, so no
 * height difference is needed that would flicker at a distance.
 */
const TrafficFlowSurface = memo(function TrafficFlowSurface({
    color,
    geometry,
    renderOrder,
}: TrafficFlowSurfaceProps): ReactElement {
    return (
        <mesh
            geometry={geometry}
            raycast={ignoreRaycast}
            renderOrder={renderOrder}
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
