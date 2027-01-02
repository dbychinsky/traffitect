import type { Polygon } from 'polygon-clipping';
import {
    getRoadProfileDescriptor,
    isHighwayProfile,
    type RoadPoint,
} from '#/roads/model';
import {
    isRoadEndAtJoin,
    trimRoadPath,
    type RoadPavementJunction,
    type RoadPavementLayout,
    type RoadPavementSection,
} from '#/roads/roadGeometry';
import { calculatePolygonSignedArea } from '#/roads/roadGeometryPrimitives';
import { createConvexHull } from '#/roads/roadJunctionGeometry';
import {
    calculateDistance,
    calculateRoadPathLength,
    getPointAtPathDistance,
} from '#/roads/roadNetworkPrimitives';
import { distanceToSegment } from '#/roads/roadPavement';
import {
    getRoadSidewalkType,
    getSharedSidewalkType,
    RESIDENTIAL_SIDEWALK_OFFSET,
    ROADSIDE_WIDTHS,
    SIDEWALK_WIDTH,
    type SidewalkType,
} from '#/roads/sidewalkTypes';
import {
    getJoinEdgeOffsets,
    getProfileEdgeOffsets,
    type RoadEdgeOffsets,
} from '#/roads/widening/roadTransition';
import {
    createClosedRing,
    createRoadPavementRing,
    createSectionEndCapPolygons,
    RESIDENTIAL_CORNER_RADIUS,
} from '#/scene/roads/roadsidePolygons';

/** Makes an area wider than the band that it selects. */
const AREA_MARGIN: number = 0.05;
/** Lets neighbouring areas of one sidewalk type overlap. */
const AREA_OVERLAP: number = 0.01;
/** Largest distance between two road parts that touch. */
const CONTACT_TOLERANCE: number = 0.01;
/** Length from the mouth of a road to the corners of its junction. */
const APPROACH_LENGTH: number = 1;
/** Length in which a sidewalk moves away from the asphalt. */
const SHIFT_LENGTH: number = 3;
const SHIFT_STEPS: number = 20;

/** Describes where an urban sidewalk becomes a residential one. */
export interface SidewalkShift {
    /** All land between the asphalt and the far edge of the sidewalk. */
    readonly area: Polygon;
    readonly sidewalk: Polygon;
}

/** Describes the land of residential sidewalks. */
export interface ResidentialRegions {
    /** Land with the complete cross section of a residential street. */
    readonly complete: readonly Polygon[];
    /** All land beside residential streets, including the shifts. */
    readonly land: readonly Polygon[];
    readonly shifts: readonly SidewalkShift[];
}

/** Describes the land beside a junction between two neighbouring roads. */
interface JunctionCorner {
    /** Edge of the asphalt from one road to the next one. */
    readonly contour: readonly RoadPoint[];
    readonly isBetweenHighways: boolean;
    /** Returns the land up to a distance from the asphalt. */
    readonly createArea: (width: number) => Polygon;
    readonly type: SidewalkType;
}

interface RoadEnd {
    readonly point: RoadPoint;
    readonly section: RoadPavementSection;
}

type Side = -1 | 1;

/**
 * Returns the land beside roads without a sidewalk, up to a distance from the
 * asphalt.
 */
export function createBareAreas(
    layout: RoadPavementLayout,
    bandWidth: number,
): readonly Polygon[] {
    const width: number = bandWidth + AREA_MARGIN;
    const isBare = (section: RoadPavementSection): boolean =>
        getRoadSidewalkType(section) === 'none';
    if (!layout.sections.some(isBare)) return [];
    const ends: readonly RoadEnd[] = getRoadEnds(layout);

    return [
        ...layout.sections
            .filter(isBare)
            .flatMap((section) => [
                createStrip(
                    section.pathPoints,
                    getProfileEdgeOffsets(section.pathPoints, section.profile),
                    width,
                ),
                ...createSectionEndCapPolygons(section, width),
            ]),
        ...layout.junctions.flatMap((junction) =>
            getJoinSidewalkType(junction, ends) === 'none'
                ? createJoinAreas(junction, width)
                : [],
        ),
        ...createHighwayJunctionSides(layout, width),
        ...layout.junctions.flatMap((junction) =>
            createJunctionCorners(junction, ends)
                .filter(
                    ({ isBetweenHighways, type }) =>
                        type === 'none' && !isBetweenHighways,
                )
                .map(({ createArea }) => createArea(width)),
        ),
    ];
}

/**
 * Returns the land where roads without a sidewalk enter a junction. A detached
 * sidewalk ends before it and does not turn the corner.
 */
export function createBareApproaches(
    layout: RoadPavementLayout,
    bandWidth: number,
): readonly Polygon[] {
    const width: number = bandWidth + AREA_MARGIN;
    const isAtJunction = (point: RoadPoint): boolean =>
        layout.junctions.some(
            ({ pathPoints, points }) =>
                pathPoints === null &&
                distanceToRing(point, points) < CONTACT_TOLERANCE,
        );

    return layout.sections
        .filter((section) => getRoadSidewalkType(section) === 'none')
        .flatMap(({ pathPoints, profile }) => {
            const startLength: number = isAtJunction(pathPoints[0])
                ? APPROACH_LENGTH
                : 0;
            const endLength: number = isAtJunction(pathPoints.at(-1)!)
                ? APPROACH_LENGTH
                : 0;
            if (startLength + endLength === 0) return [];
            const path = extendPath(pathPoints, startLength, endLength);

            return [
                createStrip(path, getProfileEdgeOffsets(path, profile), width),
            ];
        });
}

/** Returns the land of residential sidewalks, or null without such a road. */
export function createResidentialRegions(
    layout: RoadPavementLayout,
): ResidentialRegions | null {
    const sections: readonly RoadPavementSection[] = layout.sections.filter(
        (section) => getRoadSidewalkType(section) === 'residential',
    );
    if (sections.length === 0) return null;

    const width: number = ROADSIDE_WIDTHS.residential + AREA_MARGIN;
    // A rounded corner is farther from the asphalt than the straight sidewalk.
    const completeWidth: number =
        ROADSIDE_WIDTHS.residential + 2 * RESIDENTIAL_CORNER_RADIUS;
    const ends: readonly RoadEnd[] = getRoadEnds(layout);
    const cornersByJunction: ReadonlyMap<
        RoadPavementJunction,
        readonly JunctionCorner[]
    > = new Map(
        layout.junctions.map((junction) => [
            junction,
            createJunctionCorners(junction, ends),
        ]),
    );
    const createSharedAreas = (areaWidth: number): Polygon[] => [
        ...sections.flatMap((section) =>
            createSectionEndCapPolygons(section, areaWidth),
        ),
        ...layout.junctions.flatMap((junction) =>
            getJoinSidewalkType(junction, ends) === 'residential'
                ? createJoinAreas(junction, areaWidth, AREA_OVERLAP)
                : [],
        ),
        ...[...cornersByJunction.values()].flatMap((corners) =>
            corners
                .filter(({ type }) => type === 'residential')
                .map(({ createArea }) => createArea(areaWidth)),
        ),
    ];
    const complete: Polygon[] = createSharedAreas(completeWidth);
    const land: Polygon[] = createSharedAreas(width);
    const shifts: SidewalkShift[] = [];

    for (const section of sections) {
        for (const side of [-1, 1] as const) {
            const neighbours = (['start', 'end'] as const).map((endpoint) =>
                getNeighbourType(
                    section,
                    endpoint,
                    side,
                    layout,
                    ends,
                    cornersByJunction,
                ),
            );
            const length: number = calculateRoadPathLength(section.pathPoints);
            // A short road between two urban sidewalks keeps one as well,
            // instead of leaving the asphalt and returning at once.
            if (
                neighbours.every((type) => type === 'urban') &&
                length < 2 * SHIFT_LENGTH
            ) {
                continue;
            }
            const shiftLength: number = Math.min(
                SHIFT_LENGTH,
                length / neighbours.filter((type) => type === 'urban').length,
            );
            const overlaps: readonly number[] = neighbours.map((type) =>
                type === 'residential' ? AREA_OVERLAP : 0,
            );
            const [startShift, endShift] = neighbours.map((type) =>
                type === 'urban' ? shiftLength : 0,
            );

            land.push(
                createSideStrip(
                    extendPath(section.pathPoints, overlaps[0], overlaps[1]),
                    section,
                    side,
                    width,
                ),
            );
            if (length - startShift - endShift > CONTACT_TOLERANCE) {
                complete.push(
                    createSideStrip(
                        extendPath(
                            trimRoadPath(
                                section.pathPoints,
                                startShift,
                                endShift,
                            ),
                            overlaps[0],
                            overlaps[1],
                        ),
                        section,
                        side,
                        completeWidth,
                    ),
                );
            }
            if (startShift > 0) {
                shifts.push(
                    createShift(section.pathPoints, section, side, startShift),
                );
            }
            if (endShift > 0) {
                // The reversed path has the same side on the other hand.
                shifts.push(
                    createShift(
                        [...section.pathPoints].reverse(),
                        section,
                        side,
                        endShift,
                        true,
                    ),
                );
            }
        }
    }

    // Every side of a short road can stay urban, which leaves no land.
    return land.length === 0 ? null : { complete, land, shifts };
}

/** Returns what a residential sidewalk meets at one end of its road. */
function getNeighbourType(
    section: RoadPavementSection,
    endpoint: 'end' | 'start',
    side: Side,
    layout: RoadPavementLayout,
    ends: readonly RoadEnd[],
    cornersByJunction: ReadonlyMap<
        RoadPavementJunction,
        readonly JunctionCorner[]
    >,
): SidewalkType {
    const path: readonly RoadPoint[] = section.pathPoints;
    const point: RoadPoint = endpoint === 'start' ? path[0] : path.at(-1)!;

    for (const junction of layout.junctions) {
        if (junction.pathPoints !== null) {
            if (isRoadEndAtJoin(junction.pathPoints, point)) {
                return getJoinSidewalkType(junction, ends) ?? 'residential';
            }
            continue;
        }
        if (distanceToRing(point, junction.points) >= CONTACT_TOLERANCE) {
            continue;
        }

        const edge: RoadPoint = getEdgePoint(section, endpoint, side);
        const nearest = (cornersByJunction.get(junction) ?? [])
            .map(({ contour, type }) => ({
                distance: Math.min(
                    calculateDistance(contour[0], edge),
                    calculateDistance(contour.at(-1)!, edge),
                ),
                type,
            }))
            .sort((first, second) => first.distance - second.distance)[0];

        // Without separate corners, the junction keeps an urban sidewalk.
        return nearest?.type ?? 'urban';
    }

    const touching: readonly SidewalkType[] = ends
        .filter(
            (end) =>
                end.section !== section &&
                calculateDistance(end.point, point) < CONTACT_TOLERANCE,
        )
        .map((end) => getRoadSidewalkType(end.section));

    return touching.length === 0
        ? 'residential'
        : getSharedSidewalkType(touching);
}

function getRoadEnds({ sections }: RoadPavementLayout): readonly RoadEnd[] {
    return sections.flatMap((section) =>
        [section.pathPoints[0], section.pathPoints.at(-1)!].map((point) => ({
            point,
            section,
        })),
    );
}

/** Returns the sidewalk of a join, or null for a junction of several roads. */
function getJoinSidewalkType(
    { pathPoints }: RoadPavementJunction,
    ends: readonly RoadEnd[],
): SidewalkType | null {
    if (pathPoints === null) return null;
    const joined: readonly RoadEnd[] = ends.filter(({ point }) =>
        isRoadEndAtJoin(pathPoints, point),
    );

    return joined.length === 0
        ? null
        : getSharedSidewalkType(
              joined.map(({ section }) => getRoadSidewalkType(section)),
          );
}

function createJoinAreas(
    { pathPoints, pathProfiles, transition }: RoadPavementJunction,
    width: number,
    overlap: number = 0,
): readonly Polygon[] {
    if (pathPoints === null || pathProfiles === null) return [];

    return [
        createStrip(
            extendPath(pathPoints, overlap, overlap),
            getJoinEdgeOffsets(pathPoints, pathProfiles, transition),
            width,
        ),
    ];
}

/** Returns both sides of a road up to a distance from the asphalt. */
function createStrip(
    path: readonly RoadPoint[],
    { left, right }: RoadEdgeOffsets,
    width: number,
): Polygon {
    return [
        createRoadPavementRing(path, {
            left: left.map((offset) => offset - width),
            right: right.map((offset) => offset + width),
        }),
    ];
}

/** Returns one side of a road from its middle to a distance from the asphalt. */
function createSideStrip(
    path: readonly RoadPoint[],
    section: RoadPavementSection,
    side: Side,
    width: number,
): Polygon {
    return createSideRing(path, section, side, null, () => width);
}

/**
 * Returns the land between two distances from the asphalt. Without the near
 * one, the land starts in the middle of the road.
 */
function createSideRing(
    path: readonly RoadPoint[],
    { profile }: RoadPavementSection,
    side: Side,
    getNear: ((index: number) => number) | null,
    getFar: (index: number) => number,
): Polygon {
    const { leftBoundaryOffset, rightBoundaryOffset } =
        getRoadProfileDescriptor(profile);
    const edge: number = side < 0 ? leftBoundaryOffset : rightBoundaryOffset;
    const middle: number = (leftBoundaryOffset + rightBoundaryOffset) / 2;
    const near: readonly number[] = path.map((_, index) =>
        getNear === null ? middle : edge + side * getNear(index),
    );
    const far: readonly number[] = path.map(
        (_, index) => edge + side * getFar(index),
    );

    return [
        createRoadPavementRing(
            path,
            side < 0 ? { left: far, right: near } : { left: near, right: far },
        ),
    ];
}

/**
 * Moves the sidewalk away from the asphalt along the first part of a path.
 *
 * It leaves the urban sidewalk and reaches the residential one in the direction
 * of the road, so the walk has no kink.
 */
function createShift(
    path: readonly RoadPoint[],
    section: RoadPavementSection,
    side: Side,
    length: number,
    isReversed: boolean = false,
): SidewalkShift {
    const complete: readonly RoadPoint[] = extendPath(
        path,
        AREA_OVERLAP,
        AREA_OVERLAP,
    );
    const distances: readonly number[] = [
        0,
        ...Array.from(
            { length: SHIFT_STEPS + 1 },
            (_, index) => AREA_OVERLAP + (index / SHIFT_STEPS) * length,
        ),
        length + 2 * AREA_OVERLAP,
    ];
    const offsets: readonly number[] = distances.map((distance) => {
        const progress: number = Math.min(
            1,
            Math.max(0, (distance - AREA_OVERLAP) / length),
        );

        return (
            RESIDENTIAL_SIDEWALK_OFFSET *
            progress *
            progress *
            (3 - 2 * progress)
        );
    });
    const order = <T>(items: readonly T[]): readonly T[] =>
        isReversed ? [...items].reverse() : items;
    const points: readonly RoadPoint[] = order(
        distances.map((distance) => getPointAtPathDistance(complete, distance)),
    );
    const near: readonly number[] = order(offsets);
    const getFar = (index: number): number => near[index] + SIDEWALK_WIDTH;

    return {
        area: createSideRing(points, section, side, null, getFar),
        sidewalk: createSideRing(
            points,
            section,
            side,
            (index) => near[index],
            getFar,
        ),
    };
}

/** Returns where the edge of the asphalt ends on one side of a road. */
function getEdgePoint(
    section: RoadPavementSection,
    endpoint: 'end' | 'start',
    side: Side,
): RoadPoint {
    const { leftBoundaryOffset, rightBoundaryOffset } =
        getRoadProfileDescriptor(section.profile);
    const offset: number = side < 0 ? leftBoundaryOffset : rightBoundaryOffset;
    const path: readonly RoadPoint[] = section.pathPoints;
    const [start, end] =
        endpoint === 'start'
            ? [path[0], path[1]]
            : [path.at(-2)!, path.at(-1)!];
    const point: RoadPoint = endpoint === 'start' ? start : end;
    const direction: RoadPoint = getDirection(start, end);

    return {
        x: point.x - direction.z * offset,
        z: point.z + direction.x * offset,
    };
}

/** Moves both ends of a path outward. */
function extendPath(
    path: readonly RoadPoint[],
    startLength: number,
    endLength: number,
): readonly RoadPoint[] {
    const move = (
        from: RoadPoint,
        point: RoadPoint,
        length: number,
    ): RoadPoint => {
        const { x, z } = getDirection(from, point);

        return { x: point.x + x * length, z: point.z + z * length };
    };

    return path.map((point, index) => {
        if (index === 0) return move(path[1], point, startLength);

        return index === path.length - 1
            ? move(path[index - 1], point, endLength)
            : point;
    });
}

/**
 * Divides the edge of a junction at the mouths of its roads.
 *
 * Returns no corners when the mouths of a dense junction overlap. Such a
 * junction has one corner that surrounds it if all its roads are the same.
 */
function createJunctionCorners(
    { pathPoints, points }: RoadPavementJunction,
    ends: readonly RoadEnd[],
): readonly JunctionCorner[] {
    if (pathPoints !== null || points.length < 3) return [];
    const roads = ends
        .map(({ point, section }) => ({
            edge: findEdge(point, points),
            section,
        }))
        .filter(({ edge }) => edge !== null)
        .map(({ edge, section }) => ({ edge: edge!, section }))
        .sort((first, second) => first.edge - second.edge);
    const exteriorSide: Side = calculatePolygonSignedArea(points) >= 0 ? -1 : 1;
    const edges: ReadonlySet<number> = new Set(roads.map(({ edge }) => edge));
    if (roads.length === 0 || edges.size !== roads.length) {
        const types: ReadonlySet<SidewalkType> = new Set(
            roads.map(({ section }) => getRoadSidewalkType(section)),
        );
        const contour: readonly RoadPoint[] = [...points, points[0]];

        return types.size === 1
            ? [
                  createCorner(
                      contour,
                      [
                          { x: 0, z: 0 },
                          { x: 0, z: 0 },
                      ],
                      roads.map(({ section }) => section),
                      exteriorSide,
                  ),
              ]
            : [];
    }

    const at = (index: number): RoadPoint => points[index % points.length];

    return roads.map(({ edge, section }, index) => {
        const next = roads[(index + 1) % roads.length];
        const last: number =
            next.edge > edge ? next.edge : next.edge + points.length;

        return createCorner(
            Array.from({ length: last - edge }, (_, step) =>
                at(edge + 1 + step),
            ),
            [
                getDirection(at(edge), at(edge + 1)),
                getDirection(at(last + 1), at(last)),
            ],
            [section, next.section],
            exteriorSide,
        );
    });
}

function createCorner(
    contour: readonly RoadPoint[],
    endDirections: readonly [RoadPoint, RoadPoint],
    sections: readonly RoadPavementSection[],
    exteriorSide: Side,
): JunctionCorner {
    const createArea = (width: number): Polygon => {
        const shift = (point: RoadPoint, { x, z }: RoadPoint): RoadPoint => ({
            x: point.x + x * width,
            z: point.z + z * width,
        });
        const outer: readonly RoadPoint[] = contour
            .slice(1)
            .flatMap((point, index) => {
                const { x, z } = getDirection(contour[index], point);
                const normal: RoadPoint = {
                    x: -z * exteriorSide,
                    z: x * exteriorSide,
                };

                return [shift(contour[index], normal), shift(point, normal)];
            });

        return [
            createClosedRing(
                createConvexHull([
                    ...contour,
                    ...outer,
                    shift(contour[0], endDirections[0]),
                    shift(contour.at(-1)!, endDirections[1]),
                ]),
            ),
        ];
    };

    return {
        contour,
        createArea,
        isBetweenHighways: sections.every(({ profile }) =>
            isHighwayProfile(profile),
        ),
        type: getSharedSidewalkType(sections.map(getRoadSidewalkType)),
    };
}

/** Finds the edge of a junction that is the mouth of a road. */
function findEdge(point: RoadPoint, ring: readonly RoadPoint[]): number | null {
    let nearest: number | null = null;
    let nearestDistance: number = CONTACT_TOLERANCE;
    ring.forEach((start, index) => {
        const distance: number = distanceToSegment(
            point,
            start,
            ring[(index + 1) % ring.length],
        );
        if (distance < nearestDistance) {
            nearest = index;
            nearestDistance = distance;
        }
    });

    return nearest;
}

function getDirection(start: RoadPoint, end: RoadPoint): RoadPoint {
    const length: number = calculateDistance(start, end);

    return length === 0
        ? { x: 0, z: 0 }
        : { x: (end.x - start.x) / length, z: (end.z - start.z) / length };
}

/**
 * Covers the band beside a junction where a highway continues straight and no
 * road joins, such as the far side of a T-junction.
 */
function createHighwayJunctionSides(
    { junctions, sections }: RoadPavementLayout,
    width: number,
): readonly Polygon[] {
    const { rightBoundaryOffset } = getRoadProfileDescriptor('highway');
    const ends: readonly RoadPoint[] = sections.flatMap(
        ({ pathPoints, profile }) =>
            isHighwayProfile(profile)
                ? [pathPoints[0], pathPoints[pathPoints.length - 1]]
                : [],
    );

    return junctions.flatMap(({ pathPoints, points }) => {
        if (pathPoints !== null) return [];

        const junctionEnds: readonly RoadPoint[] = ends.filter(
            (end) => distanceToRing(end, points) < CONTACT_TOLERANCE,
        );

        return junctionEnds.flatMap((start, index) =>
            junctionEnds.slice(index + 1).flatMap((end) => {
                const length: number = calculateDistance(start, end);
                if (length < CONTACT_TOLERANCE) return [];

                const normal: RoadPoint = {
                    x: -(end.z - start.z) / length,
                    z: (end.x - start.x) / length,
                };
                const offsets: readonly number[] = points.map(
                    ({ x, z }) =>
                        (x - start.x) * normal.x + (z - start.z) * normal.z,
                );

                return [-1, 1].flatMap((side): Polygon[] => {
                    const extent: number = Math.max(
                        ...offsets.map((offset) => offset * side),
                    );
                    if (extent > rightBoundaryOffset + CONTACT_TOLERANCE) {
                        return [];
                    }
                    const shift = (point: RoadPoint, offset: number) => ({
                        x: point.x + normal.x * offset * side,
                        z: point.z + normal.z * offset * side,
                    });
                    const outer: number = rightBoundaryOffset + width;

                    return [
                        [
                            createClosedRing([
                                start,
                                end,
                                shift(end, outer),
                                shift(start, outer),
                            ]),
                        ],
                    ];
                });
            }),
        );
    });
}

function distanceToRing(point: RoadPoint, ring: readonly RoadPoint[]): number {
    return Math.min(
        ...ring.map((start, index) =>
            distanceToSegment(point, start, ring[(index + 1) % ring.length]),
        ),
    );
}
