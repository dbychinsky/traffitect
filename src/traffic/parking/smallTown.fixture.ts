import type {
    ScenarioTrafficLocation,
    ScenarioTrafficRelationship,
} from '#/gameplay/scenarioTraffic';
import type { RoadNetwork } from '#/roads/network';
import { resolveParkingPlaces } from '#/scenery/parking';
import type { SceneryObject } from '#/scenery/scenery';

/** One street with a home for two cars in the west and a shop in the east. */
export const SMALL_TOWN_NETWORK: RoadNetwork = {
    nodes: [
        { id: 'west', point: { x: -40, z: 0 } },
        { id: 'east', point: { x: 40, z: 0 } },
    ],
    segments: [
        {
            endNodeId: 'east',
            id: 'street',
            profile: 'two-lane',
            startNodeId: 'west',
        },
    ],
};

export const SMALL_TOWN_SCENERY: readonly SceneryObject[] = [
    {
        id: 'home',
        kind: 'home-driveway',
        position: { x: -20, z: 1.5 },
        rotationRadians: 0,
        variant: 1,
    },
    {
        id: 'shop',
        kind: 'shop-forecourt',
        position: { x: 20, z: 1.675 },
        rotationRadians: 0,
        variant: 0,
    },
];

export const SMALL_TOWN_PLACES = resolveParkingPlaces(SMALL_TOWN_SCENERY);

const CAPABILITIES = { canArrive: true, canDepart: true } as const;

export const SMALL_TOWN_LOCATIONS: readonly ScenarioTrafficLocation[] = [
    {
        accessPoints: [],
        capabilities: CAPABILITIES,
        displayName: 'Homes',
        id: 'homes',
        parkingIds: ['home'],
        type: 'residential',
    },
    {
        accessPoints: [],
        capabilities: CAPABILITIES,
        displayName: 'Shops',
        id: 'shops',
        parkingIds: ['shop'],
        type: 'employment',
    },
    {
        accessPoints: [{ nodeId: 'west', segmentId: 'street' }],
        capabilities: CAPABILITIES,
        displayName: 'Highway',
        id: 'highway',
        type: 'external-connection',
    },
];

export const HOME_TO_SHOP: ScenarioTrafficRelationship = {
    destinationLocationId: 'shops',
    id: 'home-to-shop',
    kind: 'primary-commute',
    originLocationId: 'homes',
    weight: 1,
};

export const HIGHWAY_TO_SHOP: ScenarioTrafficRelationship = {
    destinationLocationId: 'shops',
    id: 'highway-to-shop',
    kind: 'primary-commute',
    originLocationId: 'highway',
    weight: 1,
};

export const HOME_TO_HIGHWAY: ScenarioTrafficRelationship = {
    destinationLocationId: 'highway',
    id: 'home-to-highway',
    kind: 'primary-commute',
    originLocationId: 'homes',
    weight: 1,
};
