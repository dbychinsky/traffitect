import pineCreekFile from '#/gameplay/scenarios/pine-creek.json';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import { parseScenarioValue } from '#/persistence/mapFile';

/**
 * Provides the bundled town beside a highway.
 */
export const PINE_CREEK: ScenarioDefinition = parseScenarioValue(pineCreekFile);
