import northVillageFile from '#/test/fixtures/north-village.json';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import { parseScenarioValue } from '#/persistence/mapFile';

/**
 * Provides a small road network with goals and trip demand for tests.
 *
 * The game does not offer it as a map.
 */
export const NORTH_VILLAGE: ScenarioDefinition =
    parseScenarioValue(northVillageFile);
