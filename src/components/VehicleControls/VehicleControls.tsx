import type { ReactElement } from 'react';
import {
    useVehicleDemoStore,
    type VehicleDemoStatus,
} from '#/state/vehicleDemoStore';
import styles from './VehicleControls.module.css';

/** Renders compact development controls for the single demo vehicle. */
export function VehicleControls(): ReactElement {
    const requestCommand = useVehicleDemoStore((state) => state.requestCommand);
    const status: VehicleDemoStatus = useVehicleDemoStore(
        (state) => state.status,
    );
    const canPause: boolean = status === 'running';
    const canResume: boolean = status === 'paused';

    return (
        <section
            aria-label="Vehicle controls"
            className={`${styles.root} vehicle-controls`}
        >
            <p className={styles.status} role="status">
                {getStatusLabel(status)}
            </p>
            <div className={styles.actions}>
                <button type="button" onClick={() => requestCommand('spawn')}>
                    Spawn
                </button>
                <button
                    disabled={!canPause && !canResume}
                    type="button"
                    onClick={() =>
                        requestCommand(canPause ? 'pause' : 'resume')
                    }
                >
                    {canPause ? 'Pause' : 'Resume'}
                </button>
                <button type="button" onClick={() => requestCommand('reset')}>
                    Reset
                </button>
            </div>
        </section>
    );
}

function getStatusLabel(status: VehicleDemoStatus): string {
    switch (status) {
        case 'completed':
            return 'Vehicle arrived';
        case 'paused':
            return 'Vehicle paused';
        case 'running':
            return 'Vehicle moving';
        case 'unavailable':
            return 'No valid vehicle route';
        case 'idle':
            return 'Vehicle ready';
    }
}
