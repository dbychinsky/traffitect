import type { ReactElement, ReactNode } from 'react';
import styles from './Hud.module.css';

interface HudRightColumnProps {
    readonly children: ReactNode;
}

/**
 * Stacks the status strip and the docked control windows at the right edge.
 */
export function HudRightColumn({
    children,
}: HudRightColumnProps): ReactElement {
    return (
        <div className={`${styles.column} ${styles.rightColumn}`}>
            {children}
        </div>
    );
}
