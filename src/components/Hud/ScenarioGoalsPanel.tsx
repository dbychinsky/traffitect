import type { ReactElement } from 'react';
import { MOBILE_HUD_WINDOW_POSITION } from '#/components/Hud/hudWindowLayout';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import {
    formatDuration,
    formatEfficiency,
} from '#/components/Hud/trafficStatisticsFormat';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import {
    isEfficiencyGoalMet,
    isTripGoalMet,
    type ScenarioGoals,
} from '#/gameplay/scenarioGoals';
import { useScenarioGoalStore } from '#/gameplay/scenarioGoalStore';
import styles from './ScenarioGoalsPanel.module.css';

/**
 * Shows the goals of the active scenario and the progress toward them.
 */
export function ScenarioGoalsPanel({
    onClose,
}: {
    readonly onClose?: () => void;
}): ReactElement | null {
    const goals: ScenarioGoals | undefined = useScenarioGoalStore(
        (state) => state.scenario?.goals,
    );
    const isMobile: boolean = useInterfaceLayout() === 'mobile';

    return goals === undefined ? null : (
        <ManagedHudPanel
            className={styles.root}
            defaultPosition={isMobile ? MOBILE_HUD_WINDOW_POSITION : undefined}
            title="Goals"
            windowId="scenario-goals"
            onClose={onClose}
        >
            <ScenarioGoalsContent goals={goals} />
        </ManagedHudPanel>
    );
}

function ScenarioGoalsContent({
    goals,
}: {
    readonly goals: ScenarioGoals;
}): ReactElement {
    const areReached: boolean = useScenarioGoalStore(
        (state) => state.areReached,
    );
    const progress = useScenarioGoalStore((state) => state.progress);

    return (
        <div className={styles.content}>
            <p
                className={styles.status}
                data-reached={areReached}
                role="status"
            >
                {areReached
                    ? 'Goals reached. Keep improving the network as long as you like.'
                    : 'Improve the network at your own pace.'}
            </p>
            <dl className={styles.goals}>
                <Goal
                    label="Completed trips"
                    isMet={isTripGoalMet(goals, progress)}
                    ratio={progress.completedTrips / goals.completedTrips}
                    value={`${progress.completedTrips} / ${goals.completedTrips}`}
                />
                <Goal
                    label="Flow in the last minute"
                    isMet={isEfficiencyGoalMet(goals, progress)}
                    ratio={(progress.efficiency ?? 0) / goals.minimumEfficiency}
                    value={`${formatEfficiency(progress.efficiency)} / ${formatEfficiency(goals.minimumEfficiency)}`}
                />
                <div className={styles.time}>
                    <dt>Simulation time</dt>
                    <dd>{formatDuration(progress.simulationSeconds)}</dd>
                </div>
            </dl>
        </div>
    );
}

function Goal({
    isMet,
    label,
    ratio,
    value,
}: {
    readonly isMet: boolean;
    readonly label: string;
    readonly ratio: number;
    readonly value: string;
}): ReactElement {
    return (
        <div className={styles.goal} data-met={isMet}>
            <dt>{label}</dt>
            <dd>
                {value}
                {isMet ? (
                    <span aria-label="reached" role="img">
                        {' '}
                        ✓
                    </span>
                ) : null}
            </dd>
            <span aria-hidden="true" className={styles.track}>
                <span
                    className={styles.fill}
                    style={{ width: `${Math.min(ratio, 1) * 100}%` }}
                />
            </span>
        </div>
    );
}
