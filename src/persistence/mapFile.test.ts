import { describe, expect, it } from 'vitest';
import { MORNING_RUSH } from '#/gameplay/morningRush';
import morningRushFile from '#/gameplay/scenarios/morning-rush.json';
import {
    parseMapFile,
    serializeRoadNetworkFile,
    serializeScenarioFile,
} from '#/persistence/mapFile';

describe('map files', () => {
    it('round-trips a complete scenario', () => {
        const file = parseMapFile(serializeScenarioFile(MORNING_RUSH));

        expect(file).toEqual({ kind: 'scenario', scenario: MORNING_RUSH });
    });

    it('round-trips a road network', () => {
        const network = MORNING_RUSH.initialNetwork;

        expect(parseMapFile(serializeRoadNetworkFile(network))).toEqual({
            kind: 'road-network',
            network,
        });
    });

    it('still opens a road network copied without the map file header', () => {
        const network = MORNING_RUSH.initialNetwork;

        expect(parseMapFile(JSON.stringify(network))).toEqual({
            kind: 'road-network',
            network,
        });
    });

    it('keeps location access that refers to a removed road', () => {
        const scenario = {
            ...MORNING_RUSH,
            initialNetwork: {
                ...MORNING_RUSH.initialNetwork,
                segments: MORNING_RUSH.initialNetwork.segments.filter(
                    (segment) => segment.id !== 'residential-north-road',
                ),
            },
        };

        expect(parseMapFile(serializeScenarioFile(scenario))).toEqual({
            kind: 'scenario',
            scenario,
        });
    });

    it.each([
        ['{not-json', 'not valid JSON'],
        ['{"format":"other"}', 'not a Traffitect map'],
        [editFile({ version: 2 }), 'version is not supported'],
        [editFile({ kind: 'other' }), 'kind is not supported'],
        [editFile({ network: null }), 'network must be an object'],
        [editScenario({ name: '' }), 'scenario.name'],
        [
            editScenario({ camera: { position: [1, 2], target: [0, 0, 0] } }),
            'scenario.camera.position[2]',
        ],
        [editScenario({ trafficRelationships: [] }), 'must not be empty'],
        [
            editScenario({ trafficLocations: [] }),
            'references an unknown location',
        ],
        [
            editScenario({
                trafficRelationships: [
                    morningRushFile.scenario.trafficRelationships[0],
                    morningRushFile.scenario.trafficRelationships[0],
                ],
            }),
            'must have unique ids',
        ],
        [
            editScenario({
                trafficRelationships: [
                    {
                        ...morningRushFile.scenario.trafficRelationships[0],
                        weight: 101,
                    },
                ],
            }),
            'weight must be an integer from 0 to 100',
        ],
        [
            editScenario({
                trafficDemand: { maximumPendingTrips: 0, seed: 1 },
            }),
            'maximumPendingTrips must be an integer',
        ],
    ])('rejects an invalid file: %#', (json, message) => {
        expect(() => parseMapFile(json)).toThrow(message);
    });
});

function editFile(changes: Record<string, unknown>): string {
    return JSON.stringify({ ...morningRushFile, ...changes });
}

function editScenario(changes: Record<string, unknown>): string {
    return editFile({
        scenario: { ...morningRushFile.scenario, ...changes },
    });
}
