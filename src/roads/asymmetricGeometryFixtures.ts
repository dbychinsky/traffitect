import { createCurvedRoadPath, trimRoadPath } from '#/roads/roadGeometry';
import {
    createJunctionGeometryFromIncidentRoads,
    getOrientedRoadBoundaryOffsets,
    type IncidentRoad,
    type MultiRoadJunction,
} from '#/roads/roadJunctionGeometry';
import type {
    RoadPavementJunction,
    RoadPavementLayout,
    RoadPavementSection,
} from '#/roads/roadGeometryTypes';
import { type RoadPoint, type RoadProfileDefinition } from '#/roads/model';
import { validateProfileRoadStrip } from '#/roads/roadStripValidation';
import type { RoadsideTreatment } from '#/roads/roadsideTreatment';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

/**
 * Identifies which segment endpoint meets a fixture junction.
 */
export type FixtureJunctionEndpoint = 'start' | 'end';

interface FixtureRoadBase {
    readonly id: string;
    readonly profile: RoadProfileDefinition;
    readonly pathPoints: readonly RoadPoint[];
}

type FixtureRoadDefinition = FixtureRoadBase &
    (
        | {
              readonly junctionId: string;
              readonly junctionEndpoint: FixtureJunctionEndpoint;
          }
        | {
              readonly junctionId: null;
              readonly junctionEndpoint: null;
          }
    );

interface FixtureJunctionDefinition {
    readonly id: string;
    readonly center: RoadPoint;
    readonly roadIds: readonly string[];
}

interface FixtureDefinition {
    readonly id: string;
    readonly title: string;
    readonly origin: RoadPoint;
    readonly roadsideTreatment: RoadsideTreatment;
    readonly roads: readonly FixtureRoadDefinition[];
    readonly junctions: readonly FixtureJunctionDefinition[];
}

/**
 * Describes one production-profile road section used by a visual fixture.
 */
export interface AsymmetricGeometryFixtureSection extends RoadPavementSection {
    readonly id: string;
    readonly referencePathPoints: readonly RoadPoint[];
    readonly junctionId: string | null;
    readonly junctionEndpoint: FixtureJunctionEndpoint | null;
}

/**
 * Describes one production-generated multi-road fixture junction.
 */
export interface AsymmetricGeometryFixtureJunction extends RoadPavementJunction {
    readonly id: string;
    readonly geometry: MultiRoadJunction;
}

/**
 * Contains complete road, junction, pavement-query, and roadside fixture data.
 */
export interface AsymmetricGeometryFixture extends RoadPavementLayout {
    readonly id: string;
    readonly title: string;
    readonly origin: RoadPoint;
    readonly roadsideTreatment: RoadsideTreatment;
    readonly sections: readonly AsymmetricGeometryFixtureSection[];
    readonly junctions: readonly AsymmetricGeometryFixtureJunction[];
}

/**
 * Identifies invalid source geometry while constructing development fixtures.
 */
export type AsymmetricGeometryFixtureErrorReason =
    'invalid-road-strip' | 'invalid-junction' | 'missing-junction-road';

/**
 * Reports an invalid road or junction in the asymmetric geometry fixtures.
 */
export class AsymmetricGeometryFixtureError extends Error {
    constructor(
        readonly reason: AsymmetricGeometryFixtureErrorReason,
        message: string,
    ) {
        super(message);
        this.name = 'AsymmetricGeometryFixtureError';
    }
}

const STRAIGHT_LENGTH: number = 10;
const JUNCTION_ARM_LENGTH: number = 8;
const CURVE_LATERAL_OFFSET: number = 2.4;

const FIXTURE_DEFINITIONS: readonly FixtureDefinition[] = [
    createStraightFixture(
        'straight-1-forward-2-backward',
        'Straight 1 forward + 2 backward',
        'asymmetric-1-forward-2-backward',
        { x: -22, z: 18 },
        'curb',
    ),
    createStraightFixture(
        'straight-2-forward-1-backward',
        'Straight 2 forward + 1 backward',
        'asymmetric-2-forward-1-backward',
        { x: -8, z: 18 },
        'sidewalk',
    ),
    createStraightFixture(
        'straight-2-forward-3-backward',
        'Straight 2 forward + 3 backward',
        'asymmetric-2-forward-3-backward',
        { x: 7, z: 18 },
        'sidewalk',
    ),
    createStraightFixture(
        'straight-3-forward-2-backward',
        'Straight 3 forward + 2 backward',
        'asymmetric-3-forward-2-backward',
        { x: 23, z: 18 },
        'curb',
    ),
    createCurvedFixture(
        'curved-1-forward-2-backward',
        'Curved 1+2 road',
        'asymmetric-1-forward-2-backward',
        { x: -10, z: 3 },
        'sidewalk',
    ),
    createCurvedFixture(
        'curved-2-forward-3-backward',
        'Curved 2+3 road',
        'asymmetric-2-forward-3-backward',
        { x: 10, z: 3 },
        'curb',
    ),
    createTJunctionFixture(),
    createMixedIntersectionFixture(),
    createAngledIntersectionFixture(),
];

/**
 * Builds deterministic fixtures with the production road geometry algorithms.
 */
export function createAsymmetricGeometryFixtures(): readonly AsymmetricGeometryFixture[] {
    return FIXTURE_DEFINITIONS.map(buildFixture);
}

function buildFixture(
    definition: FixtureDefinition,
): AsymmetricGeometryFixture {
    const worldRoadPoints: ReadonlyMap<string, readonly RoadPoint[]> = new Map(
        definition.roads.map((road) => [
            road.id,
            translatePath(road.pathPoints, definition.origin),
        ]),
    );
    const fixtureJunctions: readonly AsymmetricGeometryFixtureJunction[] =
        definition.junctions.map((junction) =>
            buildFixtureJunction(definition, junction, worldRoadPoints),
        );
    const junctionsById: ReadonlyMap<
        string,
        AsymmetricGeometryFixtureJunction
    > = new Map(fixtureJunctions.map((junction) => [junction.id, junction]));
    const sections: readonly AsymmetricGeometryFixtureSection[] =
        definition.roads.map((road) =>
            buildFixtureSection(
                road,
                getFixtureRoadPath(road, worldRoadPoints),
                junctionsById,
            ),
        );

    return {
        id: definition.id,
        title: definition.title,
        origin: definition.origin,
        roadsideTreatment: definition.roadsideTreatment,
        sections,
        junctions: fixtureJunctions,
    };
}

function getFixtureRoadPath(
    road: FixtureRoadDefinition,
    roadPaths: ReadonlyMap<string, readonly RoadPoint[]>,
): readonly RoadPoint[] {
    const pathPoints: readonly RoadPoint[] | undefined = roadPaths.get(road.id);

    if (pathPoints === undefined) {
        throw new AsymmetricGeometryFixtureError(
            'missing-junction-road',
            `Road '${road.id}' has no generated path.`,
        );
    }

    return pathPoints;
}

function buildFixtureJunction(
    fixture: FixtureDefinition,
    junction: FixtureJunctionDefinition,
    worldRoadPoints: ReadonlyMap<string, readonly RoadPoint[]>,
): AsymmetricGeometryFixtureJunction {
    const center: RoadPoint = translatePoint(junction.center, fixture.origin);
    const incidentRoads: readonly IncidentRoad[] = junction.roadIds.map(
        (roadId) => {
            const road: FixtureRoadDefinition | undefined = fixture.roads.find(
                (candidate) => candidate.id === roadId,
            );
            const pathPoints: readonly RoadPoint[] | undefined =
                worldRoadPoints.get(roadId);

            if (road === undefined || pathPoints === undefined) {
                throw new AsymmetricGeometryFixtureError(
                    'missing-junction-road',
                    `Junction '${junction.id}' refers to missing road '${roadId}'.`,
                );
            }

            if (road.junctionId !== junction.id) {
                throw new AsymmetricGeometryFixtureError(
                    'missing-junction-road',
                    `Road '${roadId}' is not connected to junction '${junction.id}'.`,
                );
            }

            return createIncidentRoad(road, pathPoints);
        },
    );
    const geometry: MultiRoadJunction | null =
        createJunctionGeometryFromIncidentRoads(center, incidentRoads);

    if (geometry === null) {
        throw new AsymmetricGeometryFixtureError(
            'invalid-junction',
            `Junction '${junction.id}' has no valid production contour.`,
        );
    }

    return {
        id: junction.id,
        geometry,
        points: geometry.points,
        pathPoints: null,
        pathProfiles: null,
    };
}

function createIncidentRoad(
    road: FixtureRoadDefinition,
    segmentPathPoints: readonly RoadPoint[],
): IncidentRoad {
    if (road.junctionId === null || road.junctionEndpoint === null) {
        throw new AsymmetricGeometryFixtureError(
            'missing-junction-road',
            `Road '${road.id}' has no junction endpoint.`,
        );
    }

    const isStartingAtJunction: boolean = road.junctionEndpoint === 'start';
    const pathPoints: readonly RoadPoint[] = isStartingAtJunction
        ? segmentPathPoints
        : [...segmentPathPoints].reverse();
    const direction: RoadPoint = createUnitDirection(
        pathPoints[0],
        pathPoints[1],
    );
    const boundaryOffsets = getOrientedRoadBoundaryOffsets(
        road.profile,
        isStartingAtJunction,
    );

    return {
        segmentId: road.id,
        isCurve: pathPoints.length > 2,
        direction,
        length: calculateRoadPathLength(pathPoints),
        pathPoints,
        profile: road.profile,
        ...boundaryOffsets,
    };
}

function buildFixtureSection(
    road: FixtureRoadDefinition,
    referencePathPoints: readonly RoadPoint[],
    junctionsById: ReadonlyMap<string, AsymmetricGeometryFixtureJunction>,
): AsymmetricGeometryFixtureSection {
    const junction: AsymmetricGeometryFixtureJunction | undefined =
        road.junctionId === null
            ? undefined
            : junctionsById.get(road.junctionId);
    const trim: number = junction?.geometry.trimsBySegmentId.get(road.id) ?? 0;
    const pathPoints: readonly RoadPoint[] = trimFixtureRoadPath(
        road,
        referencePathPoints,
        trim,
    );
    const validation = validateProfileRoadStrip(pathPoints, road.profile);

    if (!validation.valid) {
        throw new AsymmetricGeometryFixtureError(
            'invalid-road-strip',
            `Road '${road.id}' has an invalid strip: ${validation.reason}.`,
        );
    }

    return {
        id: road.id,
        profile: road.profile,
        referencePathPoints,
        junctionId: road.junctionId,
        junctionEndpoint: road.junctionEndpoint,
        pathPoints,
        hasStartCap:
            road.junctionId === null || road.junctionEndpoint === 'end',
        hasEndCap:
            road.junctionId === null || road.junctionEndpoint === 'start',
    };
}

function trimFixtureRoadPath(
    road: FixtureRoadDefinition,
    pathPoints: readonly RoadPoint[],
    trim: number,
): readonly RoadPoint[] {
    if (road.junctionEndpoint === 'start') {
        return trimRoadPath(pathPoints, trim, 0);
    }

    if (road.junctionEndpoint === 'end') {
        return trimRoadPath(pathPoints, 0, trim);
    }

    return pathPoints;
}

function createStraightFixture(
    id: string,
    title: string,
    profile: RoadProfileDefinition,
    origin: RoadPoint,
    roadsideTreatment: RoadsideTreatment,
): FixtureDefinition {
    return {
        id,
        title,
        origin,
        roadsideTreatment,
        roads: [
            {
                id: `${id}-road`,
                profile,
                pathPoints: [
                    { x: -STRAIGHT_LENGTH / 2, z: 0 },
                    { x: STRAIGHT_LENGTH / 2, z: 0 },
                ],
                junctionId: null,
                junctionEndpoint: null,
            },
        ],
        junctions: [],
    };
}

function createCurvedFixture(
    id: string,
    title: string,
    profile: RoadProfileDefinition,
    origin: RoadPoint,
    roadsideTreatment: RoadsideTreatment,
): FixtureDefinition {
    const controlPoint: RoadPoint = { x: 0, z: CURVE_LATERAL_OFFSET };

    return {
        ...createStraightFixture(id, title, profile, origin, roadsideTreatment),
        roads: [
            {
                id: `${id}-road`,
                profile,
                pathPoints: createCurvedRoadPath([
                    { x: -STRAIGHT_LENGTH / 2, z: 0 },
                    controlPoint,
                    { x: STRAIGHT_LENGTH / 2, z: 0 },
                ]),
                junctionId: null,
                junctionEndpoint: null,
            },
        ],
    };
}

function createTJunctionFixture(): FixtureDefinition {
    const junctionId: string = 'asymmetric-t-junction';
    const center: RoadPoint = { x: 0, z: 0 };

    return {
        id: junctionId,
        title: 'Asymmetric T-junction',
        origin: { x: -19, z: -16 },
        roadsideTreatment: 'sidewalk',
        roads: [
            createOutwardRoad(
                't-west',
                'asymmetric-1-forward-2-backward',
                center,
                Math.PI,
                JUNCTION_ARM_LENGTH,
                junctionId,
                'end',
            ),
            createOutwardRoad(
                't-east',
                'asymmetric-2-forward-1-backward',
                center,
                0,
                JUNCTION_ARM_LENGTH,
                junctionId,
                'start',
                0.5,
            ),
            createOutwardRoad(
                't-north',
                'asymmetric-2-forward-3-backward',
                center,
                Math.PI / 2,
                JUNCTION_ARM_LENGTH,
                junctionId,
                'start',
                -0.3,
            ),
        ],
        junctions: [
            {
                id: junctionId,
                center,
                roadIds: ['t-west', 't-east', 't-north'],
            },
        ],
    };
}

function createMixedIntersectionFixture(): FixtureDefinition {
    return createFourWayFixture({
        id: 'mixed-four-way',
        title: 'Mixed-profile four-way',
        origin: { x: 0, z: -16 },
        treatment: 'curb',
        angles: [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2],
        profiles: [
            'asymmetric-1-forward-2-backward',
            'asymmetric-2-forward-3-backward',
            'four-lane',
            'one-way-two-lane',
        ],
    });
}

function createAngledIntersectionFixture(): FixtureDefinition {
    return createFourWayFixture({
        id: 'angled-four-way',
        title: 'Rotated and angled approaches',
        origin: { x: 20, z: -16 },
        treatment: 'sidewalk',
        angles: [
            (17 * Math.PI) / 180,
            (111 * Math.PI) / 180,
            (197 * Math.PI) / 180,
            (289 * Math.PI) / 180,
        ],
        profiles: [
            'asymmetric-2-forward-1-backward',
            'asymmetric-3-forward-2-backward',
            'asymmetric-2-forward-3-backward',
            'asymmetric-1-forward-2-backward',
        ],
    });
}

interface FourWayFixtureOptions {
    readonly id: string;
    readonly title: string;
    readonly origin: RoadPoint;
    readonly treatment: RoadsideTreatment;
    readonly angles: readonly number[];
    readonly profiles: readonly RoadProfileDefinition[];
}

function createFourWayFixture(
    options: FourWayFixtureOptions,
): FixtureDefinition {
    const junctionId: string = options.id;
    const center: RoadPoint = { x: 0, z: 0 };
    const roads: readonly FixtureRoadDefinition[] = options.angles.map(
        (angle, index) =>
            createOutwardRoad(
                `${junctionId}-arm-${index + 1}`,
                options.profiles[index],
                center,
                angle,
                JUNCTION_ARM_LENGTH,
                junctionId,
                index % 2 === 0 ? 'start' : 'end',
                index === 1 ? 0.35 : 0,
            ),
    );

    return {
        id: options.id,
        title: options.title,
        origin: options.origin,
        roadsideTreatment: options.treatment,
        roads,
        junctions: [
            {
                id: junctionId,
                center,
                roadIds: roads.map((road) => road.id),
            },
        ],
    };
}

function createOutwardRoad(
    id: string,
    profile: RoadProfileDefinition,
    center: RoadPoint,
    angle: number,
    length: number,
    junctionId: string,
    junctionEndpoint: FixtureJunctionEndpoint,
    curveOffset: number = 0,
): FixtureRoadDefinition {
    const direction: RoadPoint = { x: Math.cos(angle), z: Math.sin(angle) };
    const endpoint: RoadPoint = {
        x: center.x + direction.x * length,
        z: center.z + direction.z * length,
    };
    const outwardPath: readonly RoadPoint[] =
        curveOffset === 0
            ? [center, endpoint]
            : createCurvedRoadPath([
                  center,
                  {
                      x:
                          center.x +
                          direction.x * (length / 2) -
                          direction.z * curveOffset,
                      z:
                          center.z +
                          direction.z * (length / 2) +
                          direction.x * curveOffset,
                  },
                  endpoint,
              ]);
    const pathPoints: readonly RoadPoint[] =
        junctionEndpoint === 'start' ? outwardPath : [...outwardPath].reverse();

    return {
        id,
        profile,
        pathPoints,
        junctionId,
        junctionEndpoint,
    };
}

function translatePath(
    pathPoints: readonly RoadPoint[],
    offset: RoadPoint,
): readonly RoadPoint[] {
    return pathPoints.map((point) => translatePoint(point, offset));
}

function translatePoint(point: RoadPoint, offset: RoadPoint): RoadPoint {
    return { x: point.x + offset.x, z: point.z + offset.z };
}

function createUnitDirection(from: RoadPoint, to: RoadPoint): RoadPoint {
    const length: number = Math.hypot(to.x - from.x, to.z - from.z);

    return { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
}
