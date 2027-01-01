import { NEW_TOWN } from '#/gameplay/newTown';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';

/**
 * Lists the bundled scenarios in the order of the game mode menu.
 */
export const SCENARIOS: readonly ScenarioDefinition[] = Object.freeze([
    NEW_TOWN,
]);
