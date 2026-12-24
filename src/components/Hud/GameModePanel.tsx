import type { ReactElement } from 'react';
import { NORTH_VILLAGE } from '#/gameplay/northVillage';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { HudPanel } from '#/components/Hud/HudPanel';
import styles from './GameModePanel.module.css';

interface GameModePanelProps {
    readonly isTrafficLocationsVisible: boolean;
    readonly onToggleTrafficLocations: () => void;
}

/**
 * Selects the scenario and confirms actions that discard its current edits.
 */
export function GameModePanel({
    isTrafficLocationsVisible,
    onToggleTrafficLocations,
}: GameModePanelProps): ReactElement {
    const mode = useGameModeStore((state) => state.mode);
    const scenarioName = useGameModeStore((state) => state.scenario.name);
    const isAutonomousLaneChangingEnabled = useGameModeStore(
        (state) => state.isAutonomousLaneChangingEnabled,
    );
    const setAutonomousLaneChangingEnabled = useGameModeStore(
        (state) => state.setAutonomousLaneChangingEnabled,
    );
    const loadScenario = useGameModeStore((state) => state.loadScenario);
    const restartScenario = useGameModeStore((state) => state.restartScenario);
    const returnToSandbox = useGameModeStore((state) => state.returnToSandbox);

    return (
        <HudPanel title="Game mode" className={styles.root}>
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
                <button
                    type="button"
                    onClick={() => {
                        if (
                            window.confirm(
                                'Load North Village? Current traffic will be reset. Your Sandbox roads will be preserved.',
                            )
                        ) {
                            loadScenario(NORTH_VILLAGE);
                        }
                    }}
                >
                    Load North Village
                </button>
            ) : (
                <>
                    <p>{scenarioName}</p>
                    <label className={styles.visibilityToggle}>
                        <input
                            checked={isTrafficLocationsVisible}
                            onChange={onToggleTrafficLocations}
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
