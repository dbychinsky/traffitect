import type { RoadNetwork } from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import type {
    ScenarioTrafficLocation,
    ScenarioTrafficRelationship,
    ScenarioTrafficRelationshipKind,
} from '#/gameplay/scenarioTraffic';

/**
 * Describes a labelled landmark on a scenario map.
 */
export interface ScenarioArea {
    readonly id: string;
    readonly label: string;
    readonly position: RoadPoint;
}

/**
 * Describes the initial state of a playable scenario.
 */
export interface ScenarioDefinition {
    readonly id: string;
    readonly name: string;
    readonly description: string;
    readonly initialNetwork: RoadNetwork;
    readonly initialCamera: {
        readonly position: readonly [number, number, number];
        readonly target: readonly [number, number, number];
    };
    readonly areas: readonly ScenarioArea[];
    readonly trafficLocations: readonly ScenarioTrafficLocation[];
    readonly trafficRelationships: readonly ScenarioTrafficRelationship[];
    readonly trafficDemand: {
        readonly maximumPendingTrips: number;
        readonly seed: number;
    };
}

const nodes = Object.freeze([
    Object.freeze({ id: 'west', point: Object.freeze({ x: -18, z: 0 }) }),
    Object.freeze({
        id: 'residential-junction',
        point: Object.freeze({ x: -9, z: 0 }),
    }),
    Object.freeze({
        id: 'central-junction',
        point: Object.freeze({ x: 0, z: 0 }),
    }),
    Object.freeze({
        id: 'employment-junction',
        point: Object.freeze({ x: 9, z: 1 }),
    }),
    Object.freeze({ id: 'east', point: Object.freeze({ x: 18, z: 2 }) }),
    Object.freeze({
        id: 'residential-north',
        point: Object.freeze({ x: -10, z: -9 }),
    }),
    Object.freeze({
        id: 'residential-south',
        point: Object.freeze({ x: -8, z: 8 }),
    }),
    Object.freeze({
        id: 'central-south',
        point: Object.freeze({ x: 1, z: 9 }),
    }),
    Object.freeze({
        id: 'employment-north',
        point: Object.freeze({ x: 10, z: -9 }),
    }),
    Object.freeze({
        id: 'employment-south',
        point: Object.freeze({ x: 8, z: 9 }),
    }),
]);

const segments = Object.freeze([
    Object.freeze({
        id: 'western-connection',
        startNodeId: 'west',
        endNodeId: 'residential-junction',
        profile: 'four-lane' as const,
    }),
    Object.freeze({
        id: 'western-main',
        startNodeId: 'residential-junction',
        endNodeId: 'central-junction',
        profile: 'four-lane' as const,
    }),
    Object.freeze({
        id: 'bottleneck',
        startNodeId: 'central-junction',
        endNodeId: 'employment-junction',
        profile: 'two-lane' as const,
    }),
    Object.freeze({
        id: 'eastern-connection',
        startNodeId: 'employment-junction',
        endNodeId: 'east',
        profile: 'four-lane' as const,
    }),
    Object.freeze({
        id: 'residential-north-road',
        startNodeId: 'residential-north',
        endNodeId: 'residential-junction',
        profile: 'two-lane' as const,
    }),
    Object.freeze({
        id: 'residential-south-road',
        startNodeId: 'residential-junction',
        endNodeId: 'residential-south',
        profile: 'two-lane' as const,
    }),
    Object.freeze({
        id: 'central-south-road',
        startNodeId: 'central-junction',
        endNodeId: 'central-south',
        profile: 'two-lane' as const,
    }),
    Object.freeze({
        id: 'employment-north-road',
        startNodeId: 'employment-north',
        endNodeId: 'employment-junction',
        profile: 'two-lane' as const,
    }),
    Object.freeze({
        id: 'employment-south-road',
        startNodeId: 'employment-junction',
        endNodeId: 'employment-south',
        profile: 'two-lane' as const,
    }),
]);

const trafficLocations: readonly ScenarioTrafficLocation[] = Object.freeze([
    Object.freeze({
        accessPoints: Object.freeze([
            Object.freeze({
                nodeId: 'residential-north',
                segmentId: 'residential-north-road',
            }),
            Object.freeze({
                nodeId: 'residential-south',
                segmentId: 'residential-south-road',
            }),
        ]),
        capabilities: Object.freeze({ canArrive: true, canDepart: true }),
        displayName: 'Residential area',
        id: 'residential',
        type: 'residential',
    }),
    Object.freeze({
        accessPoints: Object.freeze([
            Object.freeze({
                nodeId: 'employment-north',
                segmentId: 'employment-north-road',
            }),
            Object.freeze({
                nodeId: 'employment-south',
                segmentId: 'employment-south-road',
            }),
        ]),
        capabilities: Object.freeze({ canArrive: true, canDepart: true }),
        displayName: 'Employment area',
        id: 'employment',
        type: 'employment',
    }),
    Object.freeze({
        accessPoints: Object.freeze([
            Object.freeze({
                nodeId: 'west',
                segmentId: 'western-connection',
            }),
        ]),
        capabilities: Object.freeze({ canArrive: true, canDepart: true }),
        displayName: 'Western external connection',
        id: 'west-connection',
        type: 'external-connection',
    }),
    Object.freeze({
        accessPoints: Object.freeze([
            Object.freeze({
                nodeId: 'east',
                segmentId: 'eastern-connection',
            }),
        ]),
        capabilities: Object.freeze({ canArrive: true, canDepart: true }),
        displayName: 'Eastern external connection',
        id: 'east-connection',
        type: 'external-connection',
    }),
]);

const trafficRelationships: readonly ScenarioTrafficRelationship[] =
    Object.freeze([
        createTrafficRelationship(
            'residential-to-employment',
            'residential',
            'employment',
            'primary-commute',
            50,
        ),
        createTrafficRelationship(
            'west-to-employment',
            'west-connection',
            'employment',
            'primary-commute',
            20,
        ),
        createTrafficRelationship(
            'east-to-employment',
            'east-connection',
            'employment',
            'primary-commute',
            15,
        ),
        createTrafficRelationship(
            'employment-to-residential',
            'employment',
            'residential',
            'limited-reverse',
            6,
        ),
        createTrafficRelationship(
            'employment-to-west',
            'employment',
            'west-connection',
            'limited-reverse',
            2,
        ),
        createTrafficRelationship(
            'employment-to-east',
            'employment',
            'east-connection',
            'limited-reverse',
            2,
        ),
        createTrafficRelationship(
            'west-to-east-background',
            'west-connection',
            'east-connection',
            'limited-background',
            3,
        ),
        createTrafficRelationship(
            'east-to-west-background',
            'east-connection',
            'west-connection',
            'limited-background',
            2,
        ),
    ]);

function createTrafficRelationship(
    id: string,
    originLocationId: string,
    destinationLocationId: string,
    kind: ScenarioTrafficRelationshipKind,
    weight: number,
): ScenarioTrafficRelationship {
    return Object.freeze({
        destinationLocationId,
        id,
        kind,
        originLocationId,
        weight,
    });
}

/**
 * Defines a compact urban network for the first scenario.
 */
export const MORNING_RUSH: ScenarioDefinition = Object.freeze({
    id: 'morning-rush',
    name: 'Morning Rush',
    description:
        'Observe traffic on the main road and explore ways to improve the network.',
    initialNetwork: Object.freeze({ nodes, segments }),
    initialCamera: Object.freeze({
        position: Object.freeze([24, 38, 28] as const),
        target: Object.freeze([0, 0, 0] as const),
    }),
    areas: Object.freeze([
        Object.freeze({
            id: 'residential',
            label: 'Residential area',
            position: Object.freeze({ x: -13, z: -6 }),
        }),
        Object.freeze({
            id: 'employment',
            label: 'Employment area',
            position: Object.freeze({ x: 13, z: -6 }),
        }),
        Object.freeze({
            id: 'west-connection',
            label: 'West connection',
            position: Object.freeze({ x: -18, z: 0 }),
        }),
        Object.freeze({
            id: 'east-connection',
            label: 'East connection',
            position: Object.freeze({ x: 18, z: 2 }),
        }),
    ]),
    trafficLocations,
    trafficRelationships,
    trafficDemand: Object.freeze({
        maximumPendingTrips: 64,
        seed: 0x0212b,
    }),
});
