import type { ReactElement } from 'react';
import styles from './RouteControls.module.css';

interface LeaderControlsProps {
    readonly canResume: boolean;
    readonly canStop: boolean;
    readonly onResume: () => void;
    readonly onStop: () => void;
}

/** Renders development-only controls for the leading vehicle. */
export function LeaderControls({
    canResume,
    canStop,
    onResume,
    onStop,
}: LeaderControlsProps): ReactElement {
    return (
        <div className={styles.leaderControls} aria-label="Leader controls">
            <button disabled={!canStop} type="button" onClick={onStop}>
                Stop leader
            </button>
            <button disabled={!canResume} type="button" onClick={onResume}>
                Start leader
            </button>
        </div>
    );
}
