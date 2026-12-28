import { describe, expect, it } from 'vitest';
import { NORTH_VILLAGE } from '#/gameplay/northVillage';
import northVillageFile from '#/gameplay/scenarios/north-village.json';
import {
    parseMapFile,
    serializeRoadNetworkFile,
    serializeScenarioFile,
} from '#/persistence/mapFile';

describe('map files', () => {
    it('round-trips a complete scenario', () => {
        const file = parseMapFile(serializeScenarioFile(NORTH_VILLAGE));

        expect(file).toEqual({ kind: 'scenario', scenario: NORTH_VILLAGE });
    });

    it('accepts a scenario without goals', () => {
        const file = parseMapFile(editScenario({ goals: undefined }));

        expect(file.kind === 'scenario' && 'goals' in file.scenario).toBe(
            false,
        );
    });

    it('ignores the goal limits of earlier scenario files', () => {
        expect(
            parseMapFile(
                editGoals({
                    timeLimitSeconds: 300,
                    trafficIntensity: 'normal',
                }),
            ),
        ).toEqual({ kind: 'scenario', scenario: NORTH_VILLAGE });
    });

    it('round-trips a road network', () => {
        const network = NORTH_VILLAGE.initialNetwork;

        expect(parseMapFile(serializeRoadNetworkFile(network))).toEqual({
            kind: 'road-network',
            network,
        });
    });

    it('still opens a road network copied without the map file header', () => {
        const network = NORTH_VILLAGE.initialNetwork;

        expect(parseMapFile(JSON.stringify(network))).toEqual({
            kind: 'road-network',
            network,
        });
    });

    it('keeps location access that refers to a removed road', () => {
        const scenario = {
            ...NORTH_VILLAGE,
            initialNetwork: {
                ...NORTH_VILLAGE.initialNetwork,
                segments: NORTH_VILLAGE.initialNetwork.segments.filter(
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
        [editScenario({ goals: null }), 'scenario.goals must be an object'],
        [editGoals({ completedTrips: 0 }), 'scenario.goals.completedTrips'],
        [editGoals({ minimumEfficiency: 80 }), 'goals.minimumEfficiency'],
        [editScenario({ trafficRelationships: [] }), 'must not be empty'],
        [
            editScenario({ trafficLocations: [] }),
            'references an unknown location',
        ],
        [
            editScenario({
                trafficRelationships: [
                    northVillageFile.scenario.trafficRelationships[0],
                    northVillageFile.scenario.trafficRelationships[0],
                ],
            }),
            'must have unique ids',
        ],
        [
            editScenario({
                trafficRelationships: [
                    {
                        ...northVillageFile.scenario.trafficRelationships[0],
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
    return JSON.stringify({ ...northVillageFile, ...changes });
}

function editScenario(changes: Record<string, unknown>): string {
    return editFile({
        scenario: { ...northVillageFile.scenario, ...changes },
    });
}

function editGoals(changes: Record<string, unknown>): string {
    return editScenario({
        goals: { ...northVillageFile.scenario.goals, ...changes },
    });
}
