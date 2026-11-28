import type { ReactElement } from 'react';
import { InterfaceModeControl } from '#/components/Hud/InterfaceModeControl';
import { getHudLayoutBucket } from '#/components/Hud/hudWindowLayout';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useHudWindowStore } from '#/state/hudWindowStore';
import { useTouchGestureStore } from '#/state/touchGestureStore';
import styles from './MobileOptionsPanel.module.css';

/**
 * Provides mobile access to interface and touch construction preferences.
 */
export function MobileOptionsPanel(): ReactElement {
    const mode = useConstructionInputStore((state) => state.mode);
    const offsetDistance: number = useConstructionInputStore(
        (state) => state.offsetDistance,
    );
    const isPointerVisible: boolean = useConstructionInputStore(
        (state) => state.isPointerVisible,
    );
    const selectMode = useConstructionInputStore((state) => state.selectMode);
    const setOffsetDistance = useConstructionInputStore(
        (state) => state.setOffsetDistance,
    );
    const setPointerVisible = useConstructionInputStore(
        (state) => state.setPointerVisible,
    );
    const isTouchGestureActive = useTouchGestureStore(
        (state) => state.isActive,
    );
    const interfaceLayout = useInterfaceLayout();
    const resetLayout = useHudWindowStore((state) => state.resetLayout);
    const layoutBucket: string = getHudLayoutBucket(
        interfaceLayout,
        window.innerWidth,
        window.innerHeight,
    );

    return (
        <ManagedHudPanel
            className={styles.root}
            defaultPosition={{ x: 8, y: 72 }}
            title="Options"
            windowId="touch-settings"
        >
            <div className={styles.modeOptions}>
                <button
                    aria-pressed={mode === 'offset-pointer'}
                    disabled={isTouchGestureActive}
                    type="button"
                    onClick={() => selectMode('offset-pointer')}
                >
                    Offset pointer
                </button>
                <button
                    aria-pressed={mode === 'fixed-crosshair'}
                    disabled={isTouchGestureActive}
                    type="button"
                    onClick={() => selectMode('fixed-crosshair')}
                >
                    Fixed crosshair
                </button>
            </div>
            <button
                aria-pressed={isPointerVisible}
                className={styles.pointerVisibility}
                type="button"
                onClick={() => setPointerVisible(!isPointerVisible)}
            >
                {isPointerVisible ? 'Hide pointer' : 'Show pointer'}
            </button>
            {mode === 'offset-pointer' ? (
                <div className={styles.offsetControl}>
                    <span>Offset {offsetDistance} px</span>
                    <button
                        aria-label="Decrease pointer offset"
                        disabled={offsetDistance <= 48}
                        type="button"
                        onClick={() => setOffsetDistance(offsetDistance - 8)}
                    >
                        −
                    </button>
                    <button
                        aria-label="Increase pointer offset"
                        disabled={offsetDistance >= 120}
                        type="button"
                        onClick={() => setOffsetDistance(offsetDistance + 8)}
                    >
                        +
                    </button>
                </div>
            ) : null}
            <InterfaceModeControl />
            <button
                className={styles.resetLayout}
                type="button"
                onClick={() => resetLayout(layoutBucket)}
            >
                Reset layout
            </button>
        </ManagedHudPanel>
    );
}
