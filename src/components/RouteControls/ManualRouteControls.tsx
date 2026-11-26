import type { ChangeEvent, ReactElement } from 'react';
import {
    type VehicleDemoCommand,
    type VehicleDemoStatus,
    type VehicleRouteCount,
} from '#/state/vehicleDemoStore';
import {
    type RouteSelectionMode,
    type RouteSlotId,
    type VehicleRouteSlot,
} from '#/state/vehicleRoutingStore';
import { LeaderControls } from '#/components/RouteControls/LeaderControls';
import { RouteSlotControl } from '#/components/RouteControls/RouteSlotControl';
import { MAX_ROUTE_VEHICLE_COUNT } from '#/traffic/vehicles/vehicleSpawning';
import styles from './RouteControls.module.css';

const ROUTE_SLOT_IDS: readonly RouteSlotId[] = ['a', 'b'];

interface ManualRouteControlsProps {
    readonly activeSlot: RouteSlotId;
    readonly canPause: boolean;
    readonly canResume: boolean;
    readonly canStartBoth: boolean;
    readonly isDevelopment: boolean;
    readonly isLeaderStopped: boolean;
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
    readonly shouldShowActiveControls: boolean;
    readonly slots: Readonly<Record<RouteSlotId, VehicleRouteSlot>>;
    readonly vehicleStatus: VehicleDemoStatus;
}

/** Renders controls for manually configured route slots. */
export function ManualRouteControls({
    activeSlot,
    canPause,
    canResume,
    canStartBoth,
    isDevelopment,
    isLeaderStopped,
    requestCommand,
    requestSpawn,
    routeCounts,
    selectionMode,
    setActiveSlot,
    setRouteCount,
    setSelectionMode,
    shouldShowActiveControls,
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
        event: ChangeEvent<HTMLInputElement>,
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
                        disabled={
                            slots[slot].route === null ||
                            routeCounts[slot] === 0
                        }
                        type="button"
                        onClick={() => requestSpawn([slot])}
                    >
                        Start Route {slot.toUpperCase()}
                    </button>
                ))}
                {shouldShowActiveControls ? (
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
                {isDevelopment && shouldShowActiveControls ? (
                    <LeaderControls
                        canResume={
                            isLeaderStopped &&
                            (vehicleStatus === 'running' ||
                                vehicleStatus === 'spawn-blocked')
                        }
                        canStop={
                            !isLeaderStopped &&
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

function isVehicleRouteCount(value: number): value is VehicleRouteCount {
    return (
        Number.isInteger(value) &&
        value >= 0 &&
        value <= MAX_ROUTE_VEHICLE_COUNT &&
        value % 5 === 0
    );
}
