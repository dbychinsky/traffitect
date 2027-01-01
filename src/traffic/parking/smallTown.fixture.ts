import type {
    ScenarioTrafficLocation,
    ScenarioTrafficRelationship,
} from '#/gameplay/scenarioTraffic';
import type { RoadNetwork } from '#/roads/network';
import type { ParkingPlace } from '#/scenery/parking';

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

/** Spaces beside the street, which vehicles leave by backing out. */
export const SMALL_TOWN_PLACES: ReadonlyMap<string, ParkingPlace> = new Map(
    [
        createRoadsidePlace('home', 1.5, [-19.62, -19.14]),
        createRoadsidePlace('shop', 2.195, [19.9, 20.4, 20.9]),
    ].map((place) => [place.id, place]),
);

function createRoadsidePlace(
    id: string,
    spaceZ: number,
    spaceXs: readonly number[],
): ParkingPlace {
    const headingRadians: number = Math.PI / 2;
    const centerX: number =
        spaceXs.reduce((total, x) => total + x, 0) / spaceXs.length;

    return {
        entrance: { headingRadians, position: { x: centerX, z: 0.625 } },
        id,
        laneOffset: 0,
        spaces: spaceXs.map((x) => ({
            aisle: null,
            pose: { headingRadians, position: { x, z: spaceZ } },
        })),
    };
}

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
