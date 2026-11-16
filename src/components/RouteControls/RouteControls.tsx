import type { ChangeEvent, ReactElement } from 'react';
import {
    useVehicleDemoStore,
    type VehicleDemoStatus,
    type VehicleRouteCount,
} from '#/state/vehicleDemoStore';
import {
    useVehicleRoutingStore,
    type RouteSelectionMode,
    type RouteSlotId,
    type VehicleRouteSlot,
    type VehicleRoutingStatus,
} from '#/state/vehicleRoutingStore';
import { MAX_DEMO_VEHICLE_COUNT } from '#/traffic/vehicles/vehicleSpawning';
import styles from './RouteControls.module.css';

const ROUTE_SLOT_IDS: readonly RouteSlotId[] = ['a', 'b'];

/** Renders compact controls for configuring and running two vehicle routes. */
export function RouteControls(): ReactElement {
    const activeSlot = useVehicleRoutingStore((state) => state.activeSlot);
    const selectionMode = useVehicleRoutingStore(
        (state) => state.selectionMode,
    );
    const setActiveSlot = useVehicleRoutingStore(
        (state) => state.setActiveSlot,
    );
    const setSelectionMode = useVehicleRoutingStore(
        (state) => state.setSelectionMode,
    );
    const slots = useVehicleRoutingStore((state) => state.slots);
    const requestCommand = useVehicleDemoStore((state) => state.requestCommand);
    const requestSpawn = useVehicleDemoStore((state) => state.requestSpawn);
    const routeCounts = useVehicleDemoStore((state) => state.routeCounts);
    const setRouteCount = useVehicleDemoStore((state) => state.setRouteCount);
    const leaderStopped = useVehicleDemoStore((state) => state.leaderStopped);
    const vehicleStatus = useVehicleDemoStore((state) => state.status);
    const isDevelopment: boolean = import.meta.env.DEV;
    const activeRoute: VehicleRouteSlot = slots[activeSlot];
    const requestedVehicleCount: number = routeCounts.a + routeCounts.b;
    const canStartBoth: boolean =
        slots.a.route !== null &&
        slots.b.route !== null &&
        requestedVehicleCount <= MAX_DEMO_VEHICLE_COUNT;
    const canPause: boolean =
        vehicleStatus === 'running' || vehicleStatus === 'spawn-blocked';
    const canResume: boolean = vehicleStatus === 'paused';
    const showActiveControls: boolean =
        vehicleStatus === 'running' ||
        vehicleStatus === 'paused' ||
        vehicleStatus === 'completed' ||
        vehicleStatus === 'spawn-blocked';

    function selectEndpoint(
        slot: RouteSlotId,
        endpoint: Exclude<RouteSelectionMode, 'none'>,
    ): void {
        const isSameSelection: boolean =
            activeSlot === slot && selectionMode === endpoint;
        setActiveSlot(slot);
        setSelectionMode(isSameSelection ? 'none' : endpoint);
    }

    function selectSlot(slot: RouteSlotId): void {
        setActiveSlot(slot);
    }

    function changeRouteCount(
        slot: RouteSlotId,
        event: ChangeEvent<HTMLSelectElement>,
    ): void {
        const count: number = Number(event.target.value);

        if (isVehicleRouteCount(count)) {
            setRouteCount(slot, count);
        }
    }

    return (
        <section
            aria-label="Vehicle route controls"
            className={`${styles.root} route-controls`}
        >
            <h2 className={styles.title}>Vehicle routes</h2>
            <p className={styles.status} role="status">
                {getStatusLabel(
                    activeRoute.status,
                    selectionMode,
                    activeRoute.start !== null,
                    activeRoute.destination !== null,
                    vehicleStatus,
                    leaderStopped,
                    activeSlot,
                )}
            </p>
            <div className={styles.slotTabs} aria-label="Route slots">
                {ROUTE_SLOT_IDS.map((slot) => (
                    <button
                        key={slot}
                        aria-pressed={activeSlot === slot}
                        type="button"
                        onClick={() => selectSlot(slot)}
                    >
                        Route {slot.toUpperCase()}
                    </button>
                ))}
            </div>
            <div className={styles.slots}>
                {ROUTE_SLOT_IDS.map((slot) => (
                    <RouteSlotControl
                        key={slot}
                        count={routeCounts[slot]}
                        isActive={activeSlot === slot}
                        selectionMode={selectionMode}
                        slot={slots[slot]}
                        slotId={slot}
                        onCountChange={(event) => changeRouteCount(slot, event)}
                        onSelectEndpoint={(endpoint) =>
                            selectEndpoint(slot, endpoint)
                        }
                    />
                ))}
            </div>
            {requestedVehicleCount > MAX_DEMO_VEHICLE_COUNT ? (
                <p className={styles.feedback}>
                    Route counts exceed the global 10-vehicle limit.
                </p>
            ) : null}
            <div className={styles.actions}>
                <button
                    className={styles.primary}
                    disabled={!canStartBoth}
                    type="button"
                    onClick={() => requestSpawn(ROUTE_SLOT_IDS)}
                >
                    Start both routes
                </button>
                {ROUTE_SLOT_IDS.map((slot) => (
                    <button
                        key={slot}
                        disabled={slots[slot].route === null}
                        type="button"
                        onClick={() => requestSpawn([slot])}
                    >
                        Start Route {slot.toUpperCase()}
                    </button>
                ))}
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

interface RouteSlotControlProps {
    readonly count: VehicleRouteCount;
    readonly isActive: boolean;
    readonly onCountChange: (event: ChangeEvent<HTMLSelectElement>) => void;
    readonly onSelectEndpoint: (
        endpoint: Exclude<RouteSelectionMode, 'none'>,
    ) => void;
    readonly selectionMode: RouteSelectionMode;
    readonly slot: VehicleRouteSlot;
    readonly slotId: RouteSlotId;
}

function RouteSlotControl({
    count,
    isActive,
    onCountChange,
    onSelectEndpoint,
    selectionMode,
    slot,
    slotId,
}: RouteSlotControlProps): ReactElement {
    const label: string = `Route ${slotId.toUpperCase()}`;

    return (
        <fieldset
            className={`${styles.slot} ${isActive ? styles.activeSlot : ''}`}
        >
            <legend>{label}</legend>
            <button
                aria-label={`${label} start ${slot.start === null ? 'selection' : 'change'}`}
                aria-pressed={isActive && selectionMode === 'start'}
                type="button"
                onClick={() => onSelectEndpoint('start')}
            >
                <span className={styles.selectionLabel}>Start</span>
                <span>{slot.start === null ? 'Select point' : 'Selected'}</span>
            </button>
            <button
                aria-label={`${label} destination ${slot.destination === null ? 'selection' : 'change'}`}
                aria-pressed={isActive && selectionMode === 'destination'}
                type="button"
                onClick={() => onSelectEndpoint('destination')}
            >
                <span className={styles.selectionLabel}>Destination</span>
                <span>
                    {slot.destination === null ? 'Select point' : 'Selected'}
                </span>
            </button>
            <label className={styles.count}>
                <span className={styles.selectionLabel}>Vehicles</span>
                <select
                    aria-label={`${label} vehicle count`}
                    value={count}
                    onChange={onCountChange}
                >
                    {Array.from(
                        { length: MAX_DEMO_VEHICLE_COUNT },
                        (_, index) => index + 1,
                    ).map((value) => (
                        <option key={value} value={value}>
                            {value}
                        </option>
                    ))}
                </select>
            </label>
            <span className={styles.slotStatus}>
                {getRouteStatusLabel(slot.status)}
            </span>
        </fieldset>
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

function isVehicleRouteCount(value: number): value is VehicleRouteCount {
    return Number.isInteger(value) && value >= 1 && value <= 10;
}

function getRouteStatusLabel(status: VehicleRoutingStatus): string {
    switch (status) {
        case 'idle':
            return 'Choose both points';
        case 'invalid':
            return 'Invalidated by road changes';
        case 'ready':
            return 'Ready';
        case 'running':
            return 'Running';
        case 'selecting-destination':
            return 'Select destination';
        case 'selecting-start':
            return 'Select start';
        case 'unavailable':
            return 'No legal route';
    }
}

function getStatusLabel(
    status: VehicleRoutingStatus,
    selectionMode: RouteSelectionMode,
    hasStart: boolean,
    hasDestination: boolean,
    vehicleStatus: VehicleDemoStatus,
    leaderStopped: boolean,
    activeSlot: RouteSlotId,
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
        return `Route ${activeSlot.toUpperCase()}: select start point`;
    }

    if (selectionMode === 'destination') {
        return `Route ${activeSlot.toUpperCase()}: select destination point`;
    }

    if (!hasStart) {
        return `Route ${activeSlot.toUpperCase()}: select start point`;
    }

    if (!hasDestination) {
        return `Route ${activeSlot.toUpperCase()}: select destination point`;
    }

    switch (status) {
        case 'idle':
            return `Route ${activeSlot.toUpperCase()}: calculating route`;
        case 'invalid':
            return `Route ${activeSlot.toUpperCase()}: invalidated by road changes`;
        case 'ready':
            return `Route ${activeSlot.toUpperCase()}: ready`;
        case 'running':
            return 'Vehicles moving';
        case 'selecting-destination':
            return `Route ${activeSlot.toUpperCase()}: select destination point`;
        case 'selecting-start':
            return `Route ${activeSlot.toUpperCase()}: select start point`;
        case 'unavailable':
            return `Route ${activeSlot.toUpperCase()}: no legal route`;
    }
}
