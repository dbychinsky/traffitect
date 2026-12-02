import { describe, expect, it } from 'vitest';
import {
    createProfileRoadStripGeometry,
    ROAD_ELEVATION,
} from '#/scene/roads/roadRenderGeometry';
import { createRoadsideGeometry } from '#/scene/roads/roadsideRenderGeometry';
import {
    createAsymmetricGeometryFixtures,
    type AsymmetricGeometryFixture,
} from '#/roads/asymmetricGeometryFixtures';
import { calculatePathOffsetPoint } from '#/roads/roadGeometry';
import { getRoadProfileDescriptor, type RoadPoint } from '#/roads/model';
import {
    isPointWithinProfilePavement,
    isVehiclePathWithinPavement,
} from '#/roads/roadPavement';
import { getRoadEndCap } from '#/roads/roadEndCaps';

const FIXTURES: readonly AsymmetricGeometryFixture[] =
    createAsymmetricGeometryFixtures();

describe('complete asymmetric geometry fixtures', () => {
    it('includes every requested profile, curve, junction, and orientation case', () => {
        expect(FIXTURES.map((fixture) => fixture.id)).toEqual([
            'straight-1-forward-2-backward',
            'straight-2-forward-1-backward',
            'straight-2-forward-3-backward',
            'straight-3-forward-2-backward',
            'curved-1-forward-2-backward',
            'curved-2-forward-3-backward',
            'asymmetric-t-junction',
            'mixed-four-way',
            'angled-four-way',
        ]);
        expect(
            FIXTURES.some((fixture) => fixture.roadsideTreatment === 'curb'),
        ).toBe(true);
        expect(
            FIXTURES.some(
                (fixture) => fixture.roadsideTreatment === 'sidewalk',
            ),
        ).toBe(true);
    });

    it('renders the descriptor pavement width around unchanged straight paths', () => {
        const straightFixtures: readonly AsymmetricGeometryFixture[] =
            FIXTURES.slice(0, 4);

        for (const fixture of straightFixtures) {
            const section = fixture.sections[0];
            const geometry = createProfileRoadStripGeometry(
                section.pathPoints,
                section.profile,
                ROAD_ELEVATION,
            );
            geometry.computeBoundingBox();
            const bounds = geometry.boundingBox;
            const descriptor = getRoadProfileDescriptor(section.profile);

            expect(bounds).not.toBeNull();
            if (bounds === null) {
                continue;
            }
            expect(bounds.max.z - bounds.min.z).toBeCloseTo(
                descriptor.pavedWidth,
                5,
            );
            expect(section.referencePathPoints[0].x).toBe(fixture.origin.x - 5);
            expect(section.referencePathPoints.at(-1)?.x).toBe(
                fixture.origin.x + 5,
            );
            expect(section.pathPoints).toEqual(section.referencePathPoints);
            expectInteriorReferencePointsToBePreserved(section);
            geometry.dispose();
        }
    });

    it('uses the production end-cap dimensions and pavement containment', () => {
        for (const fixture of FIXTURES) {
            for (const section of fixture.sections) {
                const descriptor = getRoadProfileDescriptor(section.profile);
                const midpointIndex: number = Math.floor(
                    section.referencePathPoints.length / 2,
                );
                const centerPoint: RoadPoint =
                    section.referencePathPoints[midpointIndex];
                const outsideEdge: RoadPoint = calculatePathOffsetPoint(
                    section.referencePathPoints,
                    midpointIndex,
                    descriptor.rightBoundaryOffset + 0.5,
                );

                expect(
                    isPointWithinProfilePavement(
                        section.referencePathPoints,
                        section.profile,
                        centerPoint,
                    ),
                ).toBe(true);
                expect(
                    isPointWithinProfilePavement(
                        section.referencePathPoints,
                        section.profile,
                        outsideEdge,
                    ),
                ).toBe(false);

                if (section.hasStartCap) {
                    expect(
                        getRoadEndCap(
                            section.pathPoints,
                            section.profile,
                            'start',
                        )?.radius,
                    ).toBeCloseTo(descriptor.pavedWidth / 2, 8);
                }
                if (section.hasEndCap) {
                    expect(
                        getRoadEndCap(
                            section.pathPoints,
                            section.profile,
                            'end',
                        )?.radius,
                    ).toBeCloseTo(descriptor.pavedWidth / 2, 8);
                }
            }
        }
    });

    it('keeps trimmed road sections connected to valid junction contours', () => {
        for (const fixture of FIXTURES.filter(
            (candidate) => candidate.junctions.length > 0,
        )) {
            const openingCount: number = fixture.junctions.reduce(
                (count, junction) =>
                    count +
                    junction.geometry.boundarySegments.filter(
                        (segment) =>
                            segment.kind === 'line' && segment.isRoadOpening,
                    ).length,
                0,
            );
            const connectedSectionCount: number = fixture.sections.filter(
                (section) => section.junctionId !== null,
            ).length;

            expect(openingCount).toBe(connectedSectionCount);
            for (const section of fixture.sections.filter(
                (candidate) => candidate.junctionId !== null,
            )) {
                expectJunctionMouthMatchesSection(fixture, section);
            }
            for (const section of fixture.sections) {
                expect(
                    isVehiclePathWithinPavement(
                        fixture,
                        section.pathPoints,
                        0.2,
                        0.2,
                    ),
                ).toBe(true);
            }
        }
    });

    it('builds continuous curb and sidewalk geometry through each fixture union', () => {
        for (const fixture of FIXTURES) {
            const roadsideGeometry = createRoadsideGeometry(
                fixture,
                fixture.roadsideTreatment,
            );
            const positions = roadsideGeometry.getAttribute('position');

            expect(positions.count).toBeGreaterThan(0);
            for (let index: number = 0; index < positions.count; index += 1) {
                expect(Number.isFinite(positions.getX(index))).toBe(true);
                expect(Number.isFinite(positions.getY(index))).toBe(true);
                expect(Number.isFinite(positions.getZ(index))).toBe(true);
            }
            roadsideGeometry.dispose();
        }
    });
});

function expectJunctionMouthMatchesSection(
    fixture: AsymmetricGeometryFixture,
    section: AsymmetricGeometryFixture['sections'][number],
): void {
    const junction = fixture.junctions.find(
        (candidate) => candidate.id === section.junctionId,
    );
    expect(junction).toBeDefined();
    if (junction === undefined) {
        return;
    }

    const endpointIndex: number =
        section.junctionEndpoint === 'start'
            ? 0
            : section.pathPoints.length - 1;
    const descriptor = getRoadProfileDescriptor(section.profile);
    const expectedMouthPoints: readonly RoadPoint[] = [
        calculatePathOffsetPoint(
            section.pathPoints,
            endpointIndex,
            descriptor.rightBoundaryOffset,
        ),
        calculatePathOffsetPoint(
            section.pathPoints,
            endpointIndex,
            descriptor.leftBoundaryOffset,
        ),
    ];
    const openingPoints: readonly RoadPoint[] =
        getJunctionOpeningPoints(junction);

    for (const expectedPoint of expectedMouthPoints) {
        const isMouthPointPresent: boolean = openingPoints.some(
            (openingPoint) => arePointsEqual(openingPoint, expectedPoint),
        );
        expect(
            isMouthPointPresent,
            `${fixture.title}: missing ${section.id} mouth point ${JSON.stringify(expectedPoint)} from ${JSON.stringify(openingPoints)}`,
        ).toBe(true);
    }
}

function getJunctionOpeningPoints(
    junction: AsymmetricGeometryFixture['junctions'][number],
): readonly RoadPoint[] {
    return junction.geometry.boundarySegments.flatMap((segment) =>
        segment.kind === 'line' && segment.isRoadOpening
            ? [segment.start, segment.end]
            : [],
    );
}

function expectInteriorReferencePointsToBePreserved(
    section: AsymmetricGeometryFixture['sections'][number],
): void {
    expect(
        section.pathPoints
            .slice(1, -1)
            .every((point) =>
                section.referencePathPoints.some((referencePoint) =>
                    arePointsEqual(point, referencePoint),
                ),
            ),
    ).toBe(true);
}

function arePointsEqual(first: RoadPoint, second: RoadPoint): boolean {
    return (
        Math.abs(first.x - second.x) < 0.0001 &&
        Math.abs(first.z - second.z) < 0.0001
    );
}
