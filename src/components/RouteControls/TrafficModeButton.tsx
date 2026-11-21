import type { ReactElement } from 'react';
import type { VehicleTrafficMode } from '#/state/vehicleDemoStore';

interface TrafficModeButtonProps {
    readonly isActive: boolean;
    readonly mode: VehicleTrafficMode;
    readonly onSelect: (mode: VehicleTrafficMode) => void;
}

/** Renders one selectable traffic mode control. */
export function TrafficModeButton({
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
