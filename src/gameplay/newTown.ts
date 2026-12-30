import newTownFile from '#/gameplay/scenarios/new-town.json';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import { parseScenarioValue } from '#/persistence/mapFile';

/**
 * Provides the bundled map with the first roads and buildings of a town.
 */
export const NEW_TOWN: ScenarioDefinition = parseScenarioValue(newTownFile);
