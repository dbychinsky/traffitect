import northVillageFile from '#/gameplay/scenarios/north-village.json';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import { parseScenarioValue } from '#/persistence/mapFile';

/**
 * Provides the bundled first scenario.
 *
 * Its content lives in a map file with the same format as exported scenarios.
 */
export const NORTH_VILLAGE: ScenarioDefinition =
    parseScenarioValue(northVillageFile);
