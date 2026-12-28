import { NORTH_VILLAGE } from '#/gameplay/northVillage';
import { PINE_CREEK } from '#/gameplay/pineCreek';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';

/**
 * Lists the bundled scenarios in the order of the game mode menu.
 */
export const SCENARIOS: readonly ScenarioDefinition[] = Object.freeze([
    PINE_CREEK,
    NORTH_VILLAGE,
]);
