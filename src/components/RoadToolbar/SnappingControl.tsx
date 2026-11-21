import type { ReactElement } from 'react';
import { RoadIcon } from '#/components/RoadToolbar/RoadIcon';
import styles from './RoadToolbar.module.css';

interface SnappingControlProps {
    readonly enabled: boolean;
    readonly onToggle: () => void;
}

/** Renders the road magnet toggle. */
export function SnappingControl({
    enabled,
    onToggle,
}: SnappingControlProps): ReactElement {
    const label: string = enabled
        ? 'Disable road magnet'
        : 'Enable road magnet';

    return (
        <button
            aria-label={label}
            aria-pressed={enabled}
            className={styles.snappingControl}
            title={label}
            type="button"
            onClick={onToggle}
        >
            <RoadIcon kind="magnet" />
            <span className={styles.switchTrack} aria-hidden="true">
                <span className={styles.switchThumb} />
            </span>
        </button>
    );
}
