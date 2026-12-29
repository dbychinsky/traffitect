import { useMemo, type ReactElement } from 'react';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import {
    resolveTrafficVolume,
    type TrafficVolume,
} from '#/gameplay/trafficVolume';
import {
    useVehicleDemoStore,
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
import { AutomaticTrafficControls } from '#/components/RouteControls/AutomaticTrafficControls';
import { ManualRouteControls } from '#/components/RouteControls/ManualRouteControls';
import { TrafficModeButton } from '#/components/RouteControls/TrafficModeButton';
import styles from './RouteControls.module.css';

interface RouteControlsProps {
    readonly isEmbedded?: boolean;
}

/**
 * Renders compact controls for configuring and running two vehicle routes.
 */
export function RouteControls({
    isEmbedded = false,
}: RouteControlsProps): ReactElement {
    const activeSlot: RouteSlotId = useVehicleRoutingStore(
        (state) => state.activeSlot,
    );
    const selectionMode: RouteSelectionMode = useVehicleRoutingStore(
        (state) => state.selectionMode,
    );
    const setActiveSlot: (slot: RouteSlotId) => void = useVehicleRoutingStore(
        (state) => state.setActiveSlot,
    );
    const setSelectionMode: (selectionMode: RouteSelectionMode) => void =
        useVehicleRoutingStore((state) => state.setSelectionMode);
    const slots: Readonly<Record<RouteSlotId, VehicleRouteSlot>> =
        useVehicleRoutingStore((state) => state.slots);
    const requestCommand: (
        command: Exclude<VehicleDemoCommand, 'none'>,
    ) => void = useVehicleDemoStore((state) => state.requestCommand);
    const requestSpawn: (routeSlots: readonly RouteSlotId[]) => void =
        useVehicleDemoStore((state) => state.requestSpawn);
    const activeVehicleCount: number = useVehicleDemoStore(
        (state) => state.activeVehicleCount,
    );
    const isAutomaticTrafficEnabled: boolean = useVehicleDemoStore(
        (state) => state.automaticTrafficEnabled,
    );
    const setTrafficIntensity: (trafficIntensity: TrafficIntensity) => void =
        useVehicleDemoStore((state) => state.setTrafficIntensity);
    const trafficIntensity: TrafficIntensity = useVehicleDemoStore(
        (state) => state.trafficIntensity,
    );
    const routeCounts: Readonly<Record<RouteSlotId, VehicleRouteCount>> =
        useVehicleDemoStore((state) => state.routeCounts);
    const setRouteCount: (slot: RouteSlotId, count: VehicleRouteCount) => void =
        useVehicleDemoStore((state) => state.setRouteCount);
    const setTrafficMode: (trafficMode: VehicleTrafficMode) => void =
        useVehicleDemoStore((state) => state.setTrafficMode);
    const trafficMode: VehicleTrafficMode = useVehicleDemoStore(
        (state) => state.trafficMode,
    );
    const isLeaderStopped: boolean = useVehicleDemoStore(
        (state) => state.leaderStopped,
    );
    const gameMode = useGameModeStore((state) => state.mode);
    const scenario = useGameModeStore((state) => state.scenario);
    const volume: TrafficVolume = useMemo(
        () => resolveTrafficVolume(gameMode === 'scenario' ? scenario : null),
        [gameMode, scenario],
    );
    const vehicleStatus: VehicleDemoStatus = useVehicleDemoStore(
        (state) => state.status,
    );
    const isDevelopment: boolean = import.meta.env.DEV;
    const activeRoute: VehicleRouteSlot = slots[activeSlot];
    const canStartBoth: boolean =
        slots.a.route !== null &&
        slots.b.route !== null &&
        (routeCounts.a > 0 || routeCounts.b > 0);
    const canPause: boolean =
        vehicleStatus === 'running' || vehicleStatus === 'spawn-blocked';
    const canResume: boolean = vehicleStatus === 'paused';
    const shouldShowActiveControls: boolean =
        vehicleStatus === 'running' ||
        vehicleStatus === 'paused' ||
        vehicleStatus === 'completed' ||
        vehicleStatus === 'spawn-blocked';

    return (
        <section
            aria-label="Vehicle route controls"
            className={`${styles.root} ${isEmbedded ? styles.embedded : ''} route-controls`}
        >
            {isEmbedded ? null : (
                <h2 className={styles.title}>Vehicle routes</h2>
            )}
            <p className={styles.status} role="status">
                {getStatusLabel(
                    activeRoute.status,
                    selectionMode,
                    activeRoute.start !== null,
                    activeRoute.destination !== null,
                    vehicleStatus,
                    isLeaderStopped,
                    activeSlot,
                    trafficMode,
                    isAutomaticTrafficEnabled,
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
                    isLeaderStopped={isLeaderStopped}
                    requestCommand={requestCommand}
                    requestSpawn={requestSpawn}
                    routeCounts={routeCounts}
                    selectionMode={selectionMode}
                    setRouteCount={setRouteCount}
                    setActiveSlot={setActiveSlot}
                    setSelectionMode={setSelectionMode}
                    shouldShowActiveControls={shouldShowActiveControls}
                    slots={slots}
                    vehicleStatus={vehicleStatus}
                />
            ) : (
                <AutomaticTrafficControls
                    activeVehicleCount={activeVehicleCount}
                    canPause={canPause}
                    canResume={canResume}
                    isGenerating={isAutomaticTrafficEnabled}
                    trafficIntensity={trafficIntensity}
                    volume={volume}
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

function getStatusLabel(
    status: VehicleRoutingStatus,
    selectionMode: RouteSelectionMode,
    hasStart: boolean,
    hasDestination: boolean,
    vehicleStatus: VehicleDemoStatus,
    isLeaderStopped: boolean,
    activeSlot: RouteSlotId,
    trafficMode: VehicleTrafficMode,
    isAutomaticTrafficEnabled: boolean,
): string {
    if (trafficMode === 'automatic') {
        return vehicleStatus === 'paused'
            ? 'Automatic traffic paused'
            : isAutomaticTrafficEnabled
              ? 'Automatic traffic generating'
              : 'Automatic traffic stopped';
    }

    if (isLeaderStopped && vehicleStatus === 'running') {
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
