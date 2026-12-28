import type { ReactElement } from 'react';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { SCENARIOS } from '#/gameplay/scenarios';
import { HudPanel } from '#/components/Hud/HudPanel';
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
    const loadScenario = useGameModeStore((state) => state.loadScenario);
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
            {mode === 'sandbox' ? (
                SCENARIOS.map((scenario) => (
                    <button
                        key={scenario.id}
                        type="button"
                        onClick={() => {
                            if (
                                window.confirm(
                                    `Load ${scenario.name}? Current traffic will be reset. Your Sandbox roads will be preserved.`,
                                )
                            ) {
                                loadScenario(scenario);
                                onModeChange?.();
                            }
                        }}
                    >
                        Load {scenario.name}
                    </button>
                ))
            ) : (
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
                                restartScenario();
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
                                returnToSandbox();
                                onModeChange?.();
                            }
                        }}
                    >
                        Return to Sandbox
                    </button>
                </>
            )}
        </HudPanel>
    );
}
