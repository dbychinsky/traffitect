import type { ChangeEvent, ReactElement } from 'react';
import {
    type RouteSelectionMode,
    type VehicleRouteSlot,
    type RouteSlotId,
} from '#/state/vehicleRoutingStore';
import type { VehicleRouteCount } from '#/state/vehicleDemoStore';
import { MAX_ROUTE_VEHICLE_COUNT } from '#/traffic/vehicles/vehicleSpawning';
import styles from './RouteControls.module.css';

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

/** Renders endpoint and fleet controls for one configured route slot. */
export function RouteSlotControl({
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

function getRouteStatusLabel(status: VehicleRouteSlot['status']): string {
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
