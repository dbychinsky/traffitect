import {
    doConvexShapesOverlap,
    overlapsRoad,
} from '#/roadService/roadsidePlacement';
import { isHighwayProfile, type RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import type { ParkingPlace, ParkingPose } from '#/scenery/parking';
import { getSceneryPolygon, type SceneryObject } from '#/scenery/scenery';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    projectOntoLane,
    type ParkingLanePosition,
} from '#/traffic/parking/parkingAccess';
import { calculateLaneLength } from '#/traffic/routing/laneEndpoints';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
} from '#/traffic/vehicles/vehiclePath';

/** A place off a street at which a patrol car watches the traffic. */
export interface DutyPost {
    /** Position on the lane at which the car turns off the road. */
    readonly arrival: ParkingLanePosition;
    /**
     * Positions at which the car can drive on, the preferred one first: ahead
     * on the same lane, or across the street after a U-turn.
     */
    readonly departures: readonly ParkingLanePosition[];
    readonly place: ParkingPlace;
}

/** The car turns off this far before its post and joins this far behind it. */
const TURN_LENGTH: number = 1.6;
/** Shorter streets have no room away from their junctions. */
const MINIMUM_LANE_LENGTH: number = 9;
/** Distances between the lane and the post, the nearest first. */
const OFFSETS: readonly number[] = [1, 1.2, 1.4, 1.6, 1.8, 2];
/** Room around a standing patrol car. */
const POST_FOOTPRINT = { depth: 0.6, width: 1.2 };

/**
 * Finds places beside the streets of a map. The way there and back crosses
 * no building and no other object, and highways have no posts.
 */
export function resolveDutyPosts(
    network: RoadNetwork,
    graph: LaneGraph,
    scenery: readonly SceneryObject[],
): readonly DutyPost[] {
    const obstacles: readonly (readonly RoadPoint[])[] =
        scenery.map(getSceneryPolygon);

    return graph.lanes.flatMap((lane) => {
        const segment = network.segments.find(
            ({ id }) => id === lane.segmentId,
        );
        const length: number = calculateLaneLength(lane);
        if (
            lane.index !== 0 ||
            segment === undefined ||
            isHighwayProfile(segment.profile) ||
            length < MINIMUM_LANE_LENGTH
        ) {
            return [];
        }

        const post: DutyPost | null = createPost(
            network,
            graph,
            lane,
            length / 2,
            obstacles,
        );

        return post === null ? [] : [post];
    });
}

function createPost(
    network: RoadNetwork,
    graph: LaneGraph,
    lane: Lane,
    distance: number,
    obstacles: readonly (readonly RoadPoint[])[],
): DutyPost | null {
    const metrics = createVehiclePathMetrics(lane.centerline);
    if (metrics === null) return null;

    const sample = (at: number): ParkingPose => {
        const { headingRadians, position } = sampleVehiclePath(metrics, at);

        return { headingRadians, position };
    };
    const beside = sample(distance);
    for (const offset of OFFSETS) {
        const pose: ParkingPose = moveRight(beside, offset);
        const isOnRoad: boolean = overlapsRoad(
            network,
            {
                position: pose.position,
                rotationRadians: -pose.headingRadians,
            },
            POST_FOOTPRINT,
        );
        // The whole area between the lane and the post has to be empty.
        const area: readonly RoadPoint[] = [
            sample(distance - TURN_LENGTH),
            sample(distance + TURN_LENGTH),
            moveRight(sample(distance + TURN_LENGTH), offset + 0.3),
            moveRight(sample(distance - TURN_LENGTH), offset + 0.3),
        ].map(({ position }) => position);
        if (
            isOnRoad ||
            obstacles.some((shape) => doConvexShapesOverlap(shape, area))
        ) {
            continue;
        }

        const createPosition = (at: number): ParkingLanePosition => ({
            distance: at,
            isNearSide: true,
            laneId: lane.id,
            pose: sample(at),
        });
        const arrival = createPosition(distance - TURN_LENGTH);

        return {
            arrival,
            departures: [
                createPosition(distance + TURN_LENGTH),
                ...graph.lanes.flatMap((opposite) => {
                    if (
                        opposite.segmentId !== lane.segmentId ||
                        opposite.startNodeId === lane.startNodeId ||
                        opposite.index !== 0
                    ) {
                        return [];
                    }
                    const across = projectOntoLane(opposite, beside.position);
                    const turned = createVehiclePathMetrics(
                        opposite.centerline,
                    );

                    return across === null || turned === null
                        ? []
                        : [
                              {
                                  distance: across.distance,
                                  isNearSide: false,
                                  laneId: opposite.id,
                                  pose: sampleVehiclePath(
                                      turned,
                                      across.distance,
                                  ),
                              },
                          ];
                }),
            ],
            place: {
                entrance: arrival.pose,
                id: `post-${lane.id}`,
                laneOffset: 0,
                spaces: [{ aisle: null, pose }],
            },
        };
    }

    return null;
}

function moveRight(
    { headingRadians, position }: ParkingPose,
    distance: number,
): ParkingPose {
    return {
        headingRadians,
        position: {
            x: position.x - Math.sin(headingRadians) * distance,
            z: position.z + Math.cos(headingRadians) * distance,
        },
    };
}
