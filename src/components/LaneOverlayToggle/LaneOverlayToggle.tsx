import type { ReactElement } from 'react';
import styles from './LaneOverlayToggle.module.css';

interface LaneOverlayToggleProps {
    readonly isEnabled: boolean;
    readonly onToggle: () => void;
}

/**
 * Toggles the development lane geometry overlay.
 */
export function LaneOverlayToggle({
    isEnabled,
    onToggle,
}: LaneOverlayToggleProps): ReactElement {
    return (
        <button
            aria-label="Toggle lane overlay"
            aria-pressed={isEnabled}
            className={`${styles.root} lane-overlay-toggle`}
            type="button"
            onClick={onToggle}
        >
            Lane overlay
        </button>
    );
}
