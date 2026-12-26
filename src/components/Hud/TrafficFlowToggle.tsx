import type { ReactElement } from 'react';
import { RoadIcon } from '#/components/RoadToolbar/RoadIcon';
import { useHudStore } from '#/state/hudStore';

/**
 * Shows or hides the flow efficiency colours on the roads.
 */
export function TrafficFlowToggle({
    className,
}: {
    readonly className: string;
}): ReactElement {
    const isVisible: boolean = useHudStore(
        (state) => state.isTrafficFlowVisible,
    );
    const toggle = useHudStore((state) => state.toggleTrafficFlow);

    return (
        <button
            aria-label="Traffic flow overlay"
            aria-pressed={isVisible}
            className={className}
            title="Traffic flow overlay"
            type="button"
            onClick={toggle}
        >
            <RoadIcon kind="flow-overlay" />
        </button>
    );
}
