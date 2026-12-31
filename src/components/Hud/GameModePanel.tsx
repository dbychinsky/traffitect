import type { ReactElement } from 'react';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { HudPanel } from '#/components/Hud/HudPanel';
import { runWithLoading } from '#/state/loadingStore';
import styles from './GameModePanel.module.css';

interface GameModePanelProps {
    readonly className?: string;
    readonly onModeChange?: () => void;
}

/**
 * Selects the scenario and confirms actions that discard its current edits.
 */
export function GameModePanel({
    className,
    onModeChange,
}: GameModePanelProps): ReactElement {
    const mode = useGameModeStore((state) => state.mode);
    const scenarioName = useGameModeStore((state) => state.scenario.name);
    const isAutonomousLaneChangingEnabled = useGameModeStore(
        (state) => state.isAutonomousLaneChangingEnabled,
    );
    const setAutonomousLaneChangingEnabled = useGameModeStore(
        (state) => state.setAutonomousLaneChangingEnabled,
    );
    const isTrafficLocationsVisible = useGameModeStore(
        (state) => state.isTrafficLocationsVisible,
    );
    const toggleTrafficLocations = useGameModeStore(
        (state) => state.toggleTrafficLocations,
    );
    const restartScenario = useGameModeStore((state) => state.restartScenario);
    const returnToSandbox = useGameModeStore((state) => state.returnToSandbox);

    return (
        <HudPanel
            title="Game mode"
            className={
                className === undefined
                    ? styles.root
                    : `${styles.root} ${className}`
            }
        >
            <label className={styles.visibilityToggle}>
                <input
                    checked={isAutonomousLaneChangingEnabled}
                    onChange={(event) =>
                        setAutonomousLaneChangingEnabled(
                            event.currentTarget.checked,
                        )
                    }
                    type="checkbox"
                />
                Autonomous lane changes (experimental)
            </label>
            {mode === 'scenario' ? (
                <>
                    <label className={styles.visibilityToggle}>
                        <input
                            checked={isTrafficLocationsVisible}
                            onChange={toggleTrafficLocations}
                            type="checkbox"
                        />
                        Show traffic locations
                    </label>
                    <button
                        type="button"
                        onClick={() => {
                            if (
                                window.confirm(
                                    `Restart ${scenarioName}? Scenario edits and traffic will be lost.`,
                                )
                            ) {
                                void runWithLoading(
                                    'Restarting scenario…',
                                    restartScenario,
                                );
                                onModeChange?.();
                            }
                        }}
                    >
                        Restart scenario
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            if (
                                window.confirm(
                                    'Return to Sandbox? Scenario edits and traffic will be lost.',
                                )
                            ) {
                                void runWithLoading(
                                    'Loading Sandbox…',
                                    returnToSandbox,
                                );
                                onModeChange?.();
                            }
                        }}
                    >
                        Return to Sandbox
                    </button>
                </>
            ) : null}
        </HudPanel>
    );
}
