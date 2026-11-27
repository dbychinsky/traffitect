import type {
    PointerEvent as ReactPointerEvent,
    ReactElement,
    ReactNode,
    WheelEvent,
} from 'react';
import styles from './Hud.module.css';

interface HudPanelProps {
    readonly children: ReactNode;
    readonly className?: string;
    readonly isHeaderHidden?: boolean;
    readonly title: string;
    readonly trailingAction?: ReactNode;
}

/**
 * Provides an isolated, compact window shell for HUD controls.
 */
export function HudPanel({
    children,
    className,
    isHeaderHidden = false,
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
            onPointerDown={isolatePointer}
            onPointerMove={isolatePointer}
            onWheel={isolatePointer}
        >
            {isHeaderHidden ? null : (
                <header className={styles.panelHeader}>
                    <h2>{title}</h2>
                    {trailingAction}
                </header>
            )}
            {children}
        </section>
    );
}
