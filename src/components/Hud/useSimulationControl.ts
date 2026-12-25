import type { RoadIconKind } from '#/components/RoadToolbar/RoadIcon';
import {
    useVehicleDemoStore,
    type VehicleDemoStatus,
    type VehicleTrafficMode,
} from '#/state/vehicleDemoStore';

interface SimulationControl {
    readonly icon: RoadIconKind;
    /** Manual routes start from the Traffic window, not from this control. */
    readonly isAvailable: boolean;
    readonly label: string;
    /** Short description of the current simulation state. */
    readonly statusLabel: string;
    readonly run: () => void;
}

/**
 * Selects the one simulation command that fits the current state, shared by
 * the desktop bar, the mobile bar, and the keyboard shortcut.
 */
export function useSimulationControl(): SimulationControl {
    const status: VehicleDemoStatus = useVehicleDemoStore(
        (state) => state.status,
    );
    const trafficMode: VehicleTrafficMode = useVehicleDemoStore(
        (state) => state.trafficMode,
    );
    const requestCommand = useVehicleDemoStore((state) => state.requestCommand);

    if (status === 'running' || status === 'spawn-blocked') {
        return {
            icon: 'pause',
            isAvailable: true,
            label: 'Pause simulation',
            run: () => requestCommand('pause'),
            statusLabel: 'Running',
        };
    }
    if (status === 'paused') {
        return {
            icon: 'play',
            isAvailable: true,
            label: 'Resume simulation',
            run: () => requestCommand('resume'),
            statusLabel: 'Paused',
        };
    }

    const isAvailable: boolean = trafficMode === 'automatic';
    return {
        icon: 'play',
        isAvailable,
        label: 'Start simulation',
        run: () => {
            if (isAvailable) requestCommand('start-automatic');
        },
        statusLabel: 'Stopped',
    };
}
