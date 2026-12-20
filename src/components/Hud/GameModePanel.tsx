import type { ReactElement } from 'react';
import { MORNING_RUSH } from '#/gameplay/morningRush';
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
    const isAutonomousLaneChangingEnabled = useGameModeStore(
        (state) => state.isAutonomousLaneChangingEnabled,
    );
    const setAutonomousLaneChangingEnabled = useGameModeStore(
        (state) => state.setAutonomousLaneChangingEnabled,
    );
    const loadMorningRush = useGameModeStore((state) => state.loadMorningRush);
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
                                'Load Morning Rush? Current traffic will be reset. Your Sandbox roads will be preserved.',
                            )
                        ) {
                            loadMorningRush();
                        }
                    }}
                >
                    Load Morning Rush
                </button>
            ) : (
                <>
                    <p>{MORNING_RUSH.name}</p>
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
                                    'Restart Morning Rush? Scenario edits and traffic will be lost.',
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
