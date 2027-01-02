import type { Vector3Tuple } from 'three';
import {
    VEHICLE_FINISHES,
    type VehicleFinish,
} from '#/scene/vehicles/models/vehicleBodyFinishes';
import {
    ARCH_GAP,
    type VehicleBodyShell,
} from '#/scene/vehicles/models/vehicleBodyShell';
import {
    addDisc,
    addLine,
    addPatch,
    getSteps,
    type BodySurfaceMap,
    type SurfaceBuilder,
    type SurfacePoint,
} from '#/scene/vehicles/models/vehicleBodySurface';
import type {
    BodySection,
    VehicleBodyStyleId,
} from '#/scene/vehicles/models/vehicleBodyStyles';
import {
    createEndPatcher,
    sideRange,
} from '#/scene/vehicles/models/vehicleEndPatches';
import {
    addDistantFace,
    addFront,
    addRear,
} from '#/scene/vehicles/models/vehicleFaceDetails';

/** Heights of details above the paint. Later layers cover earlier ones. */
const SEAM: number = 0.0008;
const TRIM: number = 0.0013;
const INLAY: number = 0.0019;
const TOP_LAYER: number = 0.0026;
const SEAM_WIDTH: number = 0.0026;
const LARGEST_CAR_WHEEL_RADIUS: number = 0.07;
/** Styles with handles and window lines of bright metal. */
const BRIGHT_STYLES: ReadonlySet<VehicleBodyStyleId> = new Set([
    'classic-sedan',
    'pickup',
    'sedan',
]);

/** Lengthwise range of a window, the front first. */
interface WindowRange {
    readonly from: number;
    readonly to: number;
}

/** Collects everything that a function needs to place details. */
interface DetailContext {
    readonly shell: VehicleBodyShell;
    readonly surface: SurfaceBuilder;
}

/**
 * Adds the details that are visible from a close camera: panel seams, window
 * frames, grilles, lamps, and the parts that identify a body style.
 *
 * They lie on the shell surface and become part of the same geometry.
 */
export function addBodyDetails(
    surface: SurfaceBuilder,
    shell: VehicleBodyShell,
): void {
    const context: DetailContext = { shell, surface };
    addArches(context);
    addDoors(context);
    addSideWindows(context);
    addWindscreens(context);
    addBonnet(context);
    addFront(surface, shell);
    addRear(surface, shell);
    addMirrors(context);

    switch (shell.style.id) {
        case 'ambulance':
        case 'bus':
        case 'fire-engine':
        case 'ladder-truck':
        case 'truck':
            break;
        case 'coupe':
            addRearSpoiler(context);
            break;
        case 'crossover':
            addRoofRails(context);
            addSunroof(context);
            addRearSpoiler(context);
            break;
        case 'hatchback':
            addRearSpoiler(context);
            addAntenna(context);
            break;
        case 'police-suv':
            addRearSpoiler(context);
            break;
        case 'classic-sedan':
            addBootLid(context);
            break;
        case 'pickup':
            addLoadBed(context);
            break;
        case 'police-sedan':
        case 'sedan':
            addBootLid(context);
            addAntenna(context);
            break;
        case 'van':
            addVanPanels(context);
            break;
    }
}

/**
 * Adds only the large details for a distant camera, where thin seams would
 * flicker. The outline and the colours stay the same as in a close view.
 */
export function addDistantDetails(
    surface: SurfaceBuilder,
    shell: VehicleBodyShell,
): void {
    const context: DetailContext = { shell, surface };
    const { style } = shell;
    const { glass, glossBlack, plastic } = VEHICLE_FINISHES;
    const offset: number = 0.004;
    addDistantFace(surface, shell);
    if (style.hasCladding) {
        for (const axle of style.axles) {
            addPatch(surface, createArchMap(shell, axle), {
                finish: plastic,
                high: () => style.wheelRadius + ARCH_GAP + 0.013,
                low: () => style.wheelRadius + ARCH_GAP,
                offset,
                stations: getSteps(-0.25, Math.PI + 0.25, 6),
            });
        }
    }
    if (style.id === 'pickup') {
        const { front, rear } = getLoadBed(shell);
        addAcross(surface, shell.top, {
            finish: plastic,
            front,
            getHalf: (x) => shell.getSection(x).upper - 0.018,
            offset,
            rear,
            step: 0.2,
        });
    }
    if (style.id === 'crossover') {
        const { from, half, to } = getSunroof(shell);
        const [front, rear] = getRoofRange(style.sections, shell.length);
        addPatch(surface, shell.top, {
            finish: glossBlack,
            high: (x) => shell.getSection(x).upper - 0.008,
            low: (x) => shell.getSection(x).upper - 0.0165,
            offset: 0.0085,
            stations: getSteps(rear + 0.03, front - 0.02, 3),
        });
        addAcross(surface, shell.top, {
            finish: glass,
            front: from,
            getHalf: half,
            offset,
            rear: to,
            step: 0.1,
        });
    }
    addMirrors(context);
}

/** Adds a flared edge around the wheel arches and the sills. */
function addArches({ shell, surface }: DetailContext): void {
    const { length, side, style } = shell;
    const radius: number = style.wheelRadius + ARCH_GAP;
    const finish: VehicleFinish = style.hasCladding
        ? VEHICLE_FINISHES.plastic
        : VEHICLE_FINISHES.paint;
    const width: number = style.hasCladding ? 0.013 : 0.008;

    for (const axle of style.axles) {
        addPatch(surface, createArchMap(shell, axle), {
            finish,
            high: () => radius + width,
            isRaised: true,
            low: () => radius - 0.0005,
            offset: 0.0028,
            stations: getSteps(-0.25, Math.PI + 0.25, 18),
        });
    }

    const from: number = style.axles[1] * length + radius + 0.006;
    const to: number = style.axles[0] * length - radius - 0.006;
    addPatch(surface, side, {
        finish: VEHICLE_FINISHES.plastic,
        high: () => style.sill + (style.hasCladding ? 0.015 : 0.007),
        isRaised: true,
        low: () => style.sill + 0.0005,
        offset: 0.0026,
        stations: getSteps(from, to, 8),
    });
}

/** Returns the side around a wheel by angle and distance from the axle. */
function createArchMap(
    { length, side, style }: VehicleBodyShell,
    axle: number,
): BodySurfaceMap {
    return {
        at: (angle, distance) =>
            side.at(
                axle * length + Math.cos(angle) * distance,
                Math.max(
                    style.wheelRadius + Math.sin(angle) * distance,
                    style.sill,
                ),
            ),
        outward: side.outward,
    };
}

/** Adds the door outlines, the handles, and the fuel flap. */
function addDoors({ shell, surface }: DetailContext): void {
    const { getRoofEdge, getSection, getSideHeights, length, side, style } =
        shell;
    const { chrome, paint, seam } = VEHICLE_FINISHES;
    const { edges, handles } = style.doors;
    const bottom: number = style.sill + (style.hasCladding ? 0.019 : 0.011);
    const line = (points: readonly SurfacePoint[], finish = seam): void =>
        addLine(surface, side, {
            finish,
            offset: SEAM,
            points,
            width: SEAM_WIDTH,
        });
    const last: number = edges.length - 1;
    /** The doors end before the rear wheel arch. */
    const hasStraightDoors: boolean =
        style.id === 'pickup' ||
        style.id === 'van' ||
        (style.cargoBox !== undefined && style.id !== 'truck');

    edges.forEach((edge, index) => {
        const x: number = edge * length;
        const top: number =
            hasStraightDoors && index > 0
                ? getRoofEdge(x) - 0.006
                : getSection(x).belt - 0.001;
        if (index < last || hasStraightDoors) {
            line(
                getSideHeights(x, bottom, top).map((y): SurfacePoint => [x, y]),
            );
            return;
        }

        // The rear edge of the last door follows the wheel arch.
        const center: number = style.axles[1] * length;
        const radius: number = style.wheelRadius + ARCH_GAP + 0.0125;
        const start: number = Math.acos(
            Math.min(Math.max((x - center) / radius, -1), 1),
        );
        const end: number = Math.asin(
            Math.min(
                Math.max((bottom - style.wheelRadius) / radius, -0.9),
                0.9,
            ),
        );
        const archY: number = style.wheelRadius + Math.sin(start) * radius;
        line([
            ...getSideHeights(x, archY, top)
                .slice(1)
                .reverse()
                .map((y): SurfacePoint => [x, y]),
            ...getSteps(start, end, 6).map((angle): SurfacePoint => [
                center + Math.cos(angle) * radius,
                style.wheelRadius + Math.sin(angle) * radius,
            ]),
        ]);
    });

    const rearEnd: number = hasStraightDoors
        ? edges[last] * length
        : style.axles[1] * length + style.wheelRadius + ARCH_GAP + 0.0125;
    line([
        [edges[0] * length, bottom],
        [rearEnd, bottom],
    ]);

    for (const handle of handles) {
        const x: number = handle * length;
        const y: number = getSection(x).belt - 0.019;
        addPatch(surface, side, {
            finish: seam,
            high: () => y + 0.0042,
            low: () => y - 0.0042,
            offset: SEAM,
            stations: [x - 0.013, x + 0.013],
        });
        addPatch(surface, side, {
            finish: BRIGHT_STYLES.has(style.id) ? chrome : paint,
            high: () => y + 0.0024,
            isRaised: true,
            low: () => y - 0.0024,
            offset: 0.004,
            stations: [x - 0.0115, x, x + 0.0115],
        });
    }

    // A large vehicle has no flap in its body.
    if (style.wheelRadius > LARGEST_CAR_WHEEL_RADIUS) return;

    // The fuel flap is only on the right side.
    const flapX: number = (style.axles[1] - 0.06) * length;
    const flapY: number = getSection(flapX).belt - 0.022;
    addLine(surface, side, {
        finish: seam,
        isClosed: true,
        isMirrored: false,
        offset: SEAM,
        points: createEllipse([flapX, flapY], [0.0095, 0.0085], 8),
        width: 0.0018,
    });
}

/** Adds frames, pillars, and the shoulder trim of the side windows. */
function addSideWindows({ shell, surface }: DetailContext): void {
    const { getRoofEdge, getSection, length, side, style } = shell;
    const { chrome, glossBlack, plastic } = VEHICLE_FINISHES;
    const range: WindowRange | undefined = findWindow(
        style.sections,
        length,
        ({ side: finish }) => finish === 'glass' || finish === 'pillar',
    );
    if (range === undefined) return;

    const { from, to } = range;
    const stations: readonly number[] = getSteps(to, from, 12);
    const belt = (x: number): number => getSection(x).belt;

    addPatch(surface, side, {
        finish: glossBlack,
        high: (x) => getRoofEdge(x) + 0.0002,
        low: (x) => Math.max(getRoofEdge(x) - 0.0055, belt(x)),
        offset: TRIM,
        stations,
    });
    // A bright line under the windows belongs to the cars with bright metal.
    addPatch(surface, side, {
        finish: BRIGHT_STYLES.has(style.id) ? chrome : glossBlack,
        high: (x) => belt(x) + 0.0042,
        isRaised: true,
        low: (x) => belt(x) + 0.0004,
        offset: 0.0022,
        stations,
    });
    const addPost = (
        finish: VehicleFinish,
        x: number,
        width: number,
        lean: number,
    ): void => {
        const low: number = belt(x) + 0.001;
        const high: number = getRoofEdge(x + lean) - 0.001;
        addLine(surface, side, {
            finish,
            offset: TRIM,
            points: [
                [x, low],
                [x + lean, high],
            ],
            width,
        });
    };
    addPost(glossBlack, to + 0.003, 0.007, 0);
    // The mirrors stand on a black triangle in front of the window.
    addPatch(surface, side, {
        finish: plastic,
        high: (x) => getRoofEdge(x) - 0.001,
        low: (x) => belt(x) + 0.0005,
        offset: INLAY,
        stations: getSteps(from - 0.02, from, 3),
    });
    if (
        style.id === 'crossover' ||
        style.id === 'hatchback' ||
        style.id === 'sedan'
    ) {
        // A post separates the small quarter window behind the rear door.
        const quarter: number = to + (from - to) * 0.14;
        addPost(glossBlack, quarter, 0.0055, 0.006);
    }
}

/** Adds frames around the windscreen and the rear window with wipers. */
function addWindscreens({ shell, surface }: DetailContext): void {
    const { getSection, length, style, top } = shell;
    const { glossBlack, plastic } = VEHICLE_FINISHES;
    const runs: readonly WindowRange[] = findWindows(
        style.sections,
        length,
        (section) => section.upper === 'glass',
    );

    runs.forEach(({ from, to }, index) => {
        const isFront: boolean = index === 0;
        const edge = (x: number): number => getSection(x).upper - 0.0155;
        /** Turns a distance along the sloped glass into a lengthwise one. */
        const slide = (x: number, distance: number): number =>
            getSlopeShare(shell, x, distance) * Math.abs(distance);
        const stations: readonly number[] = getSteps(to, from, 8);
        addPatch(surface, top, {
            finish: glossBlack,
            high: (x) => edge(x) + 0.002,
            low: (x) => edge(x) - 0.006,
            offset: TRIM,
            stations,
        });

        const strips: readonly (readonly [number, number])[] = isFront
            ? [
                  [from - slide(from, -0.011), from + 0.006],
                  [to - 0.001, to + slide(to, 0.006)],
              ]
            : [
                  [from - slide(from, -0.007), from + 0.002],
                  [to - 0.001, to + slide(to, 0.007)],
              ];
        for (const [rear, front] of strips) {
            addAcross(surface, top, {
                finish: glossBlack,
                front,
                getHalf: (x) => edge(x) + 0.001,
                offset: TRIM,
                rear,
            });
        }

        if (isFront) {
            const half: number = edge(from);
            // Both wipers rest at the lower edge of the windscreen.
            for (const [z, reach] of [
                [half * 0.72, -half * 0.86],
                [-half * 0.06, -half * 0.8],
            ] as const) {
                addLine(surface, top, {
                    finish: plastic,
                    isMirrored: false,
                    isRaised: true,
                    offset: 0.0042,
                    points: [
                        [from + 0.001, z],
                        [from - 0.012, z + reach * 0.35],
                        [from - 0.013, z + reach],
                    ],
                    width: 0.0026,
                });
            }
            // The mirror base reads as a small dark spot behind the glass.
            addDisc(surface, top, [to + 0.008, 0], [0.006, 0.01], {
                finish: glossBlack,
                isMirrored: false,
                offset: INLAY,
                segments: 8,
            });
        } else if (style.id === 'hatchback' || style.id === 'crossover') {
            const middle: number = (from + to) / 2;
            addLine(surface, top, {
                finish: plastic,
                isMirrored: false,
                isRaised: true,
                offset: 0.0036,
                points: [
                    [to + 0.004, 0],
                    [middle, edge(middle) * 0.55],
                ],
                width: 0.0026,
            });
        }
    });
}

/** Adds the shut line, the creases, and the washer nozzles of the bonnet. */
function addBonnet({ shell, surface }: DetailContext): void {
    const { getSection, length, style, top } = shell;
    const { paintShade, plastic, seam } = VEHICLE_FINISHES;
    const windscreen: number =
        (style.sections.find((section) => section.upper === 'glass')?.x ?? 0) *
        length;
    const nose: number = style.sections[0].x * length;
    const rear: number = windscreen + 0.007;
    const front: number = nose - 0.026;
    const edge = (x: number, share: number): number =>
        getSection(x).upper * share;

    addLine(surface, top, {
        finish: seam,
        offset: SEAM,
        points: [
            ...getSteps(rear, front - 0.014, 5).map((x): SurfacePoint => [
                x,
                edge(x, 0.93),
            ]),
            [front - 0.003, edge(front, 0.78)],
            [front, edge(front, 0.55)],
            [front + 0.002, 0],
        ],
        width: SEAM_WIDTH,
    });
    addLine(surface, top, {
        finish: paintShade,
        offset: SEAM,
        points: getSteps(rear + 0.006, front - 0.02, 4).map(
            (x): SurfacePoint => [x, edge(x, 0.6)],
        ),
        width: 0.0022,
    });
    if (style.id === 'van' || style.id === 'crossover') {
        // Vents in front of the windscreen.
        addPatch(surface, top, {
            finish: plastic,
            high: (x) => edge(x, 0.52),
            low: (x) => edge(x, 0.24),
            offset: TRIM,
            stations: [rear + 0.012, rear + 0.02],
        });
    }
}

/** Adds painted door mirrors with a black foot and a bright glass. */
function addMirrors({ shell, surface }: DetailContext): void {
    const { halfWidth, length, style } = shell;
    const { glossBlack, lampHousing, paint } = VEHICLE_FINISHES;
    const x: number = style.mirror.x * length;
    const { y } = style.mirror;
    const outer: number = halfWidth / 0.94;
    const isVan: boolean = style.id === 'van';
    const size: Vector3Tuple = isVan
        ? [0.02, 0.034, 0.02]
        : [0.024, 0.019, 0.024];
    const center: Vector3Tuple = [x, y + 0.002, outer - size[2] / 2 - 0.0005];
    addPod(surface, isVan ? glossBlack : paint, size, center);
    addBox(
        surface,
        glossBlack,
        [0.014, 0.005, 0.02],
        [x + 0.002, y - size[1] / 2 + 0.002, outer - 0.027],
    );
    const back: number = x - size[0] / 2 - 0.0004;
    const halfY: number = size[1] * 0.36;
    const halfZ: number = size[2] * 0.36;
    surface.addMirrored(lampHousing, [
        [back, center[1] - halfY, center[2] - halfZ],
        [back, center[1] - halfY, center[2] + halfZ],
        [back, center[1] + halfY, center[2] + halfZ],
        [back, center[1] + halfY, center[2] - halfZ],
    ]);
}

/** Adds long rails on short feet to the roof. */
function addRoofRails({ shell, surface }: DetailContext): void {
    const { getSection, length, style, top } = shell;
    const [front, rear] = getRoofRange(style.sections, length);
    const from: number = front - 0.02;
    const to: number = rear + 0.03;
    const edge = (x: number): number => getSection(x).upper - 0.012;
    addLine(surface, top, {
        finish: VEHICLE_FINISHES.glossBlack,
        isRaised: true,
        offset: 0.0085,
        points: getSteps(from, to, 6).map((x): SurfacePoint => [x, edge(x)]),
        width: 0.0075,
    });
}

/** Adds a dark glass roof with a frame and a middle bar. */
function addSunroof({ shell, surface }: DetailContext): void {
    const { top } = shell;
    const { glass, glossBlack, seam } = VEHICLE_FINISHES;
    const { from, half, to } = getSunroof(shell);
    addAcross(surface, top, {
        finish: seam,
        front: from + 0.003,
        getHalf: (x) => half(x) + 0.003,
        offset: SEAM,
        rear: to - 0.003,
    });
    addAcross(surface, top, {
        finish: glass,
        front: from,
        getHalf: half,
        offset: TRIM,
        rear: to,
    });
    const middle: number = (from + to) / 2;
    addAcross(surface, top, {
        finish: glossBlack,
        front: middle + 0.004,
        getHalf: half,
        offset: INLAY,
        rear: middle - 0.004,
    });
}

/** Returns the lengthwise range and the half width of the glass roof. */
function getSunroof({
    getSection,
    length,
    style,
}: VehicleBodyShell): WindowRange & {
    readonly half: (x: number) => number;
} {
    const [front, rear] = getRoofRange(style.sections, length);

    return {
        from: front - 0.02,
        half: (x) => getSection(x).upper * 0.68,
        to: front + (rear - front) * 0.62,
    };
}

/** Adds a spoiler above the rear window with a high brake light. */
function addRearSpoiler({ shell, surface }: DetailContext): void {
    const { getSection, length, style, top } = shell;
    const { paint, rearLamp, seam } = VEHICLE_FINISHES;
    const start: number = findRearWindow(style.sections, length);
    const half = (x: number): number => getSection(x).upper - 0.013;
    const reach: number = 0.012 * getSlopeShare(shell, start, -0.012);
    addAcross(surface, top, {
        finish: seam,
        front: start + 0.024,
        getHalf: half,
        offset: SEAM,
        rear: start + 0.02,
    });
    addAcross(surface, top, {
        finish: paint,
        front: start + 0.02,
        getHalf: half,
        isRaised: true,
        offset: 0.0052,
        rear: start - reach,
    });
    addAcross(surface, top, {
        finish: rearLamp,
        front: start - reach * 0.5,
        getHalf: () => 0.03,
        offset: 0.0058,
        rear: start - reach * 0.95,
    });
}

/** Adds a small fin at the rear of the roof. */
function addAntenna({ shell, surface }: DetailContext): void {
    const { length, style, top } = shell;
    const x: number = getRoofRange(style.sections, length)[1] + 0.055;
    const [, y] = top.at(x, 0);
    const finish: VehicleFinish = VEHICLE_FINISHES.glossBlack;
    const tip: Vector3Tuple = [x - 0.01, y + 0.013, 0];
    const front: Vector3Tuple = [x + 0.016, y - 0.0005, 0];
    const rear: Vector3Tuple = [x - 0.012, y - 0.0005, 0.0045];
    surface.addMirrored(finish, [front, tip, rear]);
    surface.addQuad(finish, [rear, tip, [rear[0], rear[1], -rear[2]]]);
}

/** Adds the outline of the boot lid with a small lip and a brake light. */
function addBootLid({ shell, surface }: DetailContext): void {
    const { getSection, length, style, top } = shell;
    const { paint, rearLamp, seam } = VEHICLE_FINISHES;
    const start: number =
        findWindows(
            style.sections,
            length,
            (section) => section.upper === 'glass',
        ).slice(-1)[0].to - 0.006;
    const tail: number = style.sections[style.sections.length - 1].x * length;
    const half = (x: number): number => getSection(x).upper * 0.88;
    addLine(surface, top, {
        finish: seam,
        offset: SEAM,
        points: [
            [start, 0],
            [start, half(start)],
            ...getSteps(start - 0.01, tail + 0.012, 3).map(
                (x): SurfacePoint => [x, half(x)],
            ),
        ],
        width: SEAM_WIDTH,
    });
    addAcross(surface, top, {
        finish: paint,
        front: tail + 0.027,
        getHalf: (x) => half(x) - 0.012,
        isRaised: true,
        offset: 0.0045,
        rear: tail + 0.012,
    });
    const rearWindow: number = findRearWindow(style.sections, length);
    addAcross(surface, top, {
        finish: rearLamp,
        front: rearWindow - 0.007,
        getHalf: () => 0.022,
        offset: INLAY,
        rear: rearWindow - 0.012,
    });
}

/** Adds the soft cover of a load bed with its bows and the bed rails. */
function addLoadBed({ shell, surface }: DetailContext): void {
    const { getSection, style, top } = shell;
    const { glossBlack, plastic, seam } = VEHICLE_FINISHES;
    const { front, rear } = getLoadBed(shell);
    const half = (x: number): number => getSection(x).upper - 0.018;
    addAcross(surface, top, {
        finish: seam,
        front: front + 0.003,
        getHalf: (x) => half(x) + 0.003,
        offset: SEAM,
        rear: rear - 0.003,
    });
    addAcross(surface, top, {
        finish: plastic,
        front,
        getHalf: half,
        isRaised: true,
        offset: 0.0036,
        rear,
    });
    for (const x of getSteps(rear, front, 4).slice(1, -1)) {
        addAcross(surface, top, {
            finish: glossBlack,
            front: x + 0.0022,
            getHalf: (at) => half(at) - 0.004,
            offset: 0.0044,
            rear: x - 0.0022,
        });
    }
    // The bed is a part of its own behind the cab.
    const gap: number = front + 0.012;
    addLine(surface, shell.side, {
        finish: seam,
        offset: SEAM,
        points: shell
            .getSideHeights(gap, style.sill + 0.02, getSection(gap).belt)
            .map((y): SurfacePoint => [gap, y]),
        width: SEAM_WIDTH,
    });
}

/** Returns the lengthwise range of the cover behind the cab. */
function getLoadBed({ length, style }: VehicleBodyShell): {
    readonly front: number;
    readonly rear: number;
} {
    const windows: readonly WindowRange[] = findWindows(
        style.sections,
        length,
        (section) => section.upper === 'glass',
    );

    return {
        front: windows[windows.length - 1].to - 0.012,
        rear: -0.445 * length,
    };
}

/** Adds roof ribs, pressed panels, a door rail, and rear doors to the van. */
function addVanPanels(context: DetailContext): void {
    const { shell, surface } = context;
    const { getRoofEdge, getSection, length, side, style, top } = shell;
    const { glossBlack, paint, paintShade, plastic, rearLamp, seam } =
        VEHICLE_FINISHES;
    const [front, rear] = getRoofRange(style.sections, length);
    const upper: number = getSection(0).upper;

    for (const share of [0, 0.3, 0.6]) {
        addLine(surface, top, {
            finish: paint,
            isMirrored: share > 0,
            isRaised: true,
            offset: 0.0032,
            points: getSteps(front - 0.05, rear + 0.03, 4).map(
                (x): SurfacePoint => [x, share * upper],
            ),
            width: 0.0085,
        });
    }

    // Pressed panels take the emptiness from the tall sides.
    const doorEnd: number = style.doors.edges[2] * length;
    for (const [from, to] of [
        [style.doors.edges[1] * length - 0.014, doorEnd + 0.012],
        [doorEnd - 0.012, rear + 0.028],
    ]) {
        const low = (x: number): number => getSection(x).belt + 0.012;
        const high = (x: number): number => getRoofEdge(x) - 0.016;
        addLine(surface, side, {
            finish: paintShade,
            isClosed: true,
            offset: SEAM,
            points: [
                [from, low(from)],
                [from, high(from)],
                [to, high(to)],
                [to, low(to)],
            ],
            width: 0.0034,
        });
    }
    // The sliding door runs on a rail in the rear side.
    addLine(surface, side, {
        finish: plastic,
        offset: TRIM,
        points: [
            [doorEnd - 0.004, getSection(doorEnd).belt - 0.012],
            [rear + 0.03, getSection(rear).belt - 0.012],
        ],
        width: 0.0042,
    });
    // Black bump strips between the wheels.
    addPatch(surface, side, {
        finish: plastic,
        high: () => 0.083,
        isRaised: true,
        low: () => 0.073,
        offset: 0.0026,
        stations: getSteps(
            style.axles[1] * length + 0.076,
            style.axles[0] * length - 0.076,
            6,
        ),
    });

    const add = createEndPatcher(surface, shell, 'rear');
    addLine(surface, shell.ends.rear, {
        finish: seam,
        isMirrored: false,
        offset: SEAM,
        points: [
            [0, shell.getEndHeight('rear', 0, 0.36)],
            [0, shell.getEndHeight('rear', 0, 1)],
        ],
        width: 0.003,
    });
    const rearWindow: number = findRearWindow(style.sections, length);
    const tail: number = findWindows(
        style.sections,
        length,
        (section) => section.upper === 'glass',
    ).slice(-1)[0].to;
    // The doors meet in the middle of the rear windows.
    addAcross(surface, top, {
        finish: paint,
        front: rearWindow - 0.001,
        getHalf: () => 0.011,
        offset: INLAY,
        rear: tail,
    });
    addAcross(surface, top, {
        finish: seam,
        front: rearWindow,
        getHalf: () => 0.0014,
        offset: TOP_LAYER,
        rear: tail - 0.004,
    });
    addAcross(surface, top, {
        finish: rearLamp,
        front: rearWindow + 0.006,
        getHalf: () => 0.026,
        isRaised: true,
        offset: 0.004,
        rear: rearWindow + 0.001,
    });
    for (const side of [-1, 1]) {
        add(glossBlack, sideRange(side, 0.03, 0.12), [0.66, 0.76], 0.003, {
            isRaised: true,
        });
    }
}

/** Adds a patch across the whole width between two lengthwise positions. */
function addAcross(
    surface: SurfaceBuilder,
    top: BodySurfaceMap,
    {
        finish,
        front,
        getHalf,
        isRaised = false,
        offset,
        rear,
        step = 0.009,
    }: {
        readonly finish: VehicleFinish;
        readonly front: number;
        readonly getHalf: (x: number) => number;
        readonly isRaised?: boolean;
        readonly offset: number;
        readonly rear: number;
        /** Longest straight piece along the body. */
        readonly step?: number;
    },
): void {
    addPatch(surface, top, {
        finish,
        high: getHalf,
        isMirrored: false,
        isRaised,
        low: (x) => -getHalf(x),
        offset,
        rows: 6,
        stations: getSteps(
            rear,
            front,
            Math.max(Math.ceil((front - rear) / step), 2),
        ),
    });
}

/** Returns the lengthwise share of a short way along the upper surface. */
function getSlopeShare(
    { top }: VehicleBodyShell,
    x: number,
    distance: number,
): number {
    const rise: number = top.at(x + distance, 0)[1] - top.at(x, 0)[1];

    return Math.abs(distance) / Math.hypot(distance, rise);
}

/** Adds a rounded pod that tapers towards the front, for example a mirror. */
function addPod(
    surface: SurfaceBuilder,
    finish: VehicleFinish,
    [length, height, width]: Vector3Tuple,
    [x, y, z]: Vector3Tuple,
): void {
    const rings: readonly (readonly Vector3Tuple[])[] = (
        [
            [0.5, 0.55],
            [0.22, 0.9],
            [-0.5, 1],
        ] as const
    ).map(([along, scale]) =>
        getSteps(0, Math.PI * 2, 8).map((angle): Vector3Tuple => {
            // Between an ellipse and a rectangle.
            const shape = (value: number): number =>
                Math.sign(value) * Math.abs(value) ** 0.6;

            return [
                x + along * length,
                y + (shape(Math.sin(angle)) * height * scale) / 2,
                z + (shape(Math.cos(angle)) * width * scale) / 2,
            ];
        }),
    );
    rings.slice(1).forEach((rear, index) => {
        const front: readonly Vector3Tuple[] = rings[index];
        for (let item: number = 1; item < rear.length; item += 1) {
            surface.addMirrored(finish, [
                front[item - 1],
                front[item],
                rear[item],
                rear[item - 1],
            ]);
        }
    });
    surface.addMirrored(finish, [...rings[0]].slice(0, -1).reverse());
    surface.addMirrored(finish, rings[rings.length - 1].slice(0, -1));
}

function addBox(
    surface: SurfaceBuilder,
    finish: VehicleFinish,
    size: Vector3Tuple,
    center: Vector3Tuple,
): void {
    const at = (x: number, y: number, z: number): Vector3Tuple => [
        center[0] + (x * size[0]) / 2,
        center[1] + (y * size[1]) / 2,
        center[2] + (z * size[2]) / 2,
    ];
    const faces: readonly (readonly Vector3Tuple[])[] = [
        [at(1, -1, 1), at(1, -1, -1), at(1, 1, -1), at(1, 1, 1)],
        [at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1)],
        [at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1)],
    ];
    faces.forEach((face) => surface.addMirrored(finish, face));
}

function createEllipse(
    [a, b]: SurfacePoint,
    [radiusA, radiusB]: SurfacePoint,
    count: number,
): readonly SurfacePoint[] {
    return getSteps(0, Math.PI * 2, count)
        .slice(0, -1)
        .map((angle) => [
            a + Math.cos(angle) * radiusA,
            b + Math.sin(angle) * radiusB,
        ]);
}

function findWindow(
    sections: readonly BodySection[],
    length: number,
    isWindow: (section: BodySection) => boolean,
): WindowRange | undefined {
    return findWindows(sections, length, isWindow)[0];
}

/** Returns the ranges of neighbouring sections with a window. */
function findWindows(
    sections: readonly BodySection[],
    length: number,
    isWindow: (section: BodySection) => boolean,
): readonly WindowRange[] {
    const ranges: WindowRange[] = [];
    let from: number | null = null;

    for (const section of sections) {
        if (isWindow(section)) {
            from ??= section.x * length;
        } else if (from !== null) {
            ranges.push({ from, to: section.x * length });
            from = null;
        }
    }

    if (from !== null) throw new Error('A window must end inside the body.');

    return ranges;
}

function findRearWindow(
    sections: readonly BodySection[],
    length: number,
): number {
    return findWindows(
        sections,
        length,
        (section) => section.upper === 'glass',
    ).slice(-1)[0].from;
}

/** Returns the roof between the windscreen and the rear window. */
function getRoofRange(
    sections: readonly BodySection[],
    length: number,
): readonly [front: number, rear: number] {
    const windows: readonly WindowRange[] = findWindows(
        sections,
        length,
        (section) => section.upper === 'glass',
    );

    return [windows[0].to, windows[windows.length - 1].from];
}
