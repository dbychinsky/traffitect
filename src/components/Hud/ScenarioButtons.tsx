import type { ReactElement } from 'react';
import { SCENARIOS } from '#/gameplay/scenarios';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { runWithLoading } from '#/state/loadingStore';
import styles from './ScenarioButtons.module.css';

/** Provides direct access to the bundled scenarios. */
export function ScenarioButtons(): ReactElement {
    return (
        <nav className={styles.root} aria-label="Scenarios">
            {SCENARIOS.map((scenario) => (
                <button
                    key={scenario.id}
                    type="button"
                    onClick={() =>
                        void runWithLoading(`Loading ${scenario.name}…`, () =>
                            useGameModeStore.getState().loadScenario(scenario),
                        )
                    }
                >
                    {scenario.name}
                </button>
            ))}
        </nav>
    );
}
