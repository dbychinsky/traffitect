import type { ReactElement } from 'react';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import { HudPanel } from '#/components/Hud/HudPanel';
import { RouteControls } from '#/components/RouteControls/RouteControls';
import {
    useVehicleDemoStore,
    type VehicleDemoCommand,
    type VehicleDemoStatus,
    type VehicleTrafficMode,
} from '#/state/vehicleDemoStore';
import { useHudStore } from '#/state/hudStore';
import { MAXIMUM_AUTOMATIC_VEHICLE_COUNT } from '#/traffic/vehicles/automaticTrafficGenerator';
import styles from './TrafficWindow.module.css';

/**
 * Provides a collapsible edge window for existing manual and automatic traffic.
 *
 * The collapsed view shows the active vehicle count and the existing
 * pause or resume command. The expanded view embeds every traffic control.
 */
export function TrafficWindow(): ReactElement {
    const activeVehicleCount: number = useVehicleDemoStore(
        (state) => state.activeVehicleCount,
    );
    const trafficMode: VehicleTrafficMode = useVehicleDemoStore(
        (state) => state.trafficMode,
    );
    const vehicleStatus: VehicleDemoStatus = useVehicleDemoStore(
        (state) => state.status,
    );
    const requestCommand: (
        command: Exclude<VehicleDemoCommand, 'none'>,
    ) => void = useVehicleDemoStore((state) => state.requestCommand);
    const isCollapsed: boolean = useHudStore(
        (state) => state.isTrafficPanelCollapsed,
    );
    const togglePanel: () => void = useHudStore(
        (state) => state.toggleTrafficPanel,
    );
    const canPause: boolean =
        vehicleStatus === 'running' || vehicleStatus === 'spawn-blocked';
    const canResume: boolean = vehicleStatus === 'paused';

    return (
        <HudPanel
            className={styles.root}
            title="Traffic"
            trailingAction={
                <HudIconButton
                    ariaLabel={
                        isCollapsed
                            ? 'Expand traffic window'
                            : 'Collapse traffic window'
                    }
                    icon={isCollapsed ? 'chevron-down' : 'chevron-up'}
                    isExpanded={!isCollapsed}
                    isSmall
                    onClick={togglePanel}
                />
            }
        >
            {isCollapsed ? (
                <div className={styles.summary}>
                    <div className={styles.count}>
                        <output
                            aria-label="Active vehicles"
                            className={styles.countValue}
                        >
                            {activeVehicleCount}
                            {trafficMode === 'automatic'
                                ? ` / ${MAXIMUM_AUTOMATIC_VEHICLE_COUNT}`
                                : null}
                        </output>
                        <span className={styles.countLabel}>
                            Active vehicles
                        </span>
                    </div>
                    {canPause || canResume ? (
                        <HudIconButton
                            ariaLabel={
                                canPause
                                    ? 'Pause simulation'
                                    : 'Resume simulation'
                            }
                            icon={canPause ? 'pause' : 'play'}
                            onClick={() =>
                                requestCommand(canPause ? 'pause' : 'resume')
                            }
                        />
                    ) : null}
                </div>
            ) : (
                <RouteControls isEmbedded />
            )}
        </HudPanel>
    );
}
