import { startWork } from '#/roadService/workZone';
import { createStartingFleet } from '#/roadService/serviceVehicles';
import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { getRoadSidewalkType } from '#/roads/sidewalkTypes';
import { getRoadSpeedLimit, setRoadSpeedLimit } from '#/roads/speedLimits';
import { createHighwayNetwork } from '#/test/fixtures/highwayNetwork';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import northVillageFile from '#/test/fixtures/north-village.json';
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
            depots: [],
            kind: 'road-network',
            network,
            scenery: [],
        });
    });

    it('round-trips a highway and speed limits', () => {
        const network = setRoadSpeedLimit(
            createHighwayNetwork(),
            'highway-1',
            45,
        );
        const file = parseMapFile(serializeRoadNetworkFile(network));

        expect(file.kind === 'road-network' && file.network).toMatchObject({
            segments: network.segments,
        });
        expect(network.segments[0].speedLimit).toBe(45);
    });

    it('round-trips sidewalk types and omits the default', () => {
        const [first, second, third, ...others] =
            NEW_TOWN.initialNetwork.segments.slice(4);
        const network = {
            ...NEW_TOWN.initialNetwork,
            segments: [
                ...NEW_TOWN.initialNetwork.segments.slice(0, 4),
                { ...first, sidewalkType: 'residential' as const },
                { ...second, sidewalkType: 'none' as const },
                { ...third, sidewalkType: 'urban' as const },
                ...others,
            ],
        };
        const file = parseMapFile(serializeRoadNetworkFile(network));

        expect(
            file.kind === 'road-network' &&
                file.network.segments
                    .slice(4, 7)
                    .map(({ sidewalkType }) => sidewalkType),
        ).toEqual(['residential', 'none', undefined]);
    });

    it('opens earlier files with urban sidewalks', () => {
        expect(JSON.stringify(northVillageFile)).not.toContain('sidewalkType');
        const file = parseMapFile(JSON.stringify(northVillageFile));

        expect(
            file.kind === 'scenario' &&
                file.scenario.initialNetwork.segments.every(
                    (segment) => getRoadSidewalkType(segment) === 'urban',
                ),
        ).toBe(true);
    });

    it('opens earlier files without speed limits', () => {
        expect(JSON.stringify(northVillageFile)).not.toContain('speedLimit');
        const file = parseMapFile(JSON.stringify(northVillageFile));

        expect(
            file.kind === 'scenario' &&
                file.scenario.initialNetwork.segments.map(getRoadSpeedLimit),
        ).toEqual(
            northVillageFile.network.segments.map(({ profile }) =>
                profile === 'two-lane' || profile === 'one-way-one-lane'
                    ? 25
                    : 35,
            ),
        );
    });

    it('round-trips depots of Sandbox and scenario maps', () => {
        const depots = [
            {
                id: 'depot-1',
                position: { x: 4.25, z: -8 },
                rotationRadians: 1.5,
                // A fleet that differs from the starting fleet.
                vehicles: createStartingFleet('depot-1').slice(1, 3),
            },
            startWork(
                {
                    id: 'depot-2',
                    position: { x: 20, z: 8 },
                    rotationRadians: 0,
                    vehicles: createStartingFleet('depot-2'),
                },
                { position: { x: 1, z: 2 }, rotationRadians: 3 },
            ),
        ];
        const scenario = { ...NORTH_VILLAGE, initialDepots: depots };

        expect(
            parseMapFile(
                serializeRoadNetworkFile(NORTH_VILLAGE.initialNetwork, depots),
            ),
        ).toMatchObject({ depots });
        expect(parseMapFile(serializeScenarioFile(scenario))).toEqual({
            kind: 'scenario',
            scenario,
        });
    });

    it('gives the starting fleet to depots of earlier files', () => {
        const depot = {
            id: 'depot-7',
            position: { x: 0, z: 0 },
            rotationRadians: 0,
        };
        const file = parseMapFile(editFile({ depots: [depot] }));

        expect(
            file.kind === 'scenario' ? file.scenario.initialDepots : [],
        ).toEqual([{ ...depot, vehicles: createStartingFleet('depot-7') }]);
    });

    it('round-trips the scenery of Sandbox and scenario maps', () => {
        const scenery = [
            {
                id: 'maple-tree-1',
                kind: 'maple-tree' as const,
                position: { x: 4.5, z: -8 },
                rotationRadians: 1.25,
                variant: 2,
            },
            {
                id: 'round-tree-1',
                kind: 'round-tree' as const,
                position: { x: 2, z: 3 },
                rotationRadians: 0,
                variant: 0,
            },
        ];
        const scenario = { ...NORTH_VILLAGE, initialScenery: scenery };

        expect(
            parseMapFile(
                serializeRoadNetworkFile(
                    NORTH_VILLAGE.initialNetwork,
                    [],
                    scenery,
                ),
            ),
        ).toMatchObject({ scenery });
        expect(parseMapFile(serializeScenarioFile(scenario))).toEqual({
            kind: 'scenario',
            scenario,
        });
    });

    it('loads a file with a replaced and a removed scenery instance', () => {
        const scenery = [
            {
                id: 'building-1',
                kind: 'pharmacy',
                position: { x: 4, z: 2 },
                rotationRadians: 0,
                variant: 0,
            },
            {
                id: 'tree-1',
                kind: 'round-tree',
                position: { x: 1, z: 2 },
                rotationRadians: 0,
                variant: 0,
            },
        ];
        const modified = [{ ...scenery[0], kind: 'local-shops' }];
        const file = parseMapFile(editFile({ scenery: modified }));

        expect(file.kind).toBe('scenario');
        if (file.kind !== 'scenario') throw new Error('Expected a scenario.');
        expect(file.scenario.initialScenery).toEqual(modified);
    });

    it('opens earlier files without the kinds that the game removed', () => {
        const tree = {
            id: 'tree-1',
            kind: 'round-tree',
            position: { x: 1, z: 2 },
            rotationRadians: 0,
            variant: 0,
        };
        const removed = ['bungalow', 'home-driveway', 'church'].map((kind) => ({
            ...tree,
            id: kind,
            kind,
            variant: 3,
        }));
        const file = parseMapFile(editFile({ scenery: [...removed, tree] }));

        if (file.kind !== 'scenario') throw new Error('Expected a scenario.');
        expect(file.scenario.initialScenery).toEqual([tree]);
    });

    it('opens earlier files without scenery', () => {
        expect(NORTH_VILLAGE.initialScenery).toEqual([]);
        expect(parseMapFile(editFile({ scenery: undefined }))).toEqual({
            kind: 'scenario',
            scenario: NORTH_VILLAGE,
        });
    });

    it.each([
        [{ kind: 'castle' }, 'scenery[0].kind must be one of'],
        [{ variant: 3 }, 'scenery[0].variant must be an integer from 0 to 2.'],
        [{ position: { x: 'a', z: 0 } }, 'scenery[0].position.x'],
    ])('rejects scenery with %j', (change, message) => {
        const object = {
            id: 'maple-tree-1',
            kind: 'maple-tree',
            position: { x: 0, z: 0 },
            rotationRadians: 0,
        };

        expect(() =>
            parseMapFile(editFile({ scenery: [{ ...object, ...change }] })),
        ).toThrow(message);
        expect(() =>
            parseMapFile(editFile({ scenery: [object, object] })),
        ).toThrow('scenery must have unique ids.');
    });

    it('opens earlier files without depots', () => {
        expect(parseMapFile(editFile({ depots: undefined }))).toEqual({
            kind: 'scenario',
            scenario: NORTH_VILLAGE,
        });
    });

    it('connects road ends that an earlier editor left beside a junction', () => {
        const node = (id: string, x: number, z: number) => ({
            id,
            point: { x, z },
        });
        const file = parseMapFile(
            JSON.stringify({
                nodes: [
                    node('node-1', 0, 0),
                    node('node-2', 10, 0),
                    node('node-3', 20, 0),
                    // On the axis of the first road, beside node-2.
                    node('node-4', 9.8, 0),
                    node('node-5', 9.8, 10),
                    // A separate road end that only comes close to a junction.
                    node('node-6', 10, -0.6),
                    node('node-7', 10, -10),
                ],
                segments: [
                    ['segment-1', 'node-1', 'node-2'],
                    ['segment-2', 'node-2', 'node-3'],
                    ['segment-3', 'node-4', 'node-5'],
                    ['segment-4', 'node-6', 'node-7'],
                ].map(([id, startNodeId, endNodeId]) => ({
                    id,
                    startNodeId,
                    endNodeId,
                    profile: 'two-lane',
                })),
            }),
        );

        const network = file.kind === 'road-network' ? file.network : null;
        expect(network?.nodes.map(({ id }) => id)).not.toContain('node-4');
        expect(network?.segments[2]).toMatchObject({
            startNodeId: 'node-2',
            endNodeId: 'node-5',
        });
        expect(network?.segments[3].startNodeId).toBe('node-6');
    });

    it('still opens a road network copied without the map file header', () => {
        const network = NORTH_VILLAGE.initialNetwork;

        expect(parseMapFile(JSON.stringify(network))).toEqual({
            depots: [],
            kind: 'road-network',
            network,
            scenery: [],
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

    it('keeps parking places and turning circles of a town', () => {
        expect(parseMapFile(serializeScenarioFile(NEW_TOWN))).toEqual({
            kind: 'scenario',
            scenario: NEW_TOWN,
        });
    });

    it('accepts older locations without parking places', () => {
        const { trafficLocations } = northVillageFile.scenario;

        expect(
            trafficLocations.some((location) => 'parkingIds' in location),
        ).toBe(false);
        expect(parseMapFile(editFile({})).kind).toBe('scenario');
    });

    it.each([
        ['{not-json', 'not valid JSON'],
        [
            editLocation({ parkingIds: 'home' }),
            'trafficLocations[0].parkingIds',
        ],
        [editLocation({ parkingIds: [1] }), 'parkingIds[0]'],
        [editLocation({ parkingIds: ['a', 'a'] }), 'parkingIds must be unique'],
        [
            editFile({
                network: {
                    ...northVillageFile.network,
                    segments: northVillageFile.network.segments.map(
                        (segment) => ({ ...segment, isTurningCircle: 'yes' }),
                    ),
                },
            }),
            'isTurningCircle must be true or absent',
        ],
        ...[27, 75, 0, '25', null].map((speedLimit): [string, string] => [
            editFile({
                network: {
                    ...northVillageFile.network,
                    segments: northVillageFile.network.segments.map(
                        (segment) => ({ ...segment, speedLimit }),
                    ),
                },
            }),
            'speedLimit must be a multiple of 5 mph from 15 to 70',
        ]),
        ...['rural', 1, null].map((sidewalkType): [string, string] => [
            editFile({
                network: {
                    ...northVillageFile.network,
                    segments: northVillageFile.network.segments.map(
                        (segment) => ({ ...segment, sidewalkType }),
                    ),
                },
            }),
            'sidewalkType must be none, urban, residential, or absent',
        ]),
        ['{"format":"other"}', 'not a Traffitect map'],
        [editFile({ version: 2 }), 'version is not supported'],
        [editFile({ kind: 'other' }), 'kind is not supported'],
        [editFile({ network: null }), 'network must be an object'],
        [editFile({ depots: {} }), 'depots must be a list'],
        [
            editFile({ depots: [{ id: 'a', position: { x: 0 } }] }),
            'depots[0].position.z',
        ],
        [
            editFile({
                depots: ['a', 'a'].map((id) => ({
                    id,
                    position: { x: 0, z: 0 },
                    rotationRadians: 0,
                })),
            }),
            'depots must have unique ids',
        ],
        [editFleet({ depotId: 'depot-2' }), 'vehicles[0].depotId'],
        [editFleet({ kind: 'tank' }), 'vehicles[0].kind'],
        [editFleet({ state: 'moving' }), 'vehicles[0].state'],
        [editFleet({ state: 'working' }), 'vehicles[0].workZone'],
        [
            editFleet({ parkingSpaceId: 'space-9' }),
            'vehicles[0].parkingSpaceId',
        ],
        [editFleet({ parkingSpaceId: 'space-2' }), 'different parking spaces'],
        [
            editFleet({ id: 'depot-1-dump-truck' }),
            'Service vehicles must have unique ids',
        ],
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

/** Changes the first traffic location in the file. */
function editLocation(changes: Record<string, unknown>): string {
    const [first, ...others] = northVillageFile.scenario.trafficLocations;

    return editScenario({
        trafficLocations: [{ ...first, ...changes }, ...others],
    });
}

function editGoals(changes: Record<string, unknown>): string {
    return editScenario({
        goals: { ...northVillageFile.scenario.goals, ...changes },
    });
}

/** Changes the first vehicle of a depot in the file. */
function editFleet(changes: Record<string, unknown>): string {
    const [first, ...others] = createStartingFleet('depot-1');

    return editFile({
        depots: [
            {
                id: 'depot-1',
                position: { x: 0, z: 0 },
                rotationRadians: 0,
                vehicles: [{ ...first, ...changes }, ...others],
            },
        ],
    });
}
