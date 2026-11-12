import type { ReactElement } from 'react';
import {
    useVehicleDemoStore,
    type VehicleFleetSize,
    type VehicleDemoStatus,
} from '#/state/vehicleDemoStore';
import {
    useVehicleRoutingStore,
    type RouteSelectionMode,
    type VehicleRoutingStatus,
} from '#/state/vehicleRoutingStore';
import styles from './RouteControls.module.css';

/** Renders compact controls for selecting and running the vehicle fleet route. */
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
    const fleetSize = useVehicleDemoStore((state) => state.fleetSize);
    const leaderStopped = useVehicleDemoStore((state) => state.leaderStopped);
    const setFleetSize = useVehicleDemoStore((state) => state.setFleetSize);
    const vehicleStatus = useVehicleDemoStore((state) => state.status);
    const isDevelopment: boolean = import.meta.env.DEV;
    const canStart: boolean =
        route !== null &&
        vehicleStatus !== 'running' &&
        vehicleStatus !== 'paused' &&
        vehicleStatus !== 'spawn-blocked';
    const canPause: boolean =
        vehicleStatus === 'running' || vehicleStatus === 'spawn-blocked';
    const canResume: boolean = vehicleStatus === 'paused';
    const showActiveControls: boolean =
        vehicleStatus === 'running' ||
        vehicleStatus === 'paused' ||
        vehicleStatus === 'completed' ||
        vehicleStatus === 'spawn-blocked';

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
                    leaderStopped,
                )}
            </p>
            <FleetSizeControl
                disabled={showActiveControls}
                fleetSize={fleetSize}
                onChange={setFleetSize}
            />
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
                    Start vehicles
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
                {isDevelopment && showActiveControls ? (
                    <LeaderControls
                        canResume={
                            leaderStopped &&
                            (vehicleStatus === 'running' ||
                                vehicleStatus === 'spawn-blocked')
                        }
                        canStop={
                            !leaderStopped &&
                            (vehicleStatus === 'running' ||
                                vehicleStatus === 'spawn-blocked')
                        }
                        onResume={() => requestCommand('resume-leader')}
                        onStop={() => requestCommand('stop-leader')}
                    />
                ) : null}
            </div>
        </section>
    );
}

interface LeaderControlsProps {
    readonly canResume: boolean;
    readonly canStop: boolean;
    readonly onResume: () => void;
    readonly onStop: () => void;
}

function LeaderControls({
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

interface FleetSizeControlProps {
    readonly disabled: boolean;
    readonly fleetSize: VehicleFleetSize;
    readonly onChange: (fleetSize: VehicleFleetSize) => void;
}

function FleetSizeControl({
    disabled,
    fleetSize,
    onChange,
}: FleetSizeControlProps): ReactElement {
    return (
        <div className={styles.fleetSize} aria-label="Vehicle count">
            <span className={styles.selectionLabel}>Vehicles</span>
            <div className={styles.fleetSizeOptions}>
                <button
                    aria-label="Five vehicles"
                    aria-pressed={fleetSize === 5}
                    disabled={disabled}
                    type="button"
                    onClick={() => onChange(5)}
                >
                    5
                </button>
                <button
                    aria-label="Ten vehicles"
                    aria-pressed={fleetSize === 10}
                    disabled={disabled}
                    type="button"
                    onClick={() => onChange(10)}
                >
                    10
                </button>
            </div>
        </div>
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
    leaderStopped: boolean,
): string {
    if (leaderStopped && vehicleStatus === 'running') {
        return 'Leader stopped';
    }

    if (vehicleStatus === 'running') {
        return 'Vehicles moving';
    }

    if (vehicleStatus === 'paused') {
        return 'Paused';
    }

    if (vehicleStatus === 'spawn-blocked') {
        return 'Some vehicles could not spawn';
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
            return 'Vehicles moving';
        case 'selecting-destination':
            return 'Select destination point';
        case 'selecting-start':
            return 'Select start point';
        case 'unavailable':
            return 'No legal route';
    }
}
