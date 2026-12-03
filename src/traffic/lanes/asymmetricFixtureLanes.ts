import type {
    AsymmetricGeometryFixture,
    AsymmetricGeometryFixtureSection,
    FixtureJunctionEndpoint,
} from '#/roads/asymmetricGeometryFixtures';
import type { RoadNodeId } from '#/roads/model';
import {
    createLaneGraphFromConnectivity,
    createPhysicalSegmentLanes,
    resolvePhysicalLaneConnectivity,
    type LaneGraph,
    type PhysicalLane,
    type PhysicalLaneConnectivity,
} from '#/traffic/lanes/laneGraph';

/**
 * Contains the physical lanes of a fixture and their validated junction
 * connections and trajectories.
 */
export interface AsymmetricFixtureLaneConnectivity extends PhysicalLaneConnectivity {
    readonly lanes: readonly PhysicalLane[];
}

/**
 * Returns the node ID of one fixture section endpoint.
 *
 * An endpoint that meets a fixture junction uses the junction ID, so lanes of
 * all incident roads share that node. A free endpoint uses a section-local ID.
 */
export function getFixtureSectionNodeId(
    section: AsymmetricGeometryFixtureSection,
    endpoint: FixtureJunctionEndpoint,
): RoadNodeId {
    return section.junctionId !== null && section.junctionEndpoint === endpoint
        ? section.junctionId
        : `${section.id}:${endpoint}`;
}

/**
 * Generates the physical lanes of one fixture section with the production
 * lane generator, including trimmed junction approaches.
 */
export function createFixtureSectionLanes(
    section: AsymmetricGeometryFixtureSection,
): readonly PhysicalLane[] {
    return createPhysicalSegmentLanes({
        id: section.id,
        startNodeId: getFixtureSectionNodeId(section, 'start'),
        endNodeId: getFixtureSectionNodeId(section, 'end'),
        profile: section.profile,
        referencePath: section.referencePathPoints,
        trimmedReferencePath: section.pathPoints,
    });
}

/**
 * Generates the physical lanes of every section in a fixture.
 * See `resolveAsymmetricFixtureLaneConnectivity` for junction connections.
 */
export function createAsymmetricFixtureLanes(
    fixture: AsymmetricGeometryFixture,
): readonly PhysicalLane[] {
    return Object.freeze(fixture.sections.flatMap(createFixtureSectionLanes));
}

/**
 * Connects the physical lanes of a fixture across its junctions with the
 * production connectivity and trajectory pipeline.
 *
 * The fixture pavement validates vehicle footprints. Fixtures have no
 * movement configurations, so the effective connections are the automatic
 * connections.
 */
export function resolveAsymmetricFixtureLaneConnectivity(
    fixture: AsymmetricGeometryFixture,
): AsymmetricFixtureLaneConnectivity {
    const lanes: readonly PhysicalLane[] =
        createAsymmetricFixtureLanes(fixture);

    return Object.freeze({
        ...resolvePhysicalLaneConnectivity({
            lanes,
            pavement: fixture,
            multiRoadJunctionNodeIds: new Set(
                fixture.junctions.map((junction) => junction.id),
            ),
            curvedSegmentIds: new Set(
                fixture.sections
                    .filter((section) => section.referencePathPoints.length > 2)
                    .map((section) => section.id),
            ),
            movementConfigurations: [],
        }),
        lanes,
    });
}

/**
 * Builds one lane graph for all fixtures, so routing and vehicle simulation
 * run on the same validated lanes, connections and trajectories.
 *
 * Fixture section IDs are unique, so lane and node IDs never collide.
 * Lanes keep the profile definition of their section, including asymmetric
 * profiles that road networks do not support yet.
 */
export function createAsymmetricFixtureLaneGraph(
    fixtures: readonly AsymmetricGeometryFixture[],
): LaneGraph {
    const results: readonly AsymmetricFixtureLaneConnectivity[] = fixtures.map(
        resolveAsymmetricFixtureLaneConnectivity,
    );

    return createLaneGraphFromConnectivity(
        results.flatMap((result) => result.lanes),
        {
            automaticConnections: results.flatMap(
                (result) => result.automaticConnections,
            ),
            candidateConnections: results.flatMap(
                (result) => result.candidateConnections,
            ),
            candidateTrajectories: results.flatMap(
                (result) => result.candidateTrajectories,
            ),
            connections: results.flatMap((result) => result.connections),
            excludedByMovementRestrictionConnectionIds: results.flatMap(
                (result) => result.excludedByMovementRestrictionConnectionIds,
            ),
            trajectories: results.flatMap((result) => result.trajectories),
            trajectoryIssues: results.flatMap(
                (result) => result.trajectoryIssues,
            ),
            unavailableExplicitConnectionKeys: results.flatMap(
                (result) => result.unavailableExplicitConnectionKeys,
            ),
            unavailableMovementConfigurationOwnerKeys: results.flatMap(
                (result) => result.unavailableMovementConfigurationOwnerKeys,
            ),
        },
    );
}
