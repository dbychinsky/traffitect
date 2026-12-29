import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import type { ScenarioGoals } from '#/gameplay/scenarioGoals';
import type {
    ScenarioTrafficLocation,
    ScenarioTrafficRelationship,
    ScenarioTrafficRelationshipKind,
    TrafficLocationType,
} from '#/gameplay/scenarioTraffic';
import {
    createExportableRoadNetwork,
    parseJsonObject,
    parseRoadNetwork,
    requireFiniteNumber,
    requireRecord,
    requireString,
    type ParseRoadNetworkOptions,
} from '#/persistence/roadNetworkFile';
import { parseDepots } from '#/persistence/depotFile';
import { parseScenery } from '#/persistence/sceneryFile';
import type { RoadServiceDepot } from '#/roadService/depot';
import { connectDetachedRoadEnds } from '#/roads/detachedRoadEnds';
import type { RoadNetwork } from '#/roads/network';
import type { SceneryObject } from '#/scenery/scenery';

/**
 * Describes the content of an imported map file.
 */
export type MapFile =
    | {
          readonly depots: readonly RoadServiceDepot[];
          readonly kind: 'road-network';
          readonly network: RoadNetwork;
          readonly scenery: readonly SceneryObject[];
      }
    | { readonly kind: 'scenario'; readonly scenario: ScenarioDefinition };

const MAP_FILE_FORMAT: string = 'traffitect-map';
const MAP_FILE_VERSION: number = 1;
const MAXIMUM_DEMAND_WEIGHT: number = 100;
const MAXIMUM_PENDING_TRIPS: number = 1000;
const MAXIMUM_SEED: number = 0xffffffff;
const MAXIMUM_GOAL_TRIPS: number = 10_000;
const LOCATION_TYPES: readonly TrafficLocationType[] = [
    'employment',
    'external-connection',
    'residential',
];
const RELATIONSHIP_KINDS: readonly ScenarioTrafficRelationshipKind[] = [
    'limited-background',
    'limited-reverse',
    'primary-commute',
];

/**
 * Serializes the map without a scenario as a map file.
 */
export function serializeRoadNetworkFile(
    network: RoadNetwork,
    depots: readonly RoadServiceDepot[] = [],
    scenery: readonly SceneryObject[] = [],
): string {
    return serializeMapFile({
        kind: 'road-network',
        network: createExportableRoadNetwork(network),
        depots,
        scenery,
    });
}

/**
 * Serializes a complete scenario as a map file.
 */
export function serializeScenarioFile(scenario: ScenarioDefinition): string {
    const {
        initialCamera,
        initialDepots,
        initialNetwork,
        initialScenery,
        ...definition
    } = scenario;

    return serializeMapFile({
        kind: 'scenario',
        scenario: { ...definition, camera: initialCamera },
        network: createExportableRoadNetwork(initialNetwork),
        depots: initialDepots,
        scenery: initialScenery,
    });
}

/**
 * Parses and validates a map file.
 *
 * A road network without the map file header is accepted, because earlier
 * versions copied networks in that form.
 */
export function parseMapFile(
    json: string,
    options: ParseRoadNetworkOptions = {},
): MapFile {
    const value: Record<string, unknown> = parseJsonObject(json);

    if (value.format === undefined) {
        return {
            depots: [],
            kind: 'road-network',
            network: connectDetachedRoadEnds(parseRoadNetwork(value, options)),
            scenery: [],
        };
    }

    requireSupportedHeader(value);
    switch (value.kind) {
        case 'road-network':
            return {
                depots: parseDepots(value.depots),
                kind: 'road-network',
                network: connectDetachedRoadEnds(
                    parseRoadNetwork(
                        requireRecord(value.network, 'network'),
                        options,
                    ),
                ),
                scenery: parseScenery(value.scenery),
            };
        case 'scenario':
            return {
                kind: 'scenario',
                scenario: parseScenarioValue(value, options),
            };
        default:
            throw new Error('The map file kind is not supported.');
    }
}

/**
 * Validates a parsed scenario map file and returns an immutable definition.
 *
 * Location access may refer to a removed road. The scenario then reports the
 * access as unavailable, exactly as after the same edit in the game.
 */
export function parseScenarioValue(
    value: Record<string, unknown>,
    options: ParseRoadNetworkOptions = {},
): ScenarioDefinition {
    requireSupportedHeader(value);
    const scenario = requireRecord(value.scenario, 'scenario');
    const camera = requireRecord(scenario.camera, 'scenario.camera');
    const demand = requireRecord(
        scenario.trafficDemand,
        'scenario.trafficDemand',
    );
    const trafficLocations: readonly ScenarioTrafficLocation[] = requireArray(
        scenario.trafficLocations,
        'scenario.trafficLocations',
    ).map(parseTrafficLocation);
    requireUniqueIds(trafficLocations, 'scenario.trafficLocations');
    const locationIds: ReadonlySet<string> = new Set(
        trafficLocations.map((location) => location.id),
    );
    const trafficRelationships: readonly ScenarioTrafficRelationship[] =
        requireArray(
            scenario.trafficRelationships,
            'scenario.trafficRelationships',
        ).map((relationship, index) =>
            parseTrafficRelationship(relationship, index, locationIds),
        );
    requireUniqueIds(trafficRelationships, 'scenario.trafficRelationships');
    if (trafficRelationships.length === 0) {
        throw new Error('scenario.trafficRelationships must not be empty.');
    }

    return deepFreeze({
        id: requireString(scenario.id, 'scenario.id'),
        name: requireString(scenario.name, 'scenario.name'),
        description: requireString(
            scenario.description,
            'scenario.description',
        ),
        ...(scenario.goals === undefined
            ? {}
            : { goals: parseGoals(scenario.goals) }),
        initialDepots: parseDepots(value.depots),
        initialNetwork: parseRoadNetwork(
            requireRecord(value.network, 'network'),
            options,
        ),
        initialScenery: parseScenery(value.scenery),
        initialCamera: {
            position: parseVector(camera.position, 'scenario.camera.position'),
            target: parseVector(camera.target, 'scenario.camera.target'),
        },
        trafficLocations,
        trafficRelationships,
        trafficDemand: {
            maximumPendingTrips: requireInteger(
                demand.maximumPendingTrips,
                'scenario.trafficDemand.maximumPendingTrips',
                1,
                MAXIMUM_PENDING_TRIPS,
            ),
            seed: requireInteger(
                demand.seed,
                'scenario.trafficDemand.seed',
                0,
                MAXIMUM_SEED,
            ),
        },
    });
}

function serializeMapFile(content: Record<string, unknown>): string {
    return JSON.stringify(
        { format: MAP_FILE_FORMAT, version: MAP_FILE_VERSION, ...content },
        null,
        2,
    );
}

function requireSupportedHeader(value: Record<string, unknown>): void {
    if (value.format !== MAP_FILE_FORMAT) {
        throw new Error('The file is not a Traffitect map.');
    }
    if (value.version !== MAP_FILE_VERSION) {
        throw new Error('The map file version is not supported.');
    }
}

/** Ignores the time limit and traffic intensity of earlier files. */
function parseGoals(value: unknown): ScenarioGoals {
    const field: string = 'scenario.goals';
    const goals = requireRecord(value, field);
    const minimumEfficiency: number = requireFiniteNumber(
        goals.minimumEfficiency,
        `${field}.minimumEfficiency`,
    );
    if (minimumEfficiency <= 0 || minimumEfficiency > 1) {
        throw new Error(
            `${field}.minimumEfficiency must be above 0 and at most 1.`,
        );
    }

    return {
        completedTrips: requireInteger(
            goals.completedTrips,
            `${field}.completedTrips`,
            1,
            MAXIMUM_GOAL_TRIPS,
        ),
        minimumEfficiency,
    };
}

function parseTrafficLocation(
    value: unknown,
    index: number,
): ScenarioTrafficLocation {
    const field: string = `scenario.trafficLocations[${index}]`;
    const location = requireRecord(value, field);
    const capabilities = requireRecord(
        location.capabilities,
        `${field}.capabilities`,
    );

    return {
        accessPoints: requireArray(
            location.accessPoints,
            `${field}.accessPoints`,
        ).map((accessPoint, accessIndex) => {
            const accessField: string = `${field}.accessPoints[${accessIndex}]`;
            const access = requireRecord(accessPoint, accessField);

            return {
                nodeId: requireString(access.nodeId, `${accessField}.nodeId`),
                segmentId: requireString(
                    access.segmentId,
                    `${accessField}.segmentId`,
                ),
            };
        }),
        capabilities: {
            canArrive: requireBoolean(
                capabilities.canArrive,
                `${field}.capabilities.canArrive`,
            ),
            canDepart: requireBoolean(
                capabilities.canDepart,
                `${field}.capabilities.canDepart`,
            ),
        },
        displayName: requireString(
            location.displayName,
            `${field}.displayName`,
        ),
        id: requireString(location.id, `${field}.id`),
        ...(location.parkingIds === undefined
            ? {}
            : {
                  parkingIds: parseParkingIds(
                      location.parkingIds,
                      `${field}.parkingIds`,
                  ),
              }),
        type: requireOption(location.type, `${field}.type`, LOCATION_TYPES),
    };
}

/** An ID may refer to a removed object, which then receives no trips. */
function parseParkingIds(value: unknown, field: string): readonly string[] {
    const ids: readonly string[] = requireArray(value, field).map((id, index) =>
        requireString(id, `${field}[${index}]`),
    );
    if (new Set(ids).size !== ids.length) {
        throw new Error(`${field} must be unique.`);
    }

    return ids;
}

function parseTrafficRelationship(
    value: unknown,
    index: number,
    locationIds: ReadonlySet<string>,
): ScenarioTrafficRelationship {
    const field: string = `scenario.trafficRelationships[${index}]`;
    const relationship = requireRecord(value, field);
    const originLocationId: string = requireString(
        relationship.originLocationId,
        `${field}.originLocationId`,
    );
    const destinationLocationId: string = requireString(
        relationship.destinationLocationId,
        `${field}.destinationLocationId`,
    );
    if (
        !locationIds.has(originLocationId) ||
        !locationIds.has(destinationLocationId)
    ) {
        throw new Error(`${field} references an unknown location.`);
    }
    if (originLocationId === destinationLocationId) {
        throw new Error(`${field} must connect two different locations.`);
    }

    return {
        destinationLocationId,
        id: requireString(relationship.id, `${field}.id`),
        kind: requireOption(
            relationship.kind,
            `${field}.kind`,
            RELATIONSHIP_KINDS,
        ),
        originLocationId,
        weight: requireInteger(
            relationship.weight,
            `${field}.weight`,
            0,
            MAXIMUM_DEMAND_WEIGHT,
        ),
    };
}

function parseVector(
    value: unknown,
    field: string,
): readonly [number, number, number] {
    const [x, y, z, ...rest] = requireArray(value, field);
    if (rest.length > 0) {
        throw new Error(`${field} must contain three numbers.`);
    }

    return [
        requireFiniteNumber(x, `${field}[0]`),
        requireFiniteNumber(y, `${field}[1]`),
        requireFiniteNumber(z, `${field}[2]`),
    ];
}

function requireArray(value: unknown, field: string): readonly unknown[] {
    if (!Array.isArray(value)) {
        throw new Error(`${field} must be an array.`);
    }

    return value;
}

function requireBoolean(value: unknown, field: string): boolean {
    if (typeof value !== 'boolean') {
        throw new Error(`${field} must be a boolean.`);
    }

    return value;
}

function requireInteger(
    value: unknown,
    field: string,
    minimum: number,
    maximum: number,
): number {
    const number: number = requireFiniteNumber(value, field);
    if (!Number.isInteger(number) || number < minimum || number > maximum) {
        throw new Error(
            `${field} must be an integer from ${minimum} to ${maximum}.`,
        );
    }

    return number;
}

function requireOption<Option extends string>(
    value: unknown,
    field: string,
    options: readonly Option[],
): Option {
    const option: Option | undefined = options.find(
        (candidate) => candidate === value,
    );
    if (option === undefined) {
        throw new Error(`${field} is not supported.`);
    }

    return option;
}

function requireUniqueIds(
    items: readonly { readonly id: string }[],
    field: string,
): void {
    if (new Set(items.map((item) => item.id)).size !== items.length) {
        throw new Error(`${field} must have unique ids.`);
    }
}

function deepFreeze<Value extends object>(value: Value): Value {
    for (const child of Object.values(value) as unknown[]) {
        if (typeof child === 'object' && child !== null) {
            deepFreeze(child);
        }
    }

    return Object.freeze(value);
}
