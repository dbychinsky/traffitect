import { describe, expect, it } from 'vitest';
import {
    createAsymmetricGeometryFixtures,
    type AsymmetricGeometryFixture,
    type AsymmetricGeometryFixtureSection,
} from '#/roads/asymmetricGeometryFixtures';
import {
    getRoadProfileDescriptor,
    reverseAsymmetricRoadProfile,
    type AsymmetricRoadProfile,
    type RoadPoint,
    type RoadProfileDefinition,
} from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { isVehiclePathWithinPavement } from '#/roads/roadGeometry';
import { resolveAsymmetricFixtureLaneConnectivity } from '#/traffic/lanes/asymmetricFixtureLanes';
import {
    buildLaneGraph,
    resolvePhysicalLaneConnectivity,
    type LaneConnection,
    type LaneConnectionTrajectory,
    type LaneMovementType,
    type PhysicalLane,
    type PhysicalLaneConnectivity,
} from '#/traffic/lanes/laneGraph';
import type { LaneMovementConfiguration } from '#/traffic/lanes/laneMovementConfiguration';
import {
    getLaneEndTangent,
    getLaneStartTangent,
} from '#/traffic/lanes/laneTangents';
import { LARGEST_PASSENGER_CAR_DIMENSIONS } from '#/traffic/vehicles/vehicleTypes';

const ASYMMETRIC_PROFILES: readonly AsymmetricRoadProfile[] = [
    'asymmetric-1-forward-2-backward',
    'asymmetric-2-forward-1-backward',
    'asymmetric-2-forward-3-backward',
    'asymmetric-3-forward-2-backward',
];
const STRAIGHT_ANGLE_TOLERANCE: number = Math.PI / 6;
/** Minimum alignment of a trajectory end segment with its lane tangent. */
const TANGENT_DOT_PRODUCT: number = 0.96;
/** Largest distance between consecutive trajectory points. */
const MAXIMUM_TRAJECTORY_STEP: number = 1;
const POINT_PRECISION: number = 6;
/** Scale that makes a junction polygon too small for the largest vehicle. */
const REDUCED_SCALE: number = 0.5;

const FIXTURES: readonly AsymmetricGeometryFixture[] =
    createAsymmetricGeometryFixtures();

function getFixture(id: string): AsymmetricGeometryFixture {
    const fixture: AsymmetricGeometryFixture | undefined = FIXTURES.find(
        (candidate) => candidate.id === id,
    );

    if (fixture === undefined) {
        throw new Error(`Missing fixture '${id}'.`);
    }

    return fixture;
}

const JUNCTION_FIXTURE_IDS: readonly string[] = [
    'asymmetric-t-junction',
    'mixed-four-way',
    'angled-four-way',
];

function getLanesById(
    lanes: readonly PhysicalLane[],
): ReadonlyMap<string, PhysicalLane> {
    return new Map(lanes.map((lane) => [lane.id, lane]));
}

function getLane(
    lanesById: ReadonlyMap<string, PhysicalLane>,
    laneId: string,
): PhysicalLane {
    const lane: PhysicalLane | undefined = lanesById.get(laneId);

    if (lane === undefined) {
        throw new Error(`Missing lane '${laneId}'.`);
    }

    return lane;
}

function getDirectionalLaneCount(
    lanes: readonly PhysicalLane[],
    lane: PhysicalLane,
): number {
    return lanes.filter(
        (candidate) =>
            candidate.segmentId === lane.segmentId &&
            candidate.direction === lane.direction,
    ).length;
}

/** Classifies a movement from the lane tangents with a positive right side. */
function classifyMovement(
    source: PhysicalLane,
    target: PhysicalLane,
): LaneMovementType | null {
    const incoming = getLaneEndTangent(source);
    const outgoing = getLaneStartTangent(target);

    if (incoming === null || outgoing === null) {
        return null;
    }

    const angle: number = Math.atan2(
        incoming.x * outgoing.z - incoming.z * outgoing.x,
        incoming.x * outgoing.x + incoming.z * outgoing.z,
    );

    if (Math.abs(angle) <= STRAIGHT_ANGLE_TOLERANCE) {
        return 'straight';
    }

    if (Math.abs(angle) >= Math.PI - STRAIGHT_ANGLE_TOLERANCE) {
        return null;
    }

    return angle > 0 ? 'right' : 'left';
}

/** Checks the existing automatic assignment policy for junction nodes. */
function expectAutomaticPolicy(
    lanes: readonly PhysicalLane[],
    connections: readonly LaneConnection[],
): void {
    const lanesById = getLanesById(lanes);

    for (const connection of connections) {
        const source: PhysicalLane = getLane(
            lanesById,
            connection.sourceLaneId,
        );
        const target: PhysicalLane = getLane(
            lanesById,
            connection.targetLaneId,
        );
        const sourceCount: number = getDirectionalLaneCount(lanes, source);
        const targetCount: number = getDirectionalLaneCount(lanes, target);

        expect(source.endNodeId).toBe(connection.nodeId);
        expect(target.startNodeId).toBe(connection.nodeId);
        expect(source.segmentId).not.toBe(target.segmentId);
        expect(connection.movement).toBe(classifyMovement(source, target));

        if (connection.movement !== 'straight') {
            const isRight: boolean = connection.movement === 'right';
            const sourceOffset: number = isRight
                ? source.index
                : sourceCount - 1 - source.index;
            const targetOffset: number = isRight
                ? target.index
                : targetCount - 1 - target.index;

            expect(targetOffset).toBe(Math.min(sourceOffset, targetCount - 1));
            // Only a lane without another movement turns beside its neighbour.
            if (sourceOffset > 0) {
                expect(
                    connections.filter(
                        ({ sourceLaneId }) => sourceLaneId === source.id,
                    ),
                ).toHaveLength(1);
            }
        } else {
            // Lanes beside a lane that only turns right keep their order.
            const turnOnlyRight: number = lanes.filter(
                (lane) =>
                    lane.segmentId === source.segmentId &&
                    lane.direction === source.direction &&
                    lane.index < source.index &&
                    !connections.some(
                        (other) =>
                            other.sourceLaneId === lane.id &&
                            other.movement === 'straight',
                    ),
            ).length;
            expect(target.index).toBe(
                Math.min(source.index - turnOnlyRight, targetCount - 1),
            );
        }
    }
}

function expectSamePoint(actual: RoadPoint, expected: RoadPoint): void {
    expect(actual.x).toBeCloseTo(expected.x, POINT_PRECISION);
    expect(actual.z).toBeCloseTo(expected.z, POINT_PRECISION);
}

function getUnitDirection(from: RoadPoint, to: RoadPoint): RoadPoint {
    const length: number = Math.hypot(to.x - from.x, to.z - from.z);

    return { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
}

/** Checks trajectory endpoints, end tangents and continuity. */
function expectValidTrajectory(
    trajectory: LaneConnectionTrajectory,
    connection: LaneConnection,
    lanesById: ReadonlyMap<string, PhysicalLane>,
): void {
    const source: PhysicalLane = getLane(lanesById, connection.sourceLaneId);
    const target: PhysicalLane = getLane(lanesById, connection.targetLaneId);
    const points: readonly RoadPoint[] = trajectory.points;

    expect(points.every((point) => Number.isFinite(point.x))).toBe(true);
    expect(points.every((point) => Number.isFinite(point.z))).toBe(true);
    expectSamePoint(points[0], source.centerline.at(-1)!);
    expectSamePoint(points.at(-1)!, target.centerline[0]);

    if (points.length < 2) {
        return;
    }

    const sourceTangent = getLaneEndTangent(source)!;
    const targetTangent = getLaneStartTangent(target)!;
    const firstDirection: RoadPoint = getUnitDirection(points[0], points[1]);
    const lastDirection: RoadPoint = getUnitDirection(
        points.at(-2)!,
        points.at(-1)!,
    );

    expect(
        firstDirection.x * sourceTangent.x + firstDirection.z * sourceTangent.z,
    ).toBeGreaterThanOrEqual(TANGENT_DOT_PRODUCT);
    expect(
        lastDirection.x * targetTangent.x + lastDirection.z * targetTangent.z,
    ).toBeGreaterThanOrEqual(TANGENT_DOT_PRODUCT);

    for (let index: number = 1; index < points.length; index += 1) {
        expect(
            Math.hypot(
                points[index].x - points[index - 1].x,
                points[index].z - points[index - 1].z,
            ),
        ).toBeLessThan(MAXIMUM_TRAJECTORY_STEP);
    }
}

function getTrajectoriesById(
    trajectories: readonly LaneConnectionTrajectory[],
): ReadonlyMap<string, LaneConnectionTrajectory> {
    return new Map(
        trajectories.map((trajectory) => [trajectory.connectionId, trajectory]),
    );
}

function reverseProfile(profile: RoadProfileDefinition): RoadProfileDefinition {
    const asymmetricProfile: AsymmetricRoadProfile | undefined =
        ASYMMETRIC_PROFILES.find((candidate) => candidate === profile);

    return asymmetricProfile === undefined
        ? profile
        : reverseAsymmetricRoadProfile(asymmetricProfile);
}

/** Reverses every road of a fixture without changing its pavement. */
function reverseFixtureRoads(
    fixture: AsymmetricGeometryFixture,
): AsymmetricGeometryFixture {
    return {
        ...fixture,
        sections: fixture.sections.map(
            (section): AsymmetricGeometryFixtureSection => ({
                ...section,
                profile: reverseProfile(section.profile),
                referencePathPoints: [...section.referencePathPoints].reverse(),
                pathPoints: [...section.pathPoints].reverse(),
                junctionEndpoint:
                    section.junctionEndpoint === null
                        ? null
                        : section.junctionEndpoint === 'start'
                          ? 'end'
                          : 'start',
                hasStartCap: section.hasEndCap,
                hasEndCap: section.hasStartCap,
            }),
        ),
    };
}

/** Describes a connection by its physical endpoints and movement. */
function describePhysicalConnections(
    result: PhysicalLaneConnectivity & {
        readonly lanes: readonly PhysicalLane[];
    },
): readonly string[] {
    const lanesById = getLanesById(result.lanes);
    const trajectoriesById = getTrajectoriesById(result.trajectories);
    const format = (point: RoadPoint): string =>
        `${point.x.toFixed(5)},${point.z.toFixed(5)}`;

    return result.connections
        .map((connection) => {
            const source: PhysicalLane = getLane(
                lanesById,
                connection.sourceLaneId,
            );
            const target: PhysicalLane = getLane(
                lanesById,
                connection.targetLaneId,
            );
            const trajectory = trajectoriesById.get(connection.id);

            return `${format(source.centerline.at(-1)!)}>${format(target.centerline[0])}:${connection.movement}:${trajectory === undefined ? 'none' : trajectory.points.map(format).join(';')}`;
        })
        .sort();
}

describe('asymmetric junction lane connectivity', () => {
    it.each(JUNCTION_FIXTURE_IDS)(
        'assigns automatic movements with the existing policy in %s',
        (fixtureId) => {
            const result = resolveAsymmetricFixtureLaneConnectivity(
                getFixture(fixtureId),
            );

            expect(result.automaticConnections.length).toBeGreaterThan(0);
            expectAutomaticPolicy(result.lanes, result.automaticConnections);
        },
    );

    it.each(JUNCTION_FIXTURE_IDS)(
        'creates stable deterministic connection IDs in %s',
        (fixtureId) => {
            const first = resolveAsymmetricFixtureLaneConnectivity(
                getFixture(fixtureId),
            );
            const second = resolveAsymmetricFixtureLaneConnectivity(
                createAsymmetricGeometryFixtures().find(
                    (fixture) => fixture.id === fixtureId,
                )!,
            );
            const ids: readonly string[] = first.candidateConnections.map(
                (connection) => connection.id,
            );

            expect(second.candidateConnections).toEqual(
                first.candidateConnections,
            );
            expect(second.connections).toEqual(first.connections);
            expect(ids).toEqual([...ids].sort());

            for (const connection of [
                ...first.candidateConnections,
                ...first.automaticConnections,
            ]) {
                expect(connection.id).toBe(
                    `${connection.nodeId}:${connection.sourceLaneId}:${connection.targetLaneId}:${connection.movement}`,
                );
            }
        },
    );

    it.each(JUNCTION_FIXTURE_IDS)(
        'builds valid contained trajectories for effective connections in %s',
        (fixtureId) => {
            const fixture = getFixture(fixtureId);
            const result = resolveAsymmetricFixtureLaneConnectivity(fixture);
            const lanesById = getLanesById(result.lanes);
            const trajectoriesById = getTrajectoriesById(result.trajectories);

            expect(result.trajectories.length).toBeGreaterThan(0);

            for (const connection of result.connections) {
                const trajectory = trajectoriesById.get(connection.id);

                if (trajectory === undefined) {
                    expect(
                        result.trajectoryIssues.some(
                            (issue) => issue.connectionId === connection.id,
                        ),
                    ).toBe(true);
                    continue;
                }

                expectValidTrajectory(trajectory, connection, lanesById);
                expect(
                    isVehiclePathWithinPavement(
                        fixture,
                        trajectory.points,
                        LARGEST_PASSENGER_CAR_DIMENSIONS.length,
                        LARGEST_PASSENGER_CAR_DIMENSIONS.width,
                    ),
                ).toBe(true);
            }
        },
    );

    it.each(JUNCTION_FIXTURE_IDS)(
        'keeps only physically valid candidates with contained trajectories in %s',
        (fixtureId) => {
            const fixture = getFixture(fixtureId);
            const result = resolveAsymmetricFixtureLaneConnectivity(fixture);
            const lanesById = getLanesById(result.lanes);
            const trajectoriesById = getTrajectoriesById(
                result.candidateTrajectories,
            );

            expect(result.candidateConnections.length).toBeGreaterThan(
                result.automaticConnections.length,
            );

            for (const connection of result.candidateConnections) {
                const source = getLane(lanesById, connection.sourceLaneId);
                const target = getLane(lanesById, connection.targetLaneId);
                const trajectory = trajectoriesById.get(connection.id);

                expect(source.segmentId).not.toBe(target.segmentId);
                expect(connection.movement).toBe(
                    classifyMovement(source, target),
                );
                expect(trajectory).toBeDefined();
                expectValidTrajectory(trajectory!, connection, lanesById);
                expect(
                    isVehiclePathWithinPavement(
                        fixture,
                        trajectory!.points,
                        LARGEST_PASSENGER_CAR_DIMENSIONS.length,
                        LARGEST_PASSENGER_CAR_DIMENSIONS.width,
                    ),
                ).toBe(true);
            }
        },
    );

    it('connects every asymmetric profile in both directions', () => {
        const result = resolveAsymmetricFixtureLaneConnectivity(
            getFixture('angled-four-way'),
        );
        const lanesById = getLanesById(result.lanes);
        const trajectoryIds: ReadonlySet<string> = new Set(
            result.trajectories.map((trajectory) => trajectory.connectionId),
        );
        const connectedProfiles = (side: 'source' | 'target') =>
            new Set(
                result.connections
                    .filter((connection) => trajectoryIds.has(connection.id))
                    .map(
                        (connection) =>
                            getLane(
                                lanesById,
                                side === 'source'
                                    ? connection.sourceLaneId
                                    : connection.targetLaneId,
                            ).roadProfile,
                    ),
            );

        expect(result.trajectoryIssues).toEqual([]);
        expect([...connectedProfiles('source')].sort()).toEqual(
            [...ASYMMETRIC_PROFILES].sort(),
        );
        expect([...connectedProfiles('target')].sort()).toEqual(
            [...ASYMMETRIC_PROFILES].sort(),
        );

        for (const lane of result.lanes) {
            if (lane.endNodeId === 'angled-four-way') {
                expect(
                    result.connections.some(
                        (connection) => connection.sourceLaneId === lane.id,
                    ),
                ).toBe(true);
            }
        }
    });

    it('connects approaches with different incoming and outgoing lane counts', () => {
        let mismatchedCount: number = 0;

        for (const fixtureId of JUNCTION_FIXTURE_IDS) {
            const result = resolveAsymmetricFixtureLaneConnectivity(
                getFixture(fixtureId),
            );
            const lanesById = getLanesById(result.lanes);
            const trajectoryIds: ReadonlySet<string> = new Set(
                result.trajectories.map(
                    (trajectory) => trajectory.connectionId,
                ),
            );

            for (const connection of result.connections) {
                const source = getLane(lanesById, connection.sourceLaneId);
                const target = getLane(lanesById, connection.targetLaneId);

                if (
                    trajectoryIds.has(connection.id) &&
                    getDirectionalLaneCount(result.lanes, source) !==
                        getDirectionalLaneCount(result.lanes, target)
                ) {
                    mismatchedCount += 1;
                }
            }
        }

        expect(mismatchedCount).toBeGreaterThan(0);
    });

    it('lets several movements share one outgoing lane', () => {
        const result = resolveAsymmetricFixtureLaneConnectivity(
            getFixture('mixed-four-way'),
        );
        const sourcesByTarget: Map<string, Set<string>> = new Map();

        for (const connection of result.connections) {
            const sources: Set<string> =
                sourcesByTarget.get(connection.targetLaneId) ?? new Set();

            sources.add(connection.sourceLaneId);
            sourcesByTarget.set(connection.targetLaneId, sources);
        }

        expect(
            [...sourcesByTarget.values()].some((sources) => sources.size > 1),
        ).toBe(true);
    });

    it('connects mixed symmetric, one-way and asymmetric approaches', () => {
        const result = resolveAsymmetricFixtureLaneConnectivity(
            getFixture('mixed-four-way'),
        );
        const lanesById = getLanesById(result.lanes);
        const trajectoryIds: ReadonlySet<string> = new Set(
            result.trajectories.map((trajectory) => trajectory.connectionId),
        );
        const profilePairs: ReadonlySet<string> = new Set(
            result.connections
                .filter((connection) => trajectoryIds.has(connection.id))
                .map(
                    (connection) =>
                        `${getLane(lanesById, connection.sourceLaneId).roadProfile}>${getLane(lanesById, connection.targetLaneId).roadProfile}`,
                ),
        );
        const isAsymmetric = (profile: string): boolean =>
            profile.startsWith('asymmetric-');
        const hasPair = (
            sourceTest: (profile: string) => boolean,
            targetTest: (profile: string) => boolean,
        ): boolean =>
            [...profilePairs].some((pair) => {
                const [source, target] = pair.split('>');

                return sourceTest(source) && targetTest(target);
            });

        expect(hasPair((p) => p === 'four-lane', isAsymmetric)).toBe(true);
        expect(hasPair(isAsymmetric, (p) => p === 'four-lane')).toBe(true);
        expect(hasPair((p) => p === 'one-way-two-lane', isAsymmetric)).toBe(
            true,
        );
    });

    it.each(['asymmetric-t-junction', 'angled-four-way'])(
        'matches the physical connections of %s with reversed road orientations',
        (fixtureId) => {
            const fixture = getFixture(fixtureId);
            const reversedFixture = reverseFixtureRoads(fixture);
            const result = resolveAsymmetricFixtureLaneConnectivity(fixture);
            const reversedResult =
                resolveAsymmetricFixtureLaneConnectivity(reversedFixture);

            expect(
                reversedResult.lanes.map((lane) => lane.id).sort(),
            ).not.toEqual(result.lanes.map((lane) => lane.id).sort());
            expect(describePhysicalConnections(reversedResult)).toEqual(
                describePhysicalConnections(result),
            );
            expectAutomaticPolicy(
                reversedResult.lanes,
                reversedResult.automaticConnections,
            );
        },
    );

    it('connects rotated and curved approaches', () => {
        const fixture = getFixture('angled-four-way');
        const curvedSectionIds: ReadonlySet<string> = new Set(
            fixture.sections
                .filter((section) => section.referencePathPoints.length > 2)
                .map((section) => section.id),
        );
        const result = resolveAsymmetricFixtureLaneConnectivity(fixture);
        const lanesById = getLanesById(result.lanes);

        expect(curvedSectionIds.size).toBeGreaterThan(0);
        expect(
            result.trajectories.some((trajectory) => {
                const connection = result.connections.find(
                    (candidate) => candidate.id === trajectory.connectionId,
                )!;

                return (
                    curvedSectionIds.has(
                        getLane(lanesById, connection.sourceLaneId).segmentId,
                    ) ||
                    curvedSectionIds.has(
                        getLane(lanesById, connection.targetLaneId).segmentId,
                    )
                );
            }),
        ).toBe(true);
        expect(
            new Set(
                result.connections.map((connection) => connection.movement),
            ),
        ).toEqual(new Set(['left', 'right', 'straight']));
    });

    it.each([
        ['asymmetric-t-junction', 7],
        ['mixed-four-way', 12],
        ['angled-four-way', 14],
    ])(
        'builds a valid trajectory for every automatic connection of %s',
        (fixtureId, automaticCount) => {
            const result = resolveAsymmetricFixtureLaneConnectivity(
                getFixture(fixtureId),
            );

            expect(result.automaticConnections).toHaveLength(automaticCount);
            expect(result.trajectories).toHaveLength(automaticCount);
            expect(result.trajectoryIssues).toEqual([]);
        },
    );

    it('builds the tight right turn of the asymmetric T-junction', () => {
        const fixture = getFixture('asymmetric-t-junction');
        const result = resolveAsymmetricFixtureLaneConnectivity(fixture);
        const connectionId: string =
            'asymmetric-t-junction:t-west:forward:0:t-north:forward:0:right';
        const trajectory = getTrajectoriesById(result.trajectories).get(
            connectionId,
        );

        expect(
            result.automaticConnections.some(
                (connection) => connection.id === connectionId,
            ),
        ).toBe(true);
        expect(trajectory).toBeDefined();
        expectValidTrajectory(
            trajectory!,
            result.connections.find(
                (connection) => connection.id === connectionId,
            )!,
            getLanesById(result.lanes),
        );
        expect(
            isVehiclePathWithinPavement(
                fixture,
                trajectory!.points,
                LARGEST_PASSENGER_CAR_DIMENSIONS.length,
                LARGEST_PASSENGER_CAR_DIMENSIONS.width,
            ),
        ).toBe(true);
    });

    it('builds shifted straight trajectories between the one-way and the curved approach', () => {
        const fixture = getFixture('mixed-four-way');
        const result = resolveAsymmetricFixtureLaneConnectivity(fixture);
        const lanesById = getLanesById(result.lanes);
        const trajectoriesById = getTrajectoriesById(result.trajectories);

        for (const index of [0, 1]) {
            const connection = result.connections.find(
                (candidate) =>
                    candidate.sourceLaneId.endsWith(`arm-4:forward:${index}`) &&
                    candidate.targetLaneId.endsWith(`arm-2:backward:${index}`),
            )!;
            const source = getLane(lanesById, connection.sourceLaneId);
            const target = getLane(lanesById, connection.targetLaneId);
            const trajectory = trajectoriesById.get(connection.id);
            const sourceTangent = getLaneEndTangent(source)!;
            const start = source.centerline.at(-1)!;
            const end = target.centerline[0];
            const along: number =
                (end.x - start.x) * sourceTangent.x +
                (end.z - start.z) * sourceTangent.z;
            const lateral: number = Math.abs(
                (end.x - start.x) * -sourceTangent.z +
                    (end.z - start.z) * sourceTangent.x,
            );

            expect(connection.movement).toBe('straight');
            expect(lateral).toBeGreaterThan(1);
            expect(trajectory).toBeDefined();
            expectValidTrajectory(trajectory!, connection, lanesById);
            expect(
                isVehiclePathWithinPavement(
                    fixture,
                    trajectory!.points,
                    LARGEST_PASSENGER_CAR_DIMENSIONS.length,
                    LARGEST_PASSENGER_CAR_DIMENSIONS.width,
                ),
            ).toBe(true);

            for (const point of trajectory!.points) {
                const pointAlong: number =
                    (point.x - start.x) * sourceTangent.x +
                    (point.z - start.z) * sourceTangent.z;

                expect(pointAlong).toBeGreaterThanOrEqual(-1e-6);
                expect(pointAlong).toBeLessThanOrEqual(along + 1e-6);
            }
        }
    });

    it('rejects automatic connections that leave a reduced junction pavement', () => {
        const fixture = getFixture('angled-four-way');
        const connected = resolveAsymmetricFixtureLaneConnectivity(fixture);
        const reducedFixture: AsymmetricGeometryFixture = {
            ...fixture,
            junctions: fixture.junctions.map((junction) => {
                const centre: RoadPoint = {
                    x:
                        junction.points.reduce(
                            (sum, point) => sum + point.x,
                            0,
                        ) / junction.points.length,
                    z:
                        junction.points.reduce(
                            (sum, point) => sum + point.z,
                            0,
                        ) / junction.points.length,
                };

                return {
                    ...junction,
                    points: junction.points.map((point) => ({
                        x: centre.x + (point.x - centre.x) * REDUCED_SCALE,
                        z: centre.z + (point.z - centre.z) * REDUCED_SCALE,
                    })),
                };
            }),
        };
        const result = resolvePhysicalLaneConnectivity({
            lanes: connected.lanes,
            pavement: reducedFixture,
            multiRoadJunctionNodeIds: new Set([fixture.id]),
            curvedSegmentIds: new Set(),
            movementConfigurations: [],
        });
        const rejectedIds: ReadonlySet<string> = new Set(
            result.trajectoryIssues.map((issue) => issue.connectionId),
        );

        expect(rejectedIds.size).toBeGreaterThan(0);
        expect(result.automaticConnections).toEqual(
            connected.automaticConnections,
        );

        for (const trajectory of result.trajectories) {
            expect(rejectedIds.has(trajectory.connectionId)).toBe(false);
            expect(
                isVehiclePathWithinPavement(
                    reducedFixture,
                    trajectory.points,
                    LARGEST_PASSENGER_CAR_DIMENSIONS.length,
                    LARGEST_PASSENGER_CAR_DIMENSIONS.width,
                ),
            ).toBe(true);
        }

        expect(result.trajectories.length + rejectedIds.size).toBe(
            result.automaticConnections.length,
        );
    });

    it('rejects every junction trajectory when the junction pavement is missing', () => {
        const fixture = getFixture('angled-four-way');
        const connected = resolveAsymmetricFixtureLaneConnectivity(fixture);
        const result = resolvePhysicalLaneConnectivity({
            lanes: connected.lanes,
            pavement: { sections: fixture.sections, junctions: [] },
            multiRoadJunctionNodeIds: new Set([fixture.id]),
            curvedSegmentIds: new Set(),
            movementConfigurations: [],
        });

        expect(result.automaticConnections).toEqual(
            connected.automaticConnections,
        );
        expect(result.candidateConnections).toEqual([]);
        expect(result.trajectories).toEqual([]);
        expect(
            result.trajectoryIssues.map((issue) => issue.connectionId).sort(),
        ).toEqual(
            result.automaticConnections.map((connection) => connection.id),
        );
    });

    it('applies movement configurations to physically valid candidates', () => {
        const fixture = getFixture('angled-four-way');
        const connected = resolveAsymmetricFixtureLaneConnectivity(fixture);
        const sourceLaneId: string = 'angled-four-way-arm-1:backward:0';
        const custom: LaneMovementConfiguration = {
            arrowVisibility: 'hidden',
            direction: 'backward',
            laneIndex: 0,
            mode: 'custom',
            allowedMovements: ['left'],
            nodeId: fixture.id,
            segmentId: 'angled-four-way-arm-1',
        };
        const result = resolvePhysicalLaneConnectivity({
            lanes: connected.lanes,
            pavement: fixture,
            multiRoadJunctionNodeIds: new Set([fixture.id]),
            curvedSegmentIds: new Set(
                fixture.sections
                    .filter((section) => section.referencePathPoints.length > 2)
                    .map((section) => section.id),
            ),
            movementConfigurations: [custom],
        });
        const sourceConnections = result.connections.filter(
            (connection) => connection.sourceLaneId === sourceLaneId,
        );

        expect(result.automaticConnections).toEqual(
            connected.automaticConnections,
        );
        expect(sourceConnections.length).toBeGreaterThan(0);
        expect(
            sourceConnections.every(
                (connection) =>
                    connection.movement === 'left' &&
                    result.candidateConnections.includes(connection),
            ),
        ).toBe(true);
        expect(
            result.excludedByMovementRestrictionConnectionIds.length,
        ).toBeGreaterThan(0);
        expect(
            result.connections.filter(
                (connection) => connection.sourceLaneId !== sourceLaneId,
            ),
        ).toEqual(
            connected.connections.filter(
                (connection) => connection.sourceLaneId !== sourceLaneId,
            ),
        );
    });

    it('reports explicit destinations without a valid candidate', () => {
        const fixture = getFixture('angled-four-way');
        const connected = resolveAsymmetricFixtureLaneConnectivity(fixture);
        const explicit: LaneMovementConfiguration = {
            arrowVisibility: 'hidden',
            direction: 'backward',
            laneIndex: 0,
            mode: 'explicit',
            destinations: [
                {
                    direction: 'forward',
                    laneIndex: 0,
                    segmentId: 'angled-four-way-arm-1',
                },
            ],
            nodeId: fixture.id,
            segmentId: 'angled-four-way-arm-1',
        };
        const result = resolvePhysicalLaneConnectivity({
            lanes: connected.lanes,
            pavement: fixture,
            multiRoadJunctionNodeIds: new Set([fixture.id]),
            curvedSegmentIds: new Set(),
            movementConfigurations: [explicit],
        });

        expect(result.unavailableExplicitConnectionKeys).toEqual([
            'angled-four-way:angled-four-way-arm-1:backward:0->angled-four-way-arm-1:forward:0',
        ]);
        expect(
            result.connections.some(
                (connection) =>
                    connection.sourceLaneId ===
                    'angled-four-way-arm-1:backward:0',
            ),
        ).toBe(false);
    });
});

describe('symmetric and one-way connectivity compatibility', () => {
    it('keeps the automatic policy and valid trajectories for existing profiles', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'center', point: { x: 0, z: 0 } },
                { id: 'west', point: { x: -10, z: 0 } },
                { id: 'east', point: { x: 10, z: 0 } },
                { id: 'north', point: { x: 0, z: -10 } },
                { id: 'south', point: { x: 0, z: 10 } },
            ],
            segments: [
                {
                    id: 'west-road',
                    startNodeId: 'west',
                    endNodeId: 'center',
                    profile: 'four-lane',
                },
                {
                    id: 'east-road',
                    startNodeId: 'center',
                    endNodeId: 'east',
                    profile: 'four-lane',
                },
                {
                    id: 'north-road',
                    startNodeId: 'north',
                    endNodeId: 'center',
                    profile: 'one-way-two-lane',
                },
                {
                    id: 'south-road',
                    startNodeId: 'center',
                    endNodeId: 'south',
                    profile: 'two-lane',
                },
            ],
        };
        const graph = buildLaneGraph(network);
        const lanesById = getLanesById(graph.lanes);
        const trajectoriesById = getTrajectoriesById(graph.trajectories);

        expect(graph.connections.length).toBeGreaterThan(0);
        expectAutomaticPolicy(graph.lanes, graph.automaticConnections ?? []);

        for (const connection of graph.connections) {
            const trajectory = trajectoriesById.get(connection.id);

            if (trajectory !== undefined) {
                expectValidTrajectory(trajectory, connection, lanesById);
            }
        }

        expect(
            getRoadProfileDescriptor('one-way-two-lane').backwardLaneCount,
        ).toBe(0);
    });
});
