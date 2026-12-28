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
    type ScenarioGoalOutcome,
    type ScenarioGoalProgress,
    type ScenarioGoals,
} from '#/gameplay/scenarioGoals';
import {
    restartScenarioAttempt,
    useScenarioGoalStore,
} from '#/gameplay/scenarioGoalStore';
import styles from './ScenarioGoalsPanel.module.css';

/**
 * Shows the goals of the active scenario, the progress, and the result.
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
    const outcome = useScenarioGoalStore((state) => state.outcome);
    const progress = useScenarioGoalStore((state) => state.progress);

    return (
        <div className={styles.content}>
            <p className={styles.status} data-outcome={outcome} role="status">
                {getOutcomeMessage(outcome, goals, progress)}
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
                    <dt>Time left</dt>
                    <dd>
                        {formatDuration(
                            Math.max(
                                goals.timeLimitSeconds -
                                    progress.simulationSeconds,
                                0,
                            ),
                        )}
                    </dd>
                </div>
            </dl>
            {outcome === 'active' ? null : (
                <button
                    className={styles.retry}
                    type="button"
                    onClick={restartScenarioAttempt}
                >
                    Try again with these roads
                </button>
            )}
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

function getOutcomeMessage(
    outcome: ScenarioGoalOutcome,
    goals: ScenarioGoals,
    progress: ScenarioGoalProgress,
): string {
    switch (outcome) {
        case 'completed':
            return `Goals reached in ${formatDuration(progress.simulationSeconds)}.`;
        case 'failed':
            return 'Time is up. Improve the roads and try again.';
        case 'invalid':
            return `This attempt does not count. Goals need running automatic traffic with ${goals.trafficIntensity} intensity and the default demand.`;
        case 'active':
            return progress.simulationSeconds === 0
                ? 'Improve the roads, then start the simulation.'
                : 'Reach both goals at the same time.';
    }
}
