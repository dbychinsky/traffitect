import type { ReactElement, ReactNode } from 'react';
import styles from './Hud.module.css';

interface HudRightColumnProps {
    readonly children: ReactNode;
}

/**
 * Stacks right-edge windows so they size to content and never overlap.
 */
export function HudRightColumn({
    children,
}: HudRightColumnProps): ReactElement {
    return <div className={styles.rightColumn}>{children}</div>;
}
