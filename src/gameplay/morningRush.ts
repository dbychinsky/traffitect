import morningRushFile from '#/gameplay/scenarios/morning-rush.json';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import { parseScenarioValue } from '#/persistence/mapFile';

/**
 * Provides the bundled first scenario.
 *
 * Its content lives in a map file with the same format as exported scenarios.
 */
export const MORNING_RUSH: ScenarioDefinition =
    parseScenarioValue(morningRushFile);
