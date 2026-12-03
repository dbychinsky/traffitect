import type {
    AsymmetricRoadProfile,
    RoadPoint,
    RoadProfile,
} from '#/roads/model';
import {
    addCurvedRoadSegment,
    addRoadSegment,
    createRoadNetwork,
    type AddRoadSegmentResult,
    type RoadNetwork,
} from '#/roads/network';

/**
 * Lists every asymmetric profile that road networks accept.
 */
export const ASYMMETRIC_ROAD_PROFILES: readonly AsymmetricRoadProfile[] = [
    'asymmetric-1-forward-2-backward',
    'asymmetric-2-forward-1-backward',
    'asymmetric-2-forward-3-backward',
    'asymmetric-3-forward-2-backward',
];

const ARM_LENGTH: number = 10;

/**
 * Adds a straight road through the production network operation and reuses the
 * node at each endpoint that already exists.
 */
export function connectRoad(
    network: RoadNetwork,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
    profile: RoadProfile,
    controlPoint?: RoadPoint,
): RoadNetwork {
    const startNodeId: string | null = findNodeId(network, startPoint);
    const endNodeId: string | null = findNodeId(network, endPoint);
    const result: AddRoadSegmentResult =
        controlPoint === undefined
            ? addRoadSegment(
                  network,
                  startNodeId,
                  startPoint,
                  endNodeId,
                  endPoint,
                  profile,
              )
            : addCurvedRoadSegment(
                  network,
                  startNodeId,
                  startPoint,
                  controlPoint,
                  endNodeId,
                  endPoint,
                  profile,
              );

    if (!result.success) {
        throw new Error(`Cannot add the fixture road: ${result.error}.`);
    }

    return result.network;
}

function findNodeId(network: RoadNetwork, point: RoadPoint): string | null {
    return (
        network.nodes.find(
            (node) => node.point.x === point.x && node.point.z === point.z,
        )?.id ?? null
    );
}

/**
 * Creates one straight road that runs from west to east, or from east to west
 * when it is reversed.
 */
export function createStraightAsymmetricNetwork(
    profile: AsymmetricRoadProfile,
    isReversed: boolean = false,
): RoadNetwork {
    const west: RoadPoint = { x: -ARM_LENGTH, z: 0 };
    const east: RoadPoint = { x: ARM_LENGTH, z: 0 };

    return isReversed
        ? connectRoad(createRoadNetwork(), east, west, profile)
        : connectRoad(createRoadNetwork(), west, east, profile);
}

/**
 * Creates one curved road that bends toward positive z.
 */
export function createCurvedAsymmetricNetwork(
    profile: AsymmetricRoadProfile,
    isReversed: boolean = false,
): RoadNetwork {
    const west: RoadPoint = { x: -ARM_LENGTH, z: 0 };
    const east: RoadPoint = { x: ARM_LENGTH, z: 0 };
    const control: RoadPoint = { x: 0, z: 6 };

    return isReversed
        ? connectRoad(createRoadNetwork(), east, west, profile, control)
        : connectRoad(createRoadNetwork(), west, east, profile, control);
}

/**
 * Creates a T-junction of three different asymmetric profiles. The west road
 * ends at the junction and the other roads start there, so the roads meet the
 * junction with both segment orientations.
 */
export function createAsymmetricTJunctionNetwork(): RoadNetwork {
    const center: RoadPoint = { x: 0, z: 0 };
    let network: RoadNetwork = createRoadNetwork();

    network = connectRoad(
        network,
        { x: -ARM_LENGTH, z: 0 },
        center,
        'asymmetric-1-forward-2-backward',
    );
    network = connectRoad(
        network,
        center,
        { x: ARM_LENGTH, z: 0 },
        'asymmetric-2-forward-1-backward',
    );

    return connectRoad(
        network,
        center,
        { x: 0, z: ARM_LENGTH },
        'asymmetric-2-forward-3-backward',
    );
}

/**
 * Creates a four-way intersection of two asymmetric roads, a four-lane road
 * and a one-way road.
 */
export function createMixedFourWayNetwork(): RoadNetwork {
    const center: RoadPoint = { x: 0, z: 0 };
    let network: RoadNetwork = createRoadNetwork();

    network = connectRoad(
        network,
        { x: -ARM_LENGTH, z: 0 },
        center,
        'asymmetric-1-forward-2-backward',
    );
    network = connectRoad(
        network,
        center,
        { x: ARM_LENGTH, z: 0 },
        'asymmetric-2-forward-3-backward',
    );
    network = connectRoad(
        network,
        { x: 0, z: ARM_LENGTH },
        center,
        'four-lane',
    );

    return connectRoad(
        network,
        center,
        { x: 0, z: -ARM_LENGTH },
        'one-way-two-lane',
    );
}

/**
 * Creates a four-way intersection of asymmetric roads whose approaches are
 * rotated and angled.
 */
export function createAngledFourWayNetwork(): RoadNetwork {
    const center: RoadPoint = { x: 0, z: 0 };
    const angles: readonly number[] = [17, 111, 197, 289];
    const profiles: readonly AsymmetricRoadProfile[] = [
        'asymmetric-2-forward-1-backward',
        'asymmetric-3-forward-2-backward',
        'asymmetric-2-forward-3-backward',
        'asymmetric-1-forward-2-backward',
    ];
    let network: RoadNetwork = createRoadNetwork();

    angles.forEach((degrees, index) => {
        const radians: number = (degrees * Math.PI) / 180;
        const arm: RoadPoint = {
            x: Math.cos(radians) * ARM_LENGTH,
            z: Math.sin(radians) * ARM_LENGTH,
        };

        network =
            index % 2 === 0
                ? connectRoad(network, center, arm, profiles[index])
                : connectRoad(network, arm, center, profiles[index]);
    });

    return network;
}
