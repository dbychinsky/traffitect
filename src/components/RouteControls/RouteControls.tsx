import type { ChangeEvent, ReactElement } from 'react';
import {
    useVehicleDemoStore,
    TRAFFIC_INTENSITY_INTERVAL_SECONDS,
    type VehicleDemoCommand,
    type VehicleDemoStatus,
    type VehicleRouteCount,
    type TrafficIntensity,
    type VehicleTrafficMode,
} from '#/state/vehicleDemoStore';
import {
    useVehicleRoutingStore,
    type RouteSelectionMode,
    type RouteSlotId,
    type VehicleRouteSlot,
    type VehicleRoutingStatus,
} from '#/state/vehicleRoutingStore';
import { MAXIMUM_AUTOMATIC_VEHICLE_COUNT } from '#/traffic/vehicles/automaticTrafficGenerator';
import { MAX_ROUTE_VEHICLE_COUNT } from '#/traffic/vehicles/vehicleSpawning';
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
    const activeVehicleCount = useVehicleDemoStore(
        (state) => state.activeVehicleCount,
    );
    const automaticTrafficEnabled = useVehicleDemoStore(
        (state) => state.automaticTrafficEnabled,
    );
    const setTrafficIntensity = useVehicleDemoStore(
        (state) => state.setTrafficIntensity,
    );
    const trafficIntensity = useVehicleDemoStore(
        (state) => state.trafficIntensity,
    );
    const routeCounts = useVehicleDemoStore((state) => state.routeCounts);
    const setRouteCount = useVehicleDemoStore((state) => state.setRouteCount);
    const setTrafficMode = useVehicleDemoStore((state) => state.setTrafficMode);
    const trafficMode = useVehicleDemoStore((state) => state.trafficMode);
    const leaderStopped = useVehicleDemoStore((state) => state.leaderStopped);
    const vehicleStatus = useVehicleDemoStore((state) => state.status);
    const isDevelopment: boolean = import.meta.env.DEV;
    const activeRoute: VehicleRouteSlot = slots[activeSlot];
    const canStartBoth: boolean =
        slots.a.route !== null && slots.b.route !== null;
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
                    trafficMode,
                    automaticTrafficEnabled,
                )}
            </p>
            <div className={styles.slotTabs} aria-label="Traffic mode">
                <TrafficModeButton
                    isActive={trafficMode === 'manual'}
                    mode="manual"
                    onSelect={setTrafficMode}
                />
                <TrafficModeButton
                    isActive={trafficMode === 'automatic'}
                    mode="automatic"
                    onSelect={setTrafficMode}
                />
            </div>
            {trafficMode === 'manual' ? (
                <ManualRouteControls
                    activeSlot={activeSlot}
                    canPause={canPause}
                    canResume={canResume}
                    canStartBoth={canStartBoth}
                    isDevelopment={isDevelopment}
                    leaderStopped={leaderStopped}
                    requestCommand={requestCommand}
                    requestSpawn={requestSpawn}
                    routeCounts={routeCounts}
                    selectionMode={selectionMode}
                    setRouteCount={setRouteCount}
                    setActiveSlot={setActiveSlot}
                    setSelectionMode={setSelectionMode}
                    showActiveControls={showActiveControls}
                    slots={slots}
                    vehicleStatus={vehicleStatus}
                />
            ) : (
                <AutomaticTrafficControls
                    activeVehicleCount={activeVehicleCount}
                    canPause={canPause}
                    canResume={canResume}
                    isGenerating={automaticTrafficEnabled}
                    trafficIntensity={trafficIntensity}
                    onReset={() => requestCommand('reset')}
                    onPauseResume={() =>
                        requestCommand(canPause ? 'pause' : 'resume')
                    }
                    onStart={() => requestCommand('start-automatic')}
                    onStop={() => requestCommand('stop-automatic')}
                    onIntensityChange={setTrafficIntensity}
                />
            )}
        </section>
    );
}

interface TrafficModeButtonProps {
    readonly isActive: boolean;
    readonly mode: VehicleTrafficMode;
    readonly onSelect: (mode: VehicleTrafficMode) => void;
}

function TrafficModeButton({
    isActive,
    mode,
    onSelect,
}: TrafficModeButtonProps): ReactElement {
    return (
        <button
            aria-pressed={isActive}
            type="button"
            onClick={() => onSelect(mode)}
        >
            {mode === 'manual' ? 'Manual routes' : 'Automatic traffic'}
        </button>
    );
}

interface ManualRouteControlsProps {
    readonly activeSlot: RouteSlotId;
    readonly canPause: boolean;
    readonly canResume: boolean;
    readonly canStartBoth: boolean;
    readonly isDevelopment: boolean;
    readonly leaderStopped: boolean;
    readonly requestCommand: (
        command: Exclude<VehicleDemoCommand, 'none'>,
    ) => void;
    readonly requestSpawn: (routeSlots: readonly RouteSlotId[]) => void;
    readonly routeCounts: Readonly<Record<RouteSlotId, VehicleRouteCount>>;
    readonly selectionMode: RouteSelectionMode;
    readonly setActiveSlot: (slot: RouteSlotId) => void;
    readonly setRouteCount: (
        slot: RouteSlotId,
        count: VehicleRouteCount,
    ) => void;
    readonly setSelectionMode: (selectionMode: RouteSelectionMode) => void;
    readonly showActiveControls: boolean;
    readonly slots: Readonly<Record<RouteSlotId, VehicleRouteSlot>>;
    readonly vehicleStatus: VehicleDemoStatus;
}

function ManualRouteControls({
    activeSlot,
    canPause,
    canResume,
    canStartBoth,
    isDevelopment,
    leaderStopped,
    requestCommand,
    requestSpawn,
    routeCounts,
    selectionMode,
    setActiveSlot,
    setRouteCount,
    setSelectionMode,
    showActiveControls,
    slots,
    vehicleStatus,
}: ManualRouteControlsProps): ReactElement {
    function selectEndpoint(
        slot: RouteSlotId,
        endpoint: Exclude<RouteSelectionMode, 'none'>,
    ): void {
        const isSameSelection: boolean =
            activeSlot === slot && selectionMode === endpoint;
        setActiveSlot(slot);
        setSelectionMode(isSameSelection ? 'none' : endpoint);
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
        <>
            <div className={styles.slotTabs} aria-label="Route slots">
                {ROUTE_SLOT_IDS.map((slot) => (
                    <button
                        key={slot}
                        aria-pressed={activeSlot === slot}
                        type="button"
                        onClick={() => setActiveSlot(slot)}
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
        </>
    );
}

interface AutomaticTrafficControlsProps {
    readonly activeVehicleCount: number;
    readonly canPause: boolean;
    readonly canResume: boolean;
    readonly isGenerating: boolean;
    readonly trafficIntensity: TrafficIntensity;
    readonly onReset: () => void;
    readonly onPauseResume: () => void;
    readonly onStart: () => void;
    readonly onStop: () => void;
    readonly onIntensityChange: (intensity: TrafficIntensity) => void;
}

function AutomaticTrafficControls({
    activeVehicleCount,
    canPause,
    canResume,
    isGenerating,
    trafficIntensity,
    onReset,
    onPauseResume,
    onStart,
    onStop,
    onIntensityChange,
}: AutomaticTrafficControlsProps): ReactElement {
    const intervalSeconds: number =
        TRAFFIC_INTENSITY_INTERVAL_SECONDS[trafficIntensity];

    return (
        <div className={styles.automaticControls}>
            <p className={styles.automaticSummary}>
                Active vehicles: {activeVehicleCount} /{' '}
                {MAXIMUM_AUTOMATIC_VEHICLE_COUNT}
            </p>
            <label className={styles.intensity}>
                <span className={styles.selectionLabel}>Intensity</span>
                <select
                    aria-label="Traffic intensity"
                    value={trafficIntensity}
                    onChange={(event) => {
                        const nextIntensity: string = event.target.value;

                        if (isTrafficIntensity(nextIntensity)) {
                            onIntensityChange(nextIntensity);
                        }
                    }}
                >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                </select>
            </label>
            <p className={styles.automaticSummary}>
                Spawn interval: {intervalSeconds} seconds
            </p>
            <div className={styles.actions}>
                <button
                    className={styles.primary}
                    disabled={isGenerating}
                    type="button"
                    onClick={onStart}
                >
                    Start traffic
                </button>
                <button disabled={!isGenerating} type="button" onClick={onStop}>
                    Stop spawning
                </button>
                {canPause || canResume ? (
                    <button type="button" onClick={onPauseResume}>
                        {canPause ? 'Pause' : 'Resume'}
                    </button>
                ) : null}
                <button type="button" onClick={onReset}>
                    Reset vehicles
                </button>
            </div>
        </div>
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
                        { length: MAX_ROUTE_VEHICLE_COUNT },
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
    return (
        Number.isInteger(value) &&
        value >= 1 &&
        value <= MAX_ROUTE_VEHICLE_COUNT
    );
}

function isTrafficIntensity(value: string): value is TrafficIntensity {
    return value === 'low' || value === 'normal' || value === 'high';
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
    trafficMode: VehicleTrafficMode,
    automaticTrafficEnabled: boolean,
): string {
    if (trafficMode === 'automatic') {
        return vehicleStatus === 'paused'
            ? 'Automatic traffic paused'
            : automaticTrafficEnabled
              ? 'Automatic traffic generating'
              : 'Automatic traffic stopped';
    }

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
