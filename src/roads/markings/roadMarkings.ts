import {
    calculatePathOffsetPoint,
    calculateRoadPathLength,
    type RoadJunctionPolygon,
    type RoadRenderLayout,
    type RoadRenderSection,
} from '../roadGeometry';
import {
    getRoadWidth,
    isOneWayRoadProfile,
    isWideRoadProfile,
    type RoadPoint,
    type RoadProfile,
} from '../model';
import {
    DEFAULT_ROAD_MARKING_STANDARD,
    ROAD_MARKING_STANDARDS,
    type RoadMarkingStandard,
    type RoadMarkingStandardId,
} from './roadMarkingStandards';

/** Defines the inset for ordinary junction-facing section markings in scene metres. */
export const ROAD_MARKING_JUNCTION_INSET: number = 0.18;

/** Describes the semantic source geometry that owns a road marking. */
export type RoadMarkingParent =
    | { readonly type: 'section'; readonly id: string }
    | { readonly type: 'junction'; readonly id: string };

/** Identifies the painted primitive represented by a road marking. */
export type RoadMarkingKind =
    'solid-line' | 'dashed-line' | 'double-solid-line' | 'directional-arrow';

/** Identifies the traffic meaning of a road marking independently of its style. */
export type RoadMarkingRole =
    | 'lane-divider'
    | 'opposing-direction-divider'
    | 'profile-transition'
    | 'road-edge'
    | 'directional-guidance';

/** Identifies a standard road-marking paint colour. */
export type RoadMarkingColor = 'white' | 'yellow';

/** Selects the road-marking standard used by the domain generator. */
export interface BuildRoadMarkingsOptions {
    readonly standardId?: RoadMarkingStandardId;
}

/** Describes the usable distance range of one sampled painted path. */
export interface RoadMarkingPath {
    readonly endDistance: number;
    readonly points: readonly RoadPoint[];
    readonly startDistance: number;
}

/** Describes one painted interval in a dashed road marking path. */
export interface RoadMarkingDashRange {
    readonly endDistance: number;
    readonly startDistance: number;
}

/** Describes one solid painted line. */
export interface SolidRoadLineMarking {
    readonly color: RoadMarkingColor;
    readonly id: string;
    readonly kind: 'solid-line';
    readonly parent: RoadMarkingParent;
    readonly path: RoadMarkingPath;
    readonly role: RoadMarkingRole;
    readonly width: number;
}

/** Describes one distance-based dashed painted line. */
export interface DashedRoadLineMarking {
    readonly color: RoadMarkingColor;
    readonly dashLength: number;
    readonly gapLength: number;
    readonly id: string;
    readonly kind: 'dashed-line';
    readonly parent: RoadMarkingParent;
    readonly path: RoadMarkingPath;
    readonly role: RoadMarkingRole;
    readonly width: number;
}

/** Describes an opposing-direction divider formed by two parallel solid lines. */
export interface DoubleSolidRoadLineMarking {
    readonly color: RoadMarkingColor;
    readonly id: string;
    readonly kind: 'double-solid-line';
    readonly lineGap: number;
    readonly parent: RoadMarkingParent;
    readonly paths: readonly [RoadMarkingPath, RoadMarkingPath];
    readonly role: RoadMarkingRole;
    readonly width: number;
}

/** Describes the local pose and dimensions of one one-way directional arrow. */
export interface DirectionalArrowRoadMarking {
    readonly color: 'white';
    readonly direction: RoadPoint;
    readonly headLength: number;
    readonly id: string;
    readonly kind: 'directional-arrow';
    readonly length: number;
    readonly parent: RoadMarkingParent;
    readonly position: RoadPoint;
    readonly role: 'directional-guidance';
    readonly shaftWidth: number;
    readonly width: number;
}

/** Contains one immutable geometric road-marking description. */
export type RoadMarking =
    | DashedRoadLineMarking
    | DirectionalArrowRoadMarking
    | DoubleSolidRoadLineMarking
    | SolidRoadLineMarking;

/** Contains the stable ordered road markings derived from a road render layout. */
export interface RoadMarkingLayout {
    readonly markings: readonly RoadMarking[];
    readonly standard: RoadMarkingStandard;
}

interface ProfileMarkingSpecification {
    readonly dashedDividers: readonly RoadDividerSpecification[];
    readonly doubleSolidOffsets: readonly [number, number] | null;
}

interface RoadDividerSpecification {
    readonly offset: number;
    readonly role: 'lane-divider' | 'opposing-direction-divider';
}

const DIRECTION_ARROW_HEAD_LENGTH: number = 0.28;
const DIRECTION_ARROW_LENGTH: number = 0.72;
const DIRECTION_ARROW_MINIMUM_PATH_LENGTH: number = 1.2;
const DIRECTION_ARROW_PROGRESS: number = 0.5;
const DIRECTION_ARROW_SHAFT_WIDTH: number = 0.055;
const DIRECTION_ARROW_WIDTH: number = 0.18;
const MINIMUM_PATH_LENGTH: number = 0.000001;
const ROAD_EDGE_SIDES: readonly [-1, 1] = [-1, 1];

/**
 * Builds immutable road-marking descriptions from rendered road geometry.
 *
 * The builder does not create rendering resources or modify the supplied layout.
 */
export function buildRoadMarkings(
    layout: RoadRenderLayout,
    options: BuildRoadMarkingsOptions = {},
): RoadMarkingLayout {
    const standard: RoadMarkingStandard = resolveRoadMarkingStandard(options);
    const markings: RoadMarking[] = [];
    const sections: readonly RoadRenderSection[] = [...layout.sections].sort(
        compareSections,
    );
    const junctions: readonly RoadJunctionPolygon[] = [
        ...layout.junctions,
    ].sort(compareJunctions);

    for (const section of sections) {
        markings.push(...buildSectionMarkings(section, standard));
    }

    for (const junction of junctions) {
        markings.push(...buildJunctionMarkings(junction, standard));
    }

    return Object.freeze({ markings: Object.freeze(markings), standard });
}

/**
 * Calculates full-length dash intervals for a painted path.
 *
 * A short path receives one bounded dash, while longer paths omit a terminal
 * fragment instead of rendering a visually noisy leftover dash.
 */
export function getRoadMarkingDashRanges(
    path: RoadMarkingPath,
    dashLength: number,
    gapLength: number,
): readonly RoadMarkingDashRange[] {
    const pathLength: number = path.endDistance - path.startDistance;

    if (
        pathLength <= MINIMUM_PATH_LENGTH ||
        dashLength <= MINIMUM_PATH_LENGTH ||
        gapLength < 0
    ) {
        return Object.freeze([]);
    }

    if (pathLength <= dashLength) {
        return Object.freeze([
            Object.freeze({
                endDistance: path.endDistance,
                startDistance: path.startDistance,
            }),
        ]);
    }

    const dashRanges: RoadMarkingDashRange[] = [];
    const lastDashStart: number = path.endDistance - dashLength;

    for (
        let startDistance: number = path.startDistance;
        startDistance <= lastDashStart + MINIMUM_PATH_LENGTH;
        startDistance += dashLength + gapLength
    ) {
        dashRanges.push(
            Object.freeze({
                endDistance: startDistance + dashLength,
                startDistance,
            }),
        );
    }

    return Object.freeze(dashRanges);
}

function resolveRoadMarkingStandard(
    options: BuildRoadMarkingsOptions,
): RoadMarkingStandard {
    const standardId: RoadMarkingStandardId =
        options.standardId ?? DEFAULT_ROAD_MARKING_STANDARD.id;

    return ROAD_MARKING_STANDARDS[standardId];
}

function buildSectionMarkings(
    section: RoadRenderSection,
    standard: RoadMarkingStandard,
): readonly RoadMarking[] {
    const parent: RoadMarkingParent = Object.freeze({
        type: 'section',
        id: section.id,
    });
    const startInset: number = getSectionStartInset(section);
    const endInset: number = getSectionEndInset(section);
    const lines: readonly RoadMarking[] = buildProfileLineMarkings(
        parent,
        section.id,
        section.pathPoints,
        section.profile,
        startInset,
        endInset,
        'section',
        standard,
    );
    const arrows: readonly RoadMarking[] = buildDirectionalArrowMarkings(
        parent,
        section.id,
        section.pathPoints,
        section.profile,
    );

    return [...lines, ...arrows];
}

function buildJunctionMarkings(
    junction: RoadJunctionPolygon,
    standard: RoadMarkingStandard,
): readonly RoadMarking[] {
    if (junction.pathPoints === null || junction.pathProfiles === null) {
        return [];
    }

    const parent: RoadMarkingParent = Object.freeze({
        type: 'junction',
        id: junction.nodeId,
    });
    const [startProfile, endProfile] = junction.pathProfiles;

    return startProfile === endProfile
        ? buildProfileLineMarkings(
              parent,
              junction.nodeId,
              junction.pathPoints,
              startProfile,
              0,
              0,
              'junction',
              standard,
          )
        : buildProfileTransitionMarkings(
              parent,
              junction.nodeId,
              junction.pathPoints,
              startProfile,
              endProfile,
              standard,
          );
}

function buildProfileLineMarkings(
    parent: RoadMarkingParent,
    parentId: string,
    points: readonly RoadPoint[],
    profile: RoadProfile,
    startInset: number,
    endInset: number,
    idPrefix: 'junction' | 'section',
    standard: RoadMarkingStandard,
): readonly RoadMarking[] {
    const path: readonly RoadPoint[] | null = normalizeRoadPath(points);

    if (path === null) {
        return [];
    }

    const markingPath: RoadMarkingPath | null = createMarkingPath(
        path,
        startInset,
        calculateRoadPathLength(path) - endInset,
    );

    if (markingPath === null) {
        return [];
    }

    const specification: ProfileMarkingSpecification =
        getProfileMarkingSpecification(profile, standard);
    const markings: RoadMarking[] = [
        ...buildRoadEdgeMarkings(
            parent,
            parentId,
            path,
            profile,
            markingPath.startDistance,
            markingPath.endDistance,
            idPrefix,
            standard,
        ),
    ];

    for (const [index, divider] of specification.dashedDividers.entries()) {
        const marking: DashedRoadLineMarking | null = createDashedLineMarking(
            `${idPrefix}:${parentId}:lane-divider:${index}`,
            parent,
            offsetRoadPath(path, divider.offset),
            markingPath.startDistance,
            markingPath.endDistance,
            divider.role,
            getDividerColor(divider.role),
            standard,
        );

        if (marking !== null) {
            markings.push(marking);
        }
    }

    const doubleSolid: DoubleSolidRoadLineMarking | null =
        specification.doubleSolidOffsets === null
            ? null
            : createDoubleSolidLineMarking(
                  `${idPrefix}:${parentId}:opposing-divider`,
                  parent,
                  path,
                  specification.doubleSolidOffsets,
                  markingPath.startDistance,
                  markingPath.endDistance,
                  'opposing-direction-divider',
                  'yellow',
                  standard,
              );

    return doubleSolid === null ? markings : [...markings, doubleSolid];
}

function buildProfileTransitionMarkings(
    parent: RoadMarkingParent,
    junctionId: string,
    points: readonly RoadPoint[],
    startProfile: RoadProfile,
    endProfile: RoadProfile,
    standard: RoadMarkingStandard,
): readonly RoadMarking[] {
    const path: readonly RoadPoint[] | null = normalizeRoadPath(points);

    if (path === null) {
        return [];
    }

    const fullPath: RoadMarkingPath | null = createMarkingPath(
        path,
        0,
        calculateRoadPathLength(path),
    );

    if (fullPath === null) {
        return [];
    }

    const edgeMarkings: readonly SolidRoadLineMarking[] =
        buildProfileTransitionEdgeMarkings(
            parent,
            junctionId,
            path,
            startProfile,
            endProfile,
            fullPath.endDistance,
            standard,
        );
    const centreMarking: RoadMarking | null =
        isOneWayRoadProfile(startProfile) && isOneWayRoadProfile(endProfile)
            ? null
            : isWideRoadProfile(startProfile) || isWideRoadProfile(endProfile)
              ? createDoubleSolidLineMarking(
                    `junction:${junctionId}:profile-transition:centre`,
                    parent,
                    path,
                    [
                        -standard.doubleSolidLineGap / 2,
                        standard.doubleSolidLineGap / 2,
                    ],
                    0,
                    fullPath.endDistance,
                    'profile-transition',
                    'yellow',
                    standard,
                )
              : createSolidLineMarking(
                    `junction:${junctionId}:profile-transition:centre`,
                    parent,
                    path,
                    0,
                    fullPath.endDistance,
                    'profile-transition',
                    'yellow',
                    standard,
                );
    const wideAtStart: boolean = isWideRoadProfile(startProfile);
    const dividerMarkings: DashedRoadLineMarking[] = [];

    for (const side of [-1, 1] as const) {
        const dividerPath: readonly RoadPoint[] | null =
            createTransitionDividerPath(path, wideAtStart, side);

        if (dividerPath === null) {
            continue;
        }

        const dividerLength: number = calculateRoadPathLength(dividerPath);
        const startDistance: number = wideAtStart ? 0 : dividerLength * 0.42;
        const endDistance: number = wideAtStart
            ? dividerLength * 0.58
            : dividerLength;
        const marking: DashedRoadLineMarking | null = createDashedLineMarking(
            `junction:${junctionId}:profile-transition:lane:${side}`,
            parent,
            dividerPath,
            startDistance,
            endDistance,
            'profile-transition',
            'white',
            standard,
        );

        if (marking !== null) {
            dividerMarkings.push(marking);
        }
    }

    return centreMarking === null
        ? [...edgeMarkings, ...dividerMarkings]
        : [...edgeMarkings, centreMarking, ...dividerMarkings];
}

function buildRoadEdgeMarkings(
    parent: RoadMarkingParent,
    parentId: string,
    path: readonly RoadPoint[],
    profile: RoadProfile,
    startDistance: number,
    endDistance: number,
    idPrefix: 'junction' | 'section',
    standard: RoadMarkingStandard,
): readonly SolidRoadLineMarking[] {
    const edgeOffset: number = getRoadWidth(profile) / 2 - standard.edgeInset;

    return ROAD_EDGE_SIDES.flatMap((side: -1 | 1, index: number) => {
        const marking: SolidRoadLineMarking | null = createSolidLineMarking(
            `${idPrefix}:${parentId}:road-edge:${index}`,
            parent,
            offsetRoadPath(path, edgeOffset * side),
            startDistance,
            endDistance,
            'road-edge',
            getRoadEdgeColor(profile, side),
            standard,
        );

        return marking === null ? [] : [marking];
    });
}

function buildProfileTransitionEdgeMarkings(
    parent: RoadMarkingParent,
    junctionId: string,
    path: readonly RoadPoint[],
    startProfile: RoadProfile,
    endProfile: RoadProfile,
    endDistance: number,
    standard: RoadMarkingStandard,
): readonly SolidRoadLineMarking[] {
    return ROAD_EDGE_SIDES.flatMap((side: -1 | 1, index: number) => {
        const edgePath: readonly RoadPoint[] | null = createTransitionEdgePath(
            path,
            startProfile,
            endProfile,
            side,
            standard,
        );
        if (edgePath === null) {
            return [];
        }

        return createTransitionRoadEdgeMarkings(
            parent,
            junctionId,
            edgePath,
            startProfile,
            endProfile,
            side,
            index,
            endDistance,
            standard,
        );
    });
}

function createTransitionRoadEdgeMarkings(
    parent: RoadMarkingParent,
    junctionId: string,
    edgePath: readonly RoadPoint[],
    startProfile: RoadProfile,
    endProfile: RoadProfile,
    side: -1 | 1,
    index: number,
    endDistance: number,
    standard: RoadMarkingStandard,
): readonly SolidRoadLineMarking[] {
    const startColor: RoadMarkingColor = getRoadEdgeColor(startProfile, side);
    const endColor: RoadMarkingColor = getRoadEdgeColor(endProfile, side);

    if (startColor === endColor) {
        const marking: SolidRoadLineMarking | null = createSolidLineMarking(
            `junction:${junctionId}:road-edge:${index}`,
            parent,
            edgePath,
            0,
            endDistance,
            'road-edge',
            startColor,
            standard,
        );

        return marking === null ? [] : [marking];
    }

    const transitionDistance: number = endDistance / 2;
    const startMarking: SolidRoadLineMarking | null = createSolidLineMarking(
        `junction:${junctionId}:road-edge:${index}:start`,
        parent,
        edgePath,
        0,
        transitionDistance,
        'road-edge',
        startColor,
        standard,
    );
    const endMarking: SolidRoadLineMarking | null = createSolidLineMarking(
        `junction:${junctionId}:road-edge:${index}:end`,
        parent,
        edgePath,
        transitionDistance,
        endDistance,
        'road-edge',
        endColor,
        standard,
    );

    return [startMarking, endMarking].filter(
        (
            marking: SolidRoadLineMarking | null,
        ): marking is SolidRoadLineMarking => marking !== null,
    );
}

function getRoadEdgeColor(
    profile: RoadProfile,
    side: -1 | 1,
): RoadMarkingColor {
    return isOneWayRoadProfile(profile) && side === 1 ? 'yellow' : 'white';
}

function getDividerColor(
    role: RoadDividerSpecification['role'],
): RoadMarkingColor {
    return role === 'opposing-direction-divider' ? 'yellow' : 'white';
}

function buildDirectionalArrowMarkings(
    parent: RoadMarkingParent,
    sectionId: string,
    points: readonly RoadPoint[],
    profile: RoadProfile,
): readonly RoadMarking[] {
    const path: readonly RoadPoint[] | null = normalizeRoadPath(points);

    if (
        path === null ||
        !isOneWayRoadProfile(profile) ||
        calculateRoadPathLength(path) < DIRECTION_ARROW_MINIMUM_PATH_LENGTH
    ) {
        return [];
    }

    const pose: RoadPathPose | null = getRoadPathPose(
        path,
        DIRECTION_ARROW_PROGRESS,
    );

    if (pose === null) {
        return [];
    }

    return getDirectionalArrowOffsets(profile).map(
        (offset: number, index: number) =>
            createDirectionalArrowMarking(
                `section:${sectionId}:directional-arrow:${index}`,
                parent,
                offsetPoint(
                    pose.point,
                    { x: -pose.direction.z, z: pose.direction.x },
                    offset,
                ),
                pose.direction,
            ),
    );
}

function createDashedLineMarking(
    id: string,
    parent: RoadMarkingParent,
    points: readonly RoadPoint[],
    startDistance: number,
    endDistance: number,
    role: RoadMarkingRole,
    color: RoadMarkingColor,
    standard: RoadMarkingStandard,
): DashedRoadLineMarking | null {
    const path: RoadMarkingPath | null = createMarkingPath(
        points,
        startDistance,
        endDistance,
    );

    return path === null
        ? null
        : Object.freeze({
              color,
              id,
              kind: 'dashed-line',
              parent,
              path,
              role,
              width: standard.lineWidth,
              dashLength: standard.dashLength,
              gapLength: standard.dashGap,
          });
}

function createSolidLineMarking(
    id: string,
    parent: RoadMarkingParent,
    points: readonly RoadPoint[],
    startDistance: number,
    endDistance: number,
    role: RoadMarkingRole,
    color: RoadMarkingColor,
    standard: RoadMarkingStandard,
): SolidRoadLineMarking | null {
    const path: RoadMarkingPath | null = createMarkingPath(
        points,
        startDistance,
        endDistance,
    );

    return path === null
        ? null
        : Object.freeze({
              color,
              id,
              kind: 'solid-line',
              parent,
              path,
              role,
              width: standard.lineWidth,
          });
}

function createDoubleSolidLineMarking(
    id: string,
    parent: RoadMarkingParent,
    points: readonly RoadPoint[],
    offsets: readonly [number, number],
    startDistance: number,
    endDistance: number,
    role: RoadMarkingRole,
    color: RoadMarkingColor,
    standard: RoadMarkingStandard,
): DoubleSolidRoadLineMarking | null {
    const firstPath: RoadMarkingPath | null = createMarkingPath(
        offsetRoadPath(points, offsets[0]),
        startDistance,
        endDistance,
    );
    const secondPath: RoadMarkingPath | null = createMarkingPath(
        offsetRoadPath(points, offsets[1]),
        startDistance,
        endDistance,
    );

    if (firstPath === null || secondPath === null) {
        return null;
    }

    const paths: [RoadMarkingPath, RoadMarkingPath] = [firstPath, secondPath];

    return Object.freeze({
        color,
        id,
        kind: 'double-solid-line',
        lineGap: Math.abs(offsets[1] - offsets[0]),
        parent,
        paths: Object.freeze(paths),
        role,
        width: standard.lineWidth,
    });
}

function createDirectionalArrowMarking(
    id: string,
    parent: RoadMarkingParent,
    position: RoadPoint,
    direction: RoadPoint,
): DirectionalArrowRoadMarking {
    return Object.freeze({
        color: 'white',
        direction: freezePoint(direction),
        headLength: DIRECTION_ARROW_HEAD_LENGTH,
        id,
        kind: 'directional-arrow',
        length: DIRECTION_ARROW_LENGTH,
        parent,
        position: freezePoint(position),
        role: 'directional-guidance',
        shaftWidth: DIRECTION_ARROW_SHAFT_WIDTH,
        width: DIRECTION_ARROW_WIDTH,
    });
}

function createMarkingPath(
    points: readonly RoadPoint[],
    startDistance: number,
    endDistance: number,
): RoadMarkingPath | null {
    const path: readonly RoadPoint[] | null = normalizeRoadPath(points);

    if (path === null) {
        return null;
    }

    const length: number = calculateRoadPathLength(path);
    const boundedStart: number = Math.max(0, Math.min(startDistance, length));
    const boundedEnd: number = Math.max(
        boundedStart,
        Math.min(endDistance, length),
    );

    if (boundedEnd - boundedStart <= MINIMUM_PATH_LENGTH) {
        return null;
    }

    return Object.freeze({
        endDistance: boundedEnd,
        points: Object.freeze(path.map(freezePoint)),
        startDistance: boundedStart,
    });
}

function createTransitionDividerPath(
    points: readonly RoadPoint[],
    wideAtStart: boolean,
    side: -1 | 1,
): readonly RoadPoint[] | null {
    const progresses: readonly number[] = calculatePathProgresses(points);
    const dividerOffset: number = getRoadWidth('four-lane') / 4;
    const dividerPoints: readonly RoadPoint[] = points.map(
        (point: RoadPoint, index: number) => {
            const direction: RoadPoint | null = calculatePathDirection(
                points,
                index,
            );

            if (direction === null) {
                return point;
            }

            const wideProgress: number = wideAtStart
                ? 1 - progresses[index]
                : progresses[index];
            const offset: number =
                dividerOffset * smoothStep(wideProgress) * side;

            return offsetPoint(
                point,
                { x: -direction.z, z: direction.x },
                offset,
            );
        },
    );

    return normalizeRoadPath(dividerPoints);
}

function createTransitionEdgePath(
    points: readonly RoadPoint[],
    startProfile: RoadProfile,
    endProfile: RoadProfile,
    side: -1 | 1,
    standard: RoadMarkingStandard,
): readonly RoadPoint[] | null {
    const progresses: readonly number[] = calculatePathProgresses(points);
    const startOffset: number =
        getRoadWidth(startProfile) / 2 - standard.edgeInset;
    const endOffset: number = getRoadWidth(endProfile) / 2 - standard.edgeInset;
    const edgePoints: readonly RoadPoint[] = points.map(
        (_: RoadPoint, index: number) =>
            calculatePathOffsetPoint(
                points,
                index,
                interpolateNumber(
                    startOffset,
                    endOffset,
                    smoothStep(progresses[index]),
                ) * side,
            ),
    );

    return normalizeRoadPath(edgePoints);
}

function getProfileMarkingSpecification(
    profile: RoadProfile,
    standard: RoadMarkingStandard,
): ProfileMarkingSpecification {
    const roadWidth: number = getRoadWidth(profile);

    if (profile === 'one-way-one-lane') {
        return { dashedDividers: [], doubleSolidOffsets: null };
    }

    if (profile === 'four-lane') {
        return {
            dashedDividers: [
                { offset: -roadWidth / 4, role: 'lane-divider' },
                { offset: roadWidth / 4, role: 'lane-divider' },
            ],
            doubleSolidOffsets: [
                -standard.doubleSolidLineGap / 2,
                standard.doubleSolidLineGap / 2,
            ],
        };
    }

    if (profile === 'one-way-four-lane') {
        return {
            dashedDividers: [
                { offset: -roadWidth / 4, role: 'lane-divider' },
                { offset: 0, role: 'lane-divider' },
                { offset: roadWidth / 4, role: 'lane-divider' },
            ],
            doubleSolidOffsets: null,
        };
    }

    return {
        dashedDividers: [
            {
                offset: 0,
                role:
                    profile === 'two-lane'
                        ? 'opposing-direction-divider'
                        : 'lane-divider',
            },
        ],
        doubleSolidOffsets: null,
    };
}

function getDirectionalArrowOffsets(profile: RoadProfile): readonly number[] {
    const width: number = getRoadWidth(profile);

    if (profile === 'one-way-one-lane') {
        return [0];
    }

    return profile === 'one-way-four-lane'
        ? [-0.375 * width, -0.125 * width, 0.125 * width, 0.375 * width]
        : [-0.25 * width, 0.25 * width];
}

function getSectionStartInset(section: RoadRenderSection): number {
    return section.hasStartJunction && !section.hasStartCurvedJunction
        ? ROAD_MARKING_JUNCTION_INSET
        : 0;
}

function getSectionEndInset(section: RoadRenderSection): number {
    return section.hasEndJunction && !section.hasEndCurvedJunction
        ? ROAD_MARKING_JUNCTION_INSET
        : 0;
}

function offsetRoadPath(
    points: readonly RoadPoint[],
    offset: number,
): readonly RoadPoint[] {
    return offset === 0
        ? points
        : points.map((_: RoadPoint, index: number) =>
              calculatePathOffsetPoint(points, index, offset),
          );
}

function getRoadPathPose(
    points: readonly RoadPoint[],
    progress: number,
): RoadPathPose | null {
    const pathLength: number = calculateRoadPathLength(points);
    const targetDistance: number = pathLength * progress;
    let travelledDistance: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        const startPoint: RoadPoint = points[index];
        const endPoint: RoadPoint = points[index + 1];
        const segmentLength: number = calculateDistance(startPoint, endPoint);

        if (segmentLength <= MINIMUM_PATH_LENGTH) {
            continue;
        }

        if (travelledDistance + segmentLength >= targetDistance) {
            const segmentProgress: number =
                (targetDistance - travelledDistance) / segmentLength;

            return {
                direction: normalizeDirection(startPoint, endPoint)!,
                point: {
                    x:
                        startPoint.x +
                        (endPoint.x - startPoint.x) * segmentProgress,
                    z:
                        startPoint.z +
                        (endPoint.z - startPoint.z) * segmentProgress,
                },
            };
        }

        travelledDistance += segmentLength;
    }

    const lastStartPoint: RoadPoint = points.at(-2)!;
    const lastEndPoint: RoadPoint = points.at(-1)!;
    const direction: RoadPoint | null = normalizeDirection(
        lastStartPoint,
        lastEndPoint,
    );

    return direction === null ? null : { direction, point: lastEndPoint };
}

function calculatePathProgresses(
    points: readonly RoadPoint[],
): readonly number[] {
    const distances: number[] = [0];

    for (let index: number = 1; index < points.length; index += 1) {
        distances.push(
            distances[index - 1] +
                calculateDistance(points[index - 1], points[index]),
        );
    }

    const pathLength: number = distances.at(-1) ?? 0;

    return pathLength <= MINIMUM_PATH_LENGTH
        ? distances.map(() => 0)
        : distances.map((distance: number) => distance / pathLength);
}

function calculatePathDirection(
    points: readonly RoadPoint[],
    pointIndex: number,
): RoadPoint | null {
    for (let distance: number = 1; distance < points.length; distance += 1) {
        const previousIndex: number = Math.max(0, pointIndex - distance);
        const nextIndex: number = Math.min(
            points.length - 1,
            pointIndex + distance,
        );
        const direction: RoadPoint | null = normalizeDirection(
            points[previousIndex],
            points[nextIndex],
        );

        if (direction !== null) {
            return direction;
        }
    }

    return null;
}

function normalizeRoadPath(
    points: readonly RoadPoint[],
): readonly RoadPoint[] | null {
    const finitePoints: readonly RoadPoint[] = points.filter(isFiniteRoadPoint);

    if (finitePoints.length !== points.length) {
        return null;
    }

    const normalizedPoints: RoadPoint[] = [];

    for (const point of points) {
        if (
            normalizedPoints.length === 0 ||
            calculateDistance(normalizedPoints.at(-1)!, point) >
                MINIMUM_PATH_LENGTH
        ) {
            normalizedPoints.push(point);
        }
    }

    return normalizedPoints.length >= 2 &&
        calculateRoadPathLength(normalizedPoints) > MINIMUM_PATH_LENGTH
        ? normalizedPoints
        : null;
}

function isFiniteRoadPoint(point: RoadPoint): boolean {
    return Number.isFinite(point.x) && Number.isFinite(point.z);
}

function normalizeDirection(
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): RoadPoint | null {
    const length: number = calculateDistance(startPoint, endPoint);

    return length <= MINIMUM_PATH_LENGTH
        ? null
        : {
              x: (endPoint.x - startPoint.x) / length,
              z: (endPoint.z - startPoint.z) / length,
          };
}

function smoothStep(progress: number): number {
    return progress * progress * (3 - 2 * progress);
}

function interpolateNumber(
    start: number,
    end: number,
    progress: number,
): number {
    return start + (end - start) * progress;
}

function offsetPoint(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}

function calculateDistance(startPoint: RoadPoint, endPoint: RoadPoint): number {
    return Math.hypot(endPoint.x - startPoint.x, endPoint.z - startPoint.z);
}

function freezePoint(point: RoadPoint): RoadPoint {
    return Object.freeze({ x: point.x, z: point.z });
}

function compareSections(
    first: RoadRenderSection,
    second: RoadRenderSection,
): number {
    return first.id.localeCompare(second.id);
}

function compareJunctions(
    first: RoadJunctionPolygon,
    second: RoadJunctionPolygon,
): number {
    return first.nodeId.localeCompare(second.nodeId);
}

interface RoadPathPose {
    readonly direction: RoadPoint;
    readonly point: RoadPoint;
}
