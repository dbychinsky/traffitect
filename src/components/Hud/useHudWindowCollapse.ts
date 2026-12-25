import {
    getHudLayoutBucket,
    type HudWindowId,
} from '#/components/Hud/hudWindowLayout';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import { useHudWindowStore } from '#/state/hudWindowStore';

interface HudWindowCollapse {
    /** Persisted layout of the current screen form. */
    readonly bucket: string;
    readonly isCollapsed: boolean;
    readonly setCollapsed: (isCollapsed: boolean) => void;
}

/**
 * Shares the persisted collapse state of one window between the window and the
 * buttons that open it.
 */
export function useHudWindowCollapse(
    windowId: HudWindowId,
    defaultCollapsed: boolean,
): HudWindowCollapse {
    const bucket: string = getHudLayoutBucket(
        useInterfaceLayout(),
        window.innerWidth,
        window.innerHeight,
    );
    const isCollapsed: boolean = useHudWindowStore(
        (state) =>
            state.layouts[bucket]?.collapsed[windowId] ?? defaultCollapsed,
    );
    const setWindowCollapsed = useHudWindowStore((state) => state.setCollapsed);

    return {
        bucket,
        isCollapsed,
        setCollapsed: (nextCollapsed) =>
            setWindowCollapsed(bucket, windowId, nextCollapsed),
    };
}
