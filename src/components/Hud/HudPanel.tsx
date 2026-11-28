import type {
    PointerEvent as ReactPointerEvent,
    ReactElement,
    ReactNode,
    RefObject,
    WheelEvent,
} from 'react';
import styles from './Hud.module.css';

interface HudPanelProps {
    readonly children: ReactNode;
    readonly className?: string;
    readonly headerPointerDown?: (
        event: ReactPointerEvent<HTMLElement>,
    ) => void;
    readonly isHeaderHidden?: boolean;
    readonly panelRef?: RefObject<HTMLElement | null>;
    readonly pointerCancel?: (event: ReactPointerEvent<HTMLElement>) => void;
    readonly pointerLostCapture?: (
        event: ReactPointerEvent<HTMLElement>,
    ) => void;
    readonly pointerMove?: (event: ReactPointerEvent<HTMLElement>) => void;
    readonly pointerUp?: (event: ReactPointerEvent<HTMLElement>) => void;
    readonly title: string;
    readonly trailingAction?: ReactNode;
}

/**
 * Provides an isolated, compact window shell for HUD controls.
 */
export function HudPanel({
    children,
    className,
    headerPointerDown,
    isHeaderHidden = false,
    panelRef,
    pointerCancel,
    pointerLostCapture,
    pointerMove,
    pointerUp,
    title,
    trailingAction,
}: HudPanelProps): ReactElement {
    function isolatePointer(
        event: ReactPointerEvent<HTMLElement> | WheelEvent<HTMLElement>,
    ): void {
        event.stopPropagation();
    }

    return (
        <section
            aria-label={title}
            className={
                className === undefined
                    ? styles.panel
                    : `${styles.panel} ${className}`
            }
            ref={panelRef}
            onPointerDown={isolatePointer}
            onPointerMove={(event) => {
                isolatePointer(event);
                pointerMove?.(event);
            }}
            onPointerCancel={pointerCancel}
            onLostPointerCapture={pointerLostCapture}
            onPointerUp={pointerUp}
            onWheel={isolatePointer}
        >
            {isHeaderHidden ? null : (
                <header
                    className={`${styles.panelHeader} hud-panel-header`}
                    onPointerDown={headerPointerDown}
                >
                    <h2>{title}</h2>
                    {trailingAction}
                </header>
            )}
            {children}
        </section>
    );
}
