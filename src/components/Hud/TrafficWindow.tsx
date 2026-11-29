import type { ReactElement } from 'react';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import { HudPanel } from '#/components/Hud/HudPanel';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import { RouteControls } from '#/components/RouteControls/RouteControls';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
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
export function TrafficWindow({
    className,
    defaultCollapsed = false,
    isCompact = false,
}: {
    readonly className?: string;
    readonly defaultCollapsed?: boolean;
    readonly isCompact?: boolean;
}): ReactElement {
    const interfaceLayout = useInterfaceLayout();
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
    const panelClassName: string =
        className === undefined ? styles.root : `${styles.root} ${className}`;
    const trailingAction = (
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
    );
    const content = isCompact ? null : isCollapsed ? (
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
                <span className={styles.countLabel}>Active vehicles</span>
            </div>
            {canPause || canResume ? (
                <HudIconButton
                    ariaLabel={
                        canPause ? 'Pause simulation' : 'Resume simulation'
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
    );

    if (isCompact) {
        return (
            <HudPanel
                className={panelClassName}
                title="Traffic"
                trailingAction={trailingAction}
            >
                {content}
            </HudPanel>
        );
    }

    return (
        <ManagedHudPanel
            className={panelClassName}
            defaultCollapsed={defaultCollapsed}
            defaultPosition={
                interfaceLayout === 'mobile'
                    ? { x: 8, y: 72 }
                    : { x: 1032, y: 60 }
            }
            windowId="traffic"
            title="Traffic"
            headerAction={trailingAction}
        >
            {content}
        </ManagedHudPanel>
    );
}
