import type { BufferGeometry, Vector3Tuple } from 'three';
import {
    VEHICLE_FINISHES,
    type VehicleFinish,
} from '#/scene/vehicles/models/vehicleBodyFinishes';
import {
    createSurfaceBuilder,
    getSteps,
    mirror,
    type BodySurfaceMap,
    type SurfaceBuilder,
} from '#/scene/vehicles/models/vehicleBodySurface';
import {
    END_SECTION_COUNT,
    type BodySection,
    type BodySurface,
    type VehicleBodyStyle,
} from '#/scene/vehicles/models/vehicleBodyStyles';

/** Names the ends of a body. */
export type BodyEnd = 'front' | 'rear';

/**
 * Names the amount of geometry: `near` has all details, `far` only the large
 * ones, and `minimal` keeps the silhouette, the windows, and the wheels.
 */
export type VehicleDetailLevel = 'far' | 'minimal' | 'near';

/** Contains the measured cross-section at one lengthwise position. */
interface MeasuredSection {
    readonly belt: number;
    readonly top: number;
    /** Half width of the upper face. */
    readonly upper: number;
    /** Half width of the body. */
    readonly side: number;
}

/**
 * Describes the painted surface of one body in world units.
 *
 * The mesh and every detail use the same functions, so a seam or a lamp always
 * follows the curved surface below it.
 */
export interface VehicleBodyShell {
    readonly halfWidth: number;
    readonly length: number;
    readonly style: VehicleBodyStyle;
    /** Right side: lengthwise position and height. */
    readonly side: BodySurfaceMap;
    /** Bonnet, windows, and roof: lengthwise and sideways position. */
    readonly top: BodySurfaceMap;
    /**
     * Nose and tail: sideways position and height. A height above the shoulder
     * is a distance along the rounded edge of the upper face.
     */
    readonly ends: Readonly<Record<BodyEnd, BodySurfaceMap>>;
    /** Height on an end: 0 is the sill, 1 the shoulder, above 1 the top. */
    readonly getEndHeight: (
        end: BodyEnd,
        sideways: number,
        share: number,
    ) => number;
    /** Heights at which an end changes its direction, from the sill up. */
    readonly getEndFolds: (end: BodyEnd, sideways: number) => readonly number[];
    /**
     * Half widths of the mesh columns that round an end, in ascending order.
     * A detail with the same columns cannot sink into the mesh.
     */
    readonly endColumns: Readonly<Record<BodyEnd, readonly number[]>>;
    readonly getSection: (x: number) => MeasuredSection;
    /** Heights at which the side changes its direction, in a given range. */
    readonly getSideHeights: (
        x: number,
        low: number,
        high: number,
    ) => readonly number[];
    /** Height of the edge between the side and the roof. */
    readonly getRoofEdge: (x: number) => number;
}

/** Gap between a tyre and its wheel arch. */
export const ARCH_GAP: number = 0.006;
/** Inner edge of a wheel arch as a share of half the body width. */
const ARCH_DEPTH: number = 0.62;
/** Overlap of the two body halves, which hides gaps above the arches. */
const SHOULDER_OVERLAP: number = 0.004;
/** Share of the body half width at the shoulder. */
const SHOULDER_WIDTH: number = 0.94;
/** Width of the rounded edge between the side and the upper face. */
const EDGE_WIDTH: number = 0.016;
const COLUMN_STEP: number = 0.028;
/** Distance of the columns in the rounded nose and tail. */
const END_COLUMN_STEP: number = 0.009;
const OUTLINE_SEARCH_STEPS: number = 14;
/** Smallest step in the outline that a distant view keeps. */
const MINIMAL_STEP_HEIGHT: number = 0.15;
/** Distance of the details of a cargo box from its sides. */
const CARGO_DETAIL_OFFSET: number = 0.0015;

type Knots = readonly (readonly [position: number, value: number])[];

/**
 * Side profile from the sill to the shoulder as shares of the half width. The
 * crease at 0.8 catches the light along the doors.
 */
const SIDE_PROFILE: Knots = [
    [0, 0.955],
    [0.1, 0.985],
    [0.42, 1],
    [0.7, 0.988],
    [0.8, 1],
    [0.92, 0.985],
    [1, SHOULDER_WIDTH],
];
/** Distance by which the bumpers stand out, from the sill to the shoulder. */
const BUMPER_PROFILE: Knots = [
    [0, 0.001],
    [0.1, 0.006],
    [0.32, 0.0105],
    [0.55, 0.0105],
    [0.66, 0.006],
    [0.85, 0.004],
    [1, 0],
];
const FAR_ROWS: readonly number[] = [0, 0.1, 0.92, 1];
const NEAR_ROOF_ROWS: readonly number[] = [0.8, 0.6, 0.3, 0];
const FAR_ROOF_ROWS: readonly number[] = [0];

const SURFACE_FINISHES: Readonly<Record<BodySurface, VehicleFinish>> = {
    glass: VEHICLE_FINISHES.glass,
    paint: VEHICLE_FINISHES.paint,
    pillar: VEHICLE_FINISHES.glossBlack,
};

/** Creates the surface functions of one body style. */
export function createBodyShell(
    style: VehicleBodyStyle,
    length: number,
    halfWidth: number,
): VehicleBodyShell {
    const { sections, sill } = style;
    const noseToTail: readonly BodySection[] = [...sections].reverse();
    const createCurve = (
        getValue: (section: BodySection) => number,
    ): ((x: number) => number) =>
        createMonotoneCurve(
            noseToTail.map((section) => [
                section.x * length,
                getValue(section),
            ]),
        );
    const belt = createCurve((section) => section.belt);
    const top = createCurve((section) => section.top);
    const upper = createCurve((section) => section.upperWidth);
    const width = createCurve((section) => section.width);
    const bonnetEnd: number =
        (sections.find((section) => section.upper === 'glass')?.x ?? 0) *
        length;
    const bonnetStart: number = sections[0].x * length;

    const getSection = (x: number): MeasuredSection => ({
        belt: belt(x),
        side: width(x) * halfWidth,
        top: top(x),
        upper: upper(x) * halfWidth,
    });
    /** Returns the position where the rounded end reaches a half width. */
    const findOutline = (end: BodyEnd, distance: number): number => {
        let [outer, inner] = getEndRange(style, length, end);
        if (getSection(outer).side >= distance) return outer;

        for (let step: number = 0; step < OUTLINE_SEARCH_STEPS; step += 1) {
            const middle: number = (outer + inner) / 2;
            if (getSection(middle).side < distance) {
                outer = middle;
            } else {
                inner = middle;
            }
        }

        return inner;
    };
    const getTopHeight = (x: number, z: number): number => {
        const section: MeasuredSection = getSection(x);
        const distance: number = Math.abs(z);
        const inner: number = section.upper - EDGE_WIDTH;
        if (distance <= inner) {
            const share: number = distance / inner;
            const crown: number = section.upper * 0.035 * (1 - share ** 2);
            const along: number = (x - bonnetEnd) / (bonnetStart - bonnetEnd);
            // The raised middle of the bonnet has two soft edges.
            const dome: number =
                along > 0 && along < 1
                    ? 0.0035 *
                      Math.sin(along * Math.PI) ** 0.6 *
                      (1 - smoothStep(0.56, 0.78, share))
                    : 0;

            return section.top + crown + dome;
        }

        return interpolate(getUpperProfile(section), distance);
    };
    const side: BodySurfaceMap = {
        at: (x, y) => {
            const section: MeasuredSection = getSection(x);
            const share: number = (y - sill) / (section.belt - sill);
            const z: number =
                share <= 1
                    ? section.side * interpolate(SIDE_PROFILE, share)
                    : getUpperSide(section, y);

            return [x, y, z];
        },
        outward: [0, 0, 1],
    };
    const createEnd = (end: BodyEnd): BodySurfaceMap => {
        const direction: number = getEndDirection(end);

        return {
            at: (z, y) => {
                const x: number = findOutline(end, Math.abs(z));
                const { belt: shoulder } = getSection(x);
                const share: number = (y - sill) / (shoulder - sill);
                if (share <= 1) {
                    return [
                        x +
                            direction *
                                getBumperOffset(style, length, x, share),
                        y,
                        z * interpolate(SIDE_PROFILE, share),
                    ];
                }

                const section: MeasuredSection = getSection(x);
                const distance: number = Math.max(
                    section.side * SHOULDER_WIDTH - (y - shoulder),
                    section.upper - EDGE_WIDTH,
                );

                return [
                    x,
                    interpolate(getUpperProfile(section), distance),
                    (z * distance) / section.side,
                ];
            },
            outward: [direction, 0.35, 0],
        };
    };

    const getEndColumns = (end: BodyEnd): readonly number[] => {
        const first: number =
            end === 'front' ? 0 : sections.length - END_SECTION_COUNT;
        const columns: readonly number[] = sections
            .slice(first, first + END_SECTION_COUNT - 1)
            .flatMap((_, index) =>
                getColumnsBehind(style, length, first + index),
            )
            .concat(sections[first + END_SECTION_COUNT - 1].x * length)
            .map((x) => getSection(x).side);

        return [...columns].sort((a, b) => a - b);
    };

    return {
        endColumns: {
            front: getEndColumns('front'),
            rear: getEndColumns('rear'),
        },
        ends: { front: createEnd('front'), rear: createEnd('rear') },
        getEndHeight: (end, sideways, share) => {
            const { belt: shoulder } = getSection(
                findOutline(end, Math.abs(sideways)),
            );

            return share <= 1
                ? sill + (shoulder - sill) * share
                : shoulder + (share - 1) * (shoulder - sill);
        },
        getEndFolds: (end, sideways) => {
            const section: MeasuredSection = getSection(
                findOutline(end, Math.abs(sideways)),
            );
            const { belt: shoulder } = section;
            const edgeStart: number = section.side * SHOULDER_WIDTH;

            return [
                ...SIDE_PROFILE.map(
                    ([share]) => sill + (shoulder - sill) * share,
                ),
                ...getUpperProfile(section)
                    .slice(0, -1)
                    .map(([distance]) => shoulder + edgeStart - distance)
                    .reverse(),
            ];
        },
        getRoofEdge: (x) => getEdgeHeight(getSection(x)),
        getSection,
        getSideHeights: (x, low, high) => {
            const { belt: shoulder } = getSection(x);
            const heights: readonly number[] = SIDE_PROFILE.map(
                ([share]) => sill + (shoulder - sill) * share,
            ).filter((y) => y > low + 0.001 && y < high - 0.001);

            return [low, ...heights, high];
        },
        halfWidth,
        length,
        side,
        style,
        top: { at: (x, z) => [x, getTopHeight(x, z), z], outward: [0, 1, 0] },
    };
}

/** Creates the painted body with its windows and open wheel arches. */
export function createShellGeometry(
    shell: VehicleBodyShell,
    level: Exclude<VehicleDetailLevel, 'minimal'>,
): readonly BufferGeometry[] {
    // Separate surfaces keep a crisp shoulder line between the two halves.
    const lowerBody: SurfaceBuilder = createSurfaceBuilder();
    const upperBody: SurfaceBuilder = createSurfaceBuilder();
    addLowerBody(lowerBody, shell, level);
    addUpperBody(upperBody, shell, level);

    return [lowerBody.build(), upperBody.build()];
}

/**
 * Creates the body for a view in which the vehicle is a few pixels long.
 *
 * It follows the same sections, but without rounded edges and wheel arches.
 */
export function createMinimalShellGeometry(
    shell: VehicleBodyShell,
): BufferGeometry {
    const { halfWidth, length, style } = shell;
    const { headlight, paint, plastic, rearLamp, rubber } = VEHICLE_FINISHES;
    const surface: SurfaceBuilder = createSurfaceBuilder();
    const sections: readonly BodySection[] = getMinimalSections(style);
    const getRing = (section: BodySection): readonly Vector3Tuple[] => {
        const x: number = section.x * length;
        const side: number = section.width * halfWidth;

        return [
            [x, style.sill, side],
            [x, section.belt, side],
            [x, section.top, section.upperWidth * halfWidth],
            [x, section.top, 0],
        ];
    };

    sections.slice(1).forEach((rear, index) => {
        const front: BodySection = sections[index];
        const frontRing: readonly Vector3Tuple[] = getRing(front);
        const rearRing: readonly Vector3Tuple[] = getRing(rear);
        const finishes: readonly VehicleFinish[] = [
            paint,
            // A dark pillar is too thin to see between two windows.
            SURFACE_FINISHES[
                front.side === 'pillar' ? 'glass' : (front.side ?? 'paint')
            ],
            SURFACE_FINISHES[front.upper ?? 'paint'],
        ];
        finishes.forEach((finish, row) =>
            surface.addMirrored(finish, [
                frontRing[row],
                frontRing[row + 1],
                rearRing[row + 1],
                rearRing[row],
            ]),
        );
    });

    const nose: readonly Vector3Tuple[] = getRing(sections[0]);
    const tail: readonly Vector3Tuple[] = getRing(
        sections[sections.length - 1],
    );
    addUnderside(surface, nose[0], tail[0]);
    for (const [ring, isFront] of [
        [nose, true],
        [tail, false],
    ] as const) {
        addBand(surface, paint, ring[0], ring[1], isFront);
        addBand(surface, paint, ring[1], ring[2], isFront);
        const x: number = ring[0][0] + (isFront ? 0.004 : -0.004);
        const [, shoulder, side] = ring[1];
        const lamp: readonly Vector3Tuple[] = [
            [x, shoulder * 0.62, side * 0.45],
            [x, shoulder * 0.62, side],
            [x, shoulder * 1.02, side],
            [x, shoulder * 1.02, side * 0.45],
        ];
        surface.addMirrored(
            isFront ? headlight : rearLamp,
            isFront ? [...lamp].reverse() : lamp,
        );
    }

    addCargoBox(surface, shell, 'minimal');

    // Each wheel is one dark plate on the side of the body.
    for (const axle of style.axles) {
        const x: number = axle * length;
        const radius: number = style.wheelRadius;
        const z: number = halfWidth * 1.005;
        surface.addMirrored(
            style.hasCladding ? plastic : rubber,
            Array.from({ length: 6 }, (_, index): Vector3Tuple => {
                const angle: number = (index * Math.PI) / 3 + Math.PI / 6;

                return [
                    x + Math.cos(angle) * radius,
                    radius + Math.sin(angle) * radius,
                    z,
                ];
            }),
        );
    }

    return surface.build();
}

/** Adds the box of a truck. Close views also show its frame and doors. */
export function addCargoBox(
    surface: SurfaceBuilder,
    { halfWidth, length, style }: VehicleBodyShell,
    level: VehicleDetailLevel,
): void {
    const { cargoBox } = style;
    if (cargoBox === undefined) return;

    const { glossBlack, paint, plate, seam } = VEHICLE_FINISHES;
    // An emergency vehicle has a painted body and doors of its own model.
    const hasOwnDoors: boolean = style.id !== 'truck';
    const panel: VehicleFinish = hasOwnDoors ? paint : plate;
    const { bottom, top } = cargoBox;
    const front: number = cargoBox.front * length;
    const rear: number = cargoBox.rear * length;
    const side: number = halfWidth;
    surface.addMirrored(panel, [
        [front, bottom, side],
        [front, top, side],
        [rear, top, side],
        [rear, bottom, side],
    ]);
    surface.addMirrored(panel, [
        [front, top, side],
        [front, top, 0],
        [rear, top, 0],
        [rear, top, side],
    ]);
    surface.addMirrored(glossBlack, [
        [front, bottom, side],
        [rear, bottom, side],
        [rear, bottom, 0],
        [front, bottom, 0],
    ]);
    addBand(surface, panel, [front, bottom, side], [front, top, side], true);
    addBand(surface, panel, [rear, bottom, side], [rear, top, side], false);
    if (level === 'minimal') return;

    // A stripe in the colour of the cab joins both parts.
    const stripe: number = side + CARGO_DETAIL_OFFSET;
    surface.addMirrored(paint, [
        [front, bottom + 0.03, stripe],
        [front, bottom + 0.075, stripe],
        [rear, bottom + 0.075, stripe],
        [rear, bottom + 0.03, stripe],
    ]);
    if (level === 'far' || hasOwnDoors) return;

    const back: number = rear - CARGO_DETAIL_OFFSET;
    // The gap between the rear doors and their lower edge.
    surface.addQuad(seam, [
        [back, bottom + 0.02, -0.002],
        [back, bottom + 0.02, 0.002],
        [back, top - 0.02, 0.002],
        [back, top - 0.02, -0.002],
    ]);
    for (const share of [0.3, 0.8]) {
        const z: number = side * share;
        surface.addMirrored(glossBlack, [
            [back, bottom + 0.02, z - 0.002],
            [back, bottom + 0.02, z + 0.002],
            [back, top - 0.02, z + 0.002],
            [back, top - 0.02, z - 0.002],
        ]);
    }
}

/** Returns the sections at which the outline or a surface changes. */
function getMinimalSections({
    sections,
}: VehicleBodyStyle): readonly BodySection[] {
    const last: number = sections.length - 1;

    return sections.filter((section, index) => {
        if (index === 0 || index === last) return true;
        const isInsideEnd: boolean =
            index < END_SECTION_COUNT - 1 ||
            index > last - END_SECTION_COUNT + 1;
        if (isInsideEnd) return index === 2 || index === last - 2;

        const previous: BodySection = sections[index - 1];

        // A cab ends with a step, which a longer face would turn into a slope.
        const isStep: boolean = [previous, sections[index + 1]].some(
            ({ top }) => Math.abs(top - section.top) > MINIMAL_STEP_HEIGHT,
        );

        return (
            isStep ||
            section.upper !== previous.upper ||
            ((section.side ?? 'paint') === 'paint') !==
                ((previous.side ?? 'paint') === 'paint')
        );
    });
}

/** Returns 1 for the nose and -1 for the tail. */
export function getEndDirection(end: BodyEnd): number {
    return end === 'front' ? 1 : -1;
}

interface LowerColumn {
    /** Height of the lower edge, which rises over the wheels. */
    readonly bottom: number;
    readonly x: number;
}

/** Adds the sides below the shoulder line with open wheel arches. */
function addLowerBody(
    surface: SurfaceBuilder,
    shell: VehicleBodyShell,
    level: VehicleDetailLevel,
): void {
    const { halfWidth, length, style } = shell;
    const { paint, plastic, rubber } = VEHICLE_FINISHES;
    const columns: readonly LowerColumn[] = createLowerColumns(shell, level);
    const shares: readonly number[] =
        level === 'near' ? SIDE_PROFILE.map(([share]) => share) : FAR_ROWS;
    const getRing = ({ bottom, x }: LowerColumn): readonly Vector3Tuple[] => {
        const { belt } = shell.getSection(x);
        const points: readonly Vector3Tuple[] = shares.map((share) => {
            const y: number = Math.max(
                style.sill + (belt - style.sill) * share,
                bottom,
            );
            const [, , z] = shell.side.at(x, y);
            const actualShare: number = (y - style.sill) / (belt - style.sill);
            const offset: number = getBumperOffset(
                style,
                length,
                x,
                actualShare,
            );

            return [x + Math.sign(x) * offset, y, z];
        });
        const [lowest] = points;

        return [
            [lowest[0], lowest[1], Math.min(lowest[2], halfWidth * ARCH_DEPTH)],
            ...points,
        ];
    };

    columns.slice(1).forEach((rear, index) => {
        const front: LowerColumn = columns[index];
        const frontRing: readonly Vector3Tuple[] = getRing(front);
        const rearRing: readonly Vector3Tuple[] = getRing(rear);
        const isFlat: boolean =
            front.bottom === style.sill && rear.bottom === style.sill;
        if (isFlat) addUnderside(surface, frontRing[1], rearRing[1]);

        for (let strip: number = 0; strip < shares.length; strip += 1) {
            if (strip === 0 && isFlat) continue;

            const finish: VehicleFinish =
                strip === 0
                    ? rubber
                    : strip === 1 && style.hasCladding
                      ? plastic
                      : paint;
            surface.addMirrored(finish, [
                frontRing[strip],
                frontRing[strip + 1],
                rearRing[strip + 1],
                rearRing[strip],
            ]);
        }
    });

    // The underside continues between the wheels. It keeps the shadow closed.
    for (const axle of style.axles) {
        const radius: number = style.wheelRadius + ARCH_GAP;
        const z: number = halfWidth * ARCH_DEPTH;
        addUnderside(
            surface,
            [axle * length + radius, style.sill, z],
            [axle * length - radius, style.sill, z],
        );
    }

    // The bumpers close the nose and the tail.
    for (const [column, isFront] of [
        [columns[0], true],
        [columns[columns.length - 1], false],
    ] as const) {
        const ring: readonly Vector3Tuple[] = getRing(column).slice(1);
        ring.slice(1).forEach((point, index) =>
            addBand(
                surface,
                index === 0 ? plastic : paint,
                ring[index],
                point,
                isFront,
            ),
        );
    }
}

/** Adds the bonnet, the windows, and the roof above the shoulder line. */
function addUpperBody(
    surface: SurfaceBuilder,
    shell: VehicleBodyShell,
    level: VehicleDetailLevel,
): void {
    const { length, style } = shell;
    const { paint } = VEHICLE_FINISHES;
    const roofRows: readonly number[] =
        level === 'near' ? NEAR_ROOF_ROWS : FAR_ROOF_ROWS;
    const getRing = (x: number): readonly Vector3Tuple[] => {
        const section: MeasuredSection = shell.getSection(x);
        const profile: Knots = getUpperProfile(section);
        const inner: number = section.upper - EDGE_WIDTH;
        const corners: Vector3Tuple[] = [...profile]
            .reverse()
            .filter((_, index) => level === 'near' || index !== 2)
            .map(([z, y]) => [x, y, z]);
        corners[0][1] -= SHOULDER_OVERLAP;

        return [
            ...corners,
            ...roofRows.map((share) => shell.top.at(x, inner * share)),
        ];
    };

    style.sections.slice(1).forEach((rearSection, index) => {
        const frontSection: BodySection = style.sections[index];
        const columns: readonly number[] =
            level === 'near'
                ? getColumnsBehind(style, length, index)
                : [frontSection.x * length];
        const rings: readonly (readonly Vector3Tuple[])[] = [
            ...columns,
            rearSection.x * length,
        ].map(getRing);
        const roofStart: number = rings[0].length - roofRows.length - 1;

        rings.slice(1).forEach((rearRing, step) => {
            const frontRing: readonly Vector3Tuple[] = rings[step];
            for (let row: number = 1; row < rearRing.length; row += 1) {
                const finish: VehicleFinish =
                    row === 1
                        ? SURFACE_FINISHES[frontSection.side ?? 'paint']
                        : row > roofStart
                          ? SURFACE_FINISHES[frontSection.upper ?? 'paint']
                          : paint;
                surface.addMirrored(finish, [
                    frontRing[row - 1],
                    frontRing[row],
                    rearRing[row],
                    rearRing[row - 1],
                ]);
            }
        });
    });

    for (const [section, isFront] of [
        [style.sections[0], true],
        [style.sections[style.sections.length - 1], false],
    ] as const) {
        const ring: readonly Vector3Tuple[] = getRing(section.x * length);
        ring.slice(1).forEach((point, index) =>
            addBand(surface, paint, ring[index], point, isFront),
        );
    }
}

/** Returns the mesh columns from a section up to the next one. */
function getColumnsBehind(
    { sections }: VehicleBodyStyle,
    length: number,
    index: number,
): readonly number[] {
    const from: number = sections[index].x * length;
    const to: number = sections[index + 1].x * length;
    const isEnd: boolean =
        index < END_SECTION_COUNT - 1 ||
        index >= sections.length - END_SECTION_COUNT;
    const step: number = isEnd ? END_COLUMN_STEP : COLUMN_STEP;

    return getSteps(from, to, Math.max(Math.ceil((from - to) / step), 1)).slice(
        0,
        -1,
    );
}

/** Returns the columns of the lower body with the wheel arches. */
function createLowerColumns(
    { length, style }: VehicleBodyShell,
    level: VehicleDetailLevel,
): readonly LowerColumn[] {
    const { axles, sections, sill, wheelRadius } = style;
    const radius: number = wheelRadius + ARCH_GAP;
    const angles: readonly number[] = getSteps(
        0,
        Math.PI,
        level === 'near' ? 14 : 5,
    );
    const centers: readonly number[] = axles.map((axle) => axle * length);
    const arches: readonly LowerColumn[] = centers.flatMap((center) => [
        // The arch continues straight down from the axle to the sill.
        { bottom: sill, x: center + radius },
        ...angles.map((angle) => ({
            bottom: wheelRadius + Math.sin(angle) * radius,
            x: center + Math.cos(angle) * radius,
        })),
        { bottom: sill, x: center - radius },
    ]);
    const isBesideArch = (x: number): boolean =>
        centers.every((center) => Math.abs(x - center) > radius + 0.002);
    const middle: readonly number[] = getSteps(
        centers[0] - radius,
        centers[1] + radius,
        level === 'near' ? 10 : 1,
    );
    const plain: readonly LowerColumn[] = [
        ...sections
            .slice(0, -1)
            .flatMap((section, index) =>
                level === 'near'
                    ? getColumnsBehind(style, length, index)
                    : [section.x * length],
            )
            .concat(sections[sections.length - 1].x * length)
            .filter((x) => x > centers[0] || x < centers[1]),
        ...middle,
    ]
        .filter(isBesideArch)
        .map((x) => ({ bottom: sill, x }));

    return [...plain, ...arches].sort((a, b) => b.x - a.x);
}

/** Returns the upper cross-section as heights over the sideways position. */
function getUpperProfile(section: MeasuredSection): Knots {
    const edge: number = getEdgeHeight(section);

    return [
        [section.upper - EDGE_WIDTH, section.top],
        [section.upper - 0.005, section.top - (section.top - edge) * 0.32],
        [section.upper, edge],
        [section.side * SHOULDER_WIDTH, section.belt],
    ];
}

function getEdgeHeight({ belt, top }: MeasuredSection): number {
    return top - Math.min((top - belt) * 0.4, 0.013);
}

/** Returns the half width of the window line at a height. */
function getUpperSide(section: MeasuredSection, y: number): number {
    const edge: number = getEdgeHeight(section);
    const share: number = Math.min(
        (y - section.belt) / Math.max(edge - section.belt, 0.0001),
        1,
    );
    const lower: number = section.side * SHOULDER_WIDTH;

    return lower + (section.upper - lower) * share;
}

/** Returns the outer and the inner position of a rounded end. */
function getEndRange(
    { sections }: VehicleBodyStyle,
    length: number,
    end: BodyEnd,
): [outer: number, inner: number] {
    const ordered: readonly BodySection[] =
        end === 'front' ? sections : [...sections].reverse();

    return [ordered[0].x * length, ordered[END_SECTION_COUNT - 1].x * length];
}

/** Returns how far a bumper stands out at a height share. */
function getBumperOffset(
    style: VehicleBodyStyle,
    length: number,
    x: number,
    share: number,
): number {
    const [outer, inner] = getEndRange(style, length, x > 0 ? 'front' : 'rear');
    const blend: number = Math.min(
        Math.max((x - inner) / (outer - inner), 0),
        1,
    );

    return interpolate(BUMPER_PROFILE, share) * Math.sqrt(blend);
}

/** Adds a face below the body between two corners of its right side. */
function addUnderside(
    surface: SurfaceBuilder,
    front: Vector3Tuple,
    rear: Vector3Tuple,
): void {
    surface.addQuad(VEHICLE_FINISHES.plastic, [
        front,
        rear,
        mirror(rear),
        mirror(front),
    ]);
}

/** Adds a face across the nose or the tail between two heights. */
function addBand(
    surface: SurfaceBuilder,
    finish: VehicleFinish,
    lower: Vector3Tuple,
    upper: Vector3Tuple,
    isFront: boolean,
): void {
    const corners: readonly Vector3Tuple[] = [
        lower,
        mirror(lower),
        mirror(upper),
        upper,
    ];
    surface.addQuad(finish, isFront ? corners : [...corners].reverse());
}

function smoothStep(from: number, to: number, value: number): number {
    const share: number = Math.min(
        Math.max((value - from) / (to - from), 0),
        1,
    );

    return share * share * (3 - 2 * share);
}

function interpolate(knots: Knots, position: number): number {
    const index: number = knots.findIndex(([item]) => item >= position);
    if (index === 0) return knots[0][1];
    if (index < 0) return knots[knots.length - 1][1];

    const [fromPosition, from] = knots[index - 1];
    const [toPosition, to] = knots[index];

    return (
        from +
        ((to - from) * (position - fromPosition)) / (toPosition - fromPosition)
    );
}

/**
 * Returns a smooth curve through the given points that never overshoots them.
 *
 * It is a cubic Hermite curve with limited slopes (Fritsch and Carlson).
 */
function createMonotoneCurve(knots: Knots): (position: number) => number {
    const slopes: readonly number[] = knots
        .slice(1)
        .map(
            ([position, value], index) =>
                (value - knots[index][1]) / (position - knots[index][0]),
        );
    const tangents: readonly number[] = knots.map((_, index) => {
        const before: number | undefined = slopes[index - 1];
        const after: number | undefined = slopes[index];
        if (before === undefined) return after;
        if (after === undefined) return before;
        if (before * after <= 0) return 0;

        // The harmonic mean keeps the curve between its points.
        return (2 * before * after) / (before + after);
    });

    return (position) => {
        const last: number = knots.length - 1;
        if (position <= knots[0][0]) return knots[0][1];
        if (position >= knots[last][0]) return knots[last][1];

        const index: number = knots.findIndex(([item]) => item >= position) - 1;
        const [fromPosition, from] = knots[index];
        const [toPosition, to] = knots[index + 1];
        const step: number = toPosition - fromPosition;
        const t: number = (position - fromPosition) / step;

        return (
            from * (1 + 2 * t) * (1 - t) ** 2 +
            tangents[index] * step * t * (1 - t) ** 2 +
            to * t ** 2 * (3 - 2 * t) +
            tangents[index + 1] * step * t ** 2 * (t - 1)
        );
    };
}
