import pineCreekFile from '#/gameplay/scenarios/pine-creek.json';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import { parseScenarioValue } from '#/persistence/mapFile';

/**
 * Provides the bundled small town for the first career scenario.
 */
export const PINE_CREEK: ScenarioDefinition = parseScenarioValue(pineCreekFile);
