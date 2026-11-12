import type { ReactElement } from 'react';
import {
    useVehicleDemoStore,
    type VehicleDemoStatus,
} from '#/state/vehicleDemoStore';
import {
    useVehicleRoutingStore,
    type RouteSelectionMode,
    type VehicleRoutingStatus,
} from '#/state/vehicleRoutingStore';
import styles from './RouteControls.module.css';

/** Renders compact controls for selecting and calculating the single vehicle route. */
export function RouteControls(): ReactElement {
    const destination = useVehicleRoutingStore((state) => state.destination);
    const selectionMode = useVehicleRoutingStore(
        (state) => state.selectionMode,
    );
    const setSelectionMode = useVehicleRoutingStore(
        (state) => state.setSelectionMode,
    );
    const start = useVehicleRoutingStore((state) => state.start);
    const route = useVehicleRoutingStore((state) => state.route);
    const status = useVehicleRoutingStore((state) => state.status);
    const requestCommand = useVehicleDemoStore((state) => state.requestCommand);
    const vehicleStatus = useVehicleDemoStore((state) => state.status);
    const canStart: boolean =
        route !== null &&
        vehicleStatus !== 'running' &&
        vehicleStatus !== 'paused';
    const canPause: boolean = vehicleStatus === 'running';
    const canResume: boolean = vehicleStatus === 'paused';
    const showActiveControls: boolean =
        vehicleStatus === 'running' ||
        vehicleStatus === 'paused' ||
        vehicleStatus === 'completed';

    return (
        <section
            aria-label="Vehicle route controls"
            className={`${styles.root} route-controls`}
        >
            <h2 className={styles.title}>Vehicle route</h2>
            <p className={styles.status} role="status">
                {getStatusLabel(
                    status,
                    selectionMode,
                    start !== null,
                    destination !== null,
                    vehicleStatus,
                )}
            </p>
            <div className={styles.selections}>
                <button
                    aria-label={
                        start === null ? 'Select start' : 'Change start'
                    }
                    aria-pressed={selectionMode === 'start'}
                    type="button"
                    onClick={() =>
                        setSelectionMode(getNextMode(selectionMode, 'start'))
                    }
                >
                    <span className={styles.selectionLabel}>Start</span>
                    <span>{start === null ? 'Select point' : 'Selected'}</span>
                </button>
                <button
                    aria-label={
                        destination === null
                            ? 'Select destination'
                            : 'Change destination'
                    }
                    aria-pressed={selectionMode === 'destination'}
                    type="button"
                    onClick={() =>
                        setSelectionMode(
                            getNextMode(selectionMode, 'destination'),
                        )
                    }
                >
                    <span className={styles.selectionLabel}>Destination</span>
                    <span>
                        {destination === null ? 'Select point' : 'Selected'}
                    </span>
                </button>
            </div>
            <div className={styles.actions}>
                <button
                    disabled={!canStart}
                    className={styles.primary}
                    type="button"
                    onClick={() => requestCommand('spawn')}
                >
                    Start vehicle
                </button>
                {showActiveControls ? (
                    <>
                        <button
                            disabled={!canPause && !canResume}
                            type="button"
                            onClick={() =>
                                requestCommand(canPause ? 'pause' : 'resume')
                            }
                        >
                            {canPause ? 'Pause' : 'Resume'}
                        </button>
                        <button
                            type="button"
                            onClick={() => requestCommand('reset')}
                        >
                            Reset
                        </button>
                    </>
                ) : null}
            </div>
        </section>
    );
}

function getNextMode(
    currentMode: RouteSelectionMode,
    requestedMode: Exclude<RouteSelectionMode, 'none'>,
): RouteSelectionMode {
    return currentMode === requestedMode ? 'none' : requestedMode;
}

function getStatusLabel(
    status: VehicleRoutingStatus,
    selectionMode: RouteSelectionMode,
    hasStart: boolean,
    hasDestination: boolean,
    vehicleStatus: VehicleDemoStatus,
): string {
    if (vehicleStatus === 'running') {
        return 'Vehicle moving';
    }

    if (vehicleStatus === 'paused') {
        return 'Paused';
    }

    if (vehicleStatus === 'completed') {
        return 'Arrived';
    }

    if (selectionMode === 'start') {
        return 'Select start point';
    }

    if (selectionMode === 'destination') {
        return 'Select destination';
    }

    if (!hasStart) {
        return 'Select start point';
    }

    if (!hasDestination) {
        return 'Select destination';
    }

    switch (status) {
        case 'idle':
            return 'Select destination';
        case 'invalid':
            return 'Route invalidated by road changes';
        case 'ready':
            return 'Route ready';
        case 'running':
            return 'Vehicle moving';
        case 'selecting-destination':
            return 'Select destination point';
        case 'selecting-start':
            return 'Select start point';
        case 'unavailable':
            return 'No legal route';
    }
}
