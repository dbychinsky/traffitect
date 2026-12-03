import type {
    AsymmetricGeometryFixture,
    AsymmetricGeometryFixtureSection,
    FixtureJunctionEndpoint,
} from '#/roads/asymmetricGeometryFixtures';
import type { RoadNodeId } from '#/roads/model';
import {
    createPhysicalSegmentLanes,
    type PhysicalLane,
} from '#/traffic/lanes/laneGraph';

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
 * Lane connectivity across fixture junctions is not resolved.
 */
export function createAsymmetricFixtureLanes(
    fixture: AsymmetricGeometryFixture,
): readonly PhysicalLane[] {
    return Object.freeze(fixture.sections.flatMap(createFixtureSectionLanes));
}
