import type { Vector3Tuple } from 'three';
import {
    VEHICLE_FINISHES,
    type VehicleFinish,
} from '#/scene/vehicles/models/vehicleBodyFinishes';
import {
    ARCH_GAP,
    getEndDirection,
    type BodyEnd,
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
import type { BodySection } from '#/scene/vehicles/models/vehicleBodyStyles';

/** Heights of details above the paint. Later layers cover earlier ones. */
const SEAM: number = 0.0008;
const TRIM: number = 0.0013;
const INLAY: number = 0.0019;
const TOP_LAYER: number = 0.0026;
const SEAM_WIDTH: number = 0.0026;
const LARGEST_CAR_WHEEL_RADIUS: number = 0.07;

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
    addFront(context);
    addRear(context);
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
    const { glass, glossBlack, headlight, plastic, plate, rearLamp } =
        VEHICLE_FINISHES;
    const addToFront: EndPatcher = createEndPatcher(surface, shell, 'front');
    const addToRear: EndPatcher = createEndPatcher(surface, shell, 'rear');
    const offset: number = 0.004;
    const isVan: boolean = style.id === 'van';
    addToFront(glossBlack, [-0.5, 0.5], [0.15, 0.9], offset);
    addToRear(plate, [-0.2, 0.2], [0.5, 0.72], offset);
    for (const side of [-1, 1]) {
        addToFront(
            headlight,
            sideRange(side, 0.56, 0.95),
            [0.66, 1.3],
            offset,
            {
                isSwept: true,
            },
        );
        addToRear(
            rearLamp,
            sideRange(side, isVan ? 0.8 : 0.46, 0.96),
            isVan ? [0.42, 1.1] : [0.62, 1.1],
            offset,
            { isSwept: !isVan },
        );
    }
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
            finish: style.id === 'sedan' ? chrome : paint,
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
    // A bright line under the windows belongs to the sedan.
    addPatch(surface, side, {
        finish: style.id === 'sedan' ? chrome : glossBlack,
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

/** Adds the grille, the air intakes, the headlights, and the plate. */
function addFront(context: DetailContext): void {
    const { shell, surface } = context;
    const { halfWidth, style } = shell;
    const { amber, chrome, glossBlack, headlight, lampHousing, plastic, seam } =
        VEHICLE_FINISHES;
    const end: BodyEnd = 'front';
    const isTall: boolean = style.hasCladding;
    const add = createEndPatcher(surface, shell, end);

    // Lower intake with a splitter.
    add(plastic, [-0.62, 0.62], [0.02, 0.13], 0.0035, { isRaised: true });
    add(glossBlack, [-0.5, 0.5], [0.15, isTall ? 0.36 : 0.33], TRIM);
    for (const height of isTall ? [0.22, 0.29] : [0.24]) {
        add(plastic, [-0.48, 0.48], [height - 0.012, height + 0.012], 0.003);
    }
    // Side intakes with fog lamps.
    for (const side of [-1, 1]) {
        const outer = sideRange(side, 0.6, 0.86);
        add(glossBlack, outer, [0.17, 0.4], TRIM);
        add(headlight, sideRange(side, 0.65, 0.76), [0.25, 0.33], INLAY);
    }

    // Upper grille between the headlights.
    const grille: readonly [number, number] = isTall ? [0.5, 0.9] : [0.6, 0.9];
    const half: number = isTall ? 0.46 : 0.5;
    add(
        style.id === 'hatchback' ? glossBlack : chrome,
        [-half - 0.025, half + 0.025],
        [grille[0] - 0.035, grille[1] + 0.035],
        TRIM,
    );
    add(glossBlack, [-half, half], grille, INLAY);
    const slats: number = isTall ? 3 : 2;
    getSteps(grille[0], grille[1], slats + 1)
        .slice(1, -1)
        .forEach((height) =>
            add(
                style.id === 'sedan' ? chrome : lampHousing,
                [-half + 0.02, half - 0.02],
                [height - 0.014, height + 0.014],
                TOP_LAYER,
            ),
        );
    // A neutral round badge without a brand.
    addDisc(
        surface,
        shell.ends.front,
        [0, shell.getEndHeight(end, 0, (grille[0] + grille[1]) / 2)],
        [0.0085, 0.0075],
        { finish: chrome, isMirrored: false, offset: 0.0034 },
    );

    for (const side of [-1, 1]) {
        const range = (inner: number, outer: number) =>
            sideRange(side, inner, outer);
        // The headlights sweep back over the shoulder.
        const [low, high] = isTall ? [0.58, 1.3] : [0.62, 1.4];
        const size: number = high - low;
        const at = (from: number, to: number) =>
            [low + size * from, low + size * to] as const;
        add(seam, range(0.525, 0.962), at(-0.05, 1.06), SEAM, {
            isSwept: true,
        });
        add(lampHousing, range(0.54, 0.955), at(0, 1), TRIM, { isSwept: true });
        // A running light below two lenses and an amber indicator.
        add(headlight, range(0.55, 0.94), at(0.05, 0.17), INLAY, {
            isSwept: true,
        });
        add(headlight, range(0.59, 0.69), at(0.33, 0.66), INLAY, {
            isSwept: true,
        });
        add(chrome, range(0.72, 0.8), at(0.35, 0.64), INLAY, { isSwept: true });
        add(amber, range(0.86, 0.94), at(0.28, 0.6), INLAY, { isSwept: true });
    }

    addPlate(context, end, 0.41, 0.13);
    // The seam between the bumper and the wings.
    addLine(surface, shell.ends.front, {
        finish: seam,
        offset: SEAM,
        points: shell.endColumns.front
            .filter((z) => z > halfWidth * 0.9)
            .map((z): SurfacePoint => [z, shell.getEndHeight(end, z, 0.58)]),
        width: 0.002,
    });
}

/** Adds the tail lamps, the bumper insert, and the plate. */
function addRear(context: DetailContext): void {
    const { shell, surface } = context;
    const { halfWidth, style } = shell;
    const {
        chrome,
        glossBlack,
        headlight,
        plastic,
        rearLamp,
        rearLampHousing,
        seam,
    } = VEHICLE_FINISHES;
    const end: BodyEnd = 'rear';
    const add = createEndPatcher(surface, shell, end);
    const isVan: boolean = style.id === 'van';

    // Black bumper insert with reflectors.
    add(plastic, [-0.8, 0.8], [0.02, style.hasCladding ? 0.34 : 0.24], 0.003, {
        isRaised: true,
    });
    for (const side of [-1, 1]) {
        add(rearLamp, sideRange(side, 0.6, 0.78), [0.27, 0.31], 0.0042);
    }
    if (style.id === 'crossover') {
        add(chrome, [-0.42, 0.42], [0.05, 0.16], 0.0046);
    }
    if (style.id === 'sedan' || style.id === 'hatchback') {
        const sides: readonly number[] = style.id === 'sedan' ? [-1, 1] : [1];
        for (const side of sides) {
            for (const share of style.id === 'sedan' ? [0.52, 0.64] : [0.56]) {
                const z: number = side * share * halfWidth;
                const y: number = shell.getEndHeight(end, z, 0.13);
                addDisc(surface, shell.ends.rear, [z, y], [0.0075, 0.0055], {
                    finish: chrome,
                    isMirrored: false,
                    offset: 0.0045,
                });
                addDisc(surface, shell.ends.rear, [z, y], [0.0052, 0.0036], {
                    finish: glossBlack,
                    isMirrored: false,
                    offset: 0.0051,
                });
            }
        }
    }

    for (const side of [-1, 1]) {
        const range = (inner: number, outer: number) =>
            sideRange(side, inner, outer);
        if (isVan) continue;

        const inner: number = style.id === 'sedan' ? 0.42 : 0.5;
        const [low, high] = [0.6, style.id === 'sedan' ? 1.2 : 1.06];
        add(
            seam,
            range(inner - 0.015, 0.962),
            [low - 0.05, high + 0.05],
            SEAM,
            {
                isSwept: true,
            },
        );
        add(rearLampHousing, range(inner, 0.955), [low, high], TRIM, {
            isSwept: true,
        });
        for (const strip of [low + 0.05, low + 0.32]) {
            add(
                rearLamp,
                range(inner + 0.02, 0.935),
                [strip, strip + 0.09],
                INLAY,
                { isSwept: true },
            );
        }
        add(headlight, range(inner + 0.05, inner + 0.15), [0.75, 0.85], INLAY);
    }
    if (!isVan) {
        // A light bar joins the lamps across the tailgate.
        const inner: number = style.id === 'sedan' ? 0.42 : 0.5;
        add(glossBlack, [-inner, inner], [0.84, 0.98], TRIM);
        add(rearLamp, [-inner, inner], [0.88, 0.94], INLAY);
        addLine(surface, shell.ends.rear, {
            finish: seam,
            offset: SEAM,
            points: [
                [0, shell.getEndHeight(end, 0, 0.42)],
                [
                    0.68 * halfWidth,
                    shell.getEndHeight(end, 0.68 * halfWidth, 0.42),
                ],
                [
                    0.76 * halfWidth,
                    shell.getEndHeight(end, 0.76 * halfWidth, 0.62),
                ],
            ],
            width: SEAM_WIDTH,
        });
    }

    addPlate(context, end, style.id === 'van' ? 0.42 : 0.52, 0.2);
}

/** Adds a number plate with a dark frame and dark characters. */
function addPlate(
    context: DetailContext,
    end: BodyEnd,
    low: number,
    height: number,
): void {
    const { glossBlack, plate, seam } = VEHICLE_FINISHES;
    const { shell, surface } = context;
    const add = createEndPatcher(surface, shell, end);
    add(glossBlack, [-0.22, 0.22], [low - 0.02, low + height + 0.02], 0.0036);
    add(plate, [-0.205, 0.205], [low, low + height], 0.0042);
    for (const center of [-0.14, -0.085, -0.03, 0.035, 0.09, 0.145]) {
        add(
            seam,
            [center - 0.018, center + 0.018],
            [low + height * 0.24, low + height * 0.76],
            0.0047,
        );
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

/** Adds roof ribs, pressed panels, a door rail, and rear doors to the van. */
function addVanPanels(context: DetailContext): void {
    const { shell, surface } = context;
    const { getRoofEdge, getSection, length, side, style, top } = shell;
    const {
        amber,
        glossBlack,
        headlight,
        paint,
        paintShade,
        plastic,
        rearLamp,
        rearLampHousing,
        seam,
    } = VEHICLE_FINISHES;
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
    for (const sign of [-1, 1]) {
        const range = (inner: number, outer: number) =>
            sideRange(sign, inner, outer);
        add(glossBlack, range(0.03, 0.12), [0.62, 0.72], 0.003, {
            isRaised: true,
        });
        // Tall lamps stand at the corners, clear of the doors.
        add(seam, range(0.79, 0.985), [0.4, 1.12], SEAM);
        add(rearLampHousing, range(0.8, 0.975), [0.42, 1.1], TRIM);
        add(rearLamp, range(0.82, 0.96), [0.74, 1.05], INLAY);
        add(amber, range(0.82, 0.96), [0.6, 0.7], INLAY);
        add(headlight, range(0.82, 0.96), [0.46, 0.56], INLAY);
    }
}

/** Lamps become lower beyond this share of the width of an end. */
const LAMP_SWEEP_START: number = 0.6;
const LAMP_BASE: number = 0.5;

/** Adds one patch to the nose or the tail. */
export type EndPatcher = (
    finish: VehicleFinish,
    /** Sideways range as shares of half the width of the end. */
    range: readonly [from: number, to: number],
    /** Height range: 0 is the sill, 1 the shoulder, above 1 the top. */
    heights: readonly [low: number, high: number],
    offset: number,
    options?: {
        readonly isRaised?: boolean;
        /** Lowers the outer top edge, which gives a lamp a swept shape. */
        readonly isSwept?: boolean;
    },
) => void;

/**
 * Returns a function that adds patches to the nose or the tail.
 *
 * The patches bend exactly where the shell mesh bends.
 */
export function createEndPatcher(
    surface: SurfaceBuilder,
    { endColumns, ends, getEndFolds, getEndHeight }: VehicleBodyShell,
    end: BodyEnd,
): EndPatcher {
    const columns: readonly number[] = endColumns[end];
    const width: number = columns[columns.length - 1];

    return (
        finish,
        [fromShare, toShare],
        [low, high],
        offset,
        { isRaised = false, isSwept = false } = {},
    ) => {
        const from: number = fromShare * width;
        const to: number = toShare * width;
        const getHeight = (z: number, share: number): number => {
            const outer: number = Math.max(
                (Math.abs(z) / width - LAMP_SWEEP_START) /
                    (1 - LAMP_SWEEP_START),
                0,
            );
            const swept: number =
                isSwept && share > LAMP_BASE
                    ? LAMP_BASE + (share - LAMP_BASE) * (1 - 0.35 * outer)
                    : share;

            // Only the rounded corner of a lamp continues above the shoulder.
            const isCorner: boolean = Math.abs(z) > columns[0] + 0.001;

            return getEndHeight(
                end,
                z,
                isSwept && !isCorner ? Math.min(swept, 1) : swept,
            );
        };
        const middle: number = (from + to) / 2;
        const inside: number[] = [...columns.map((z) => -z), ...columns].filter(
            (z) => z > from + 0.0005 && z < to - 0.0005,
        );
        addPatch(
            surface,
            {
                at: ends[end].at,
                outward: [
                    getEndDirection(end),
                    0.35,
                    Math.abs(middle) > width * 0.6 ? Math.sign(middle) : 0,
                ],
            },
            {
                finish,
                folds: (z) => getEndFolds(end, z),
                high: (z) => getHeight(z, high),
                isMirrored: false,
                isRaised,
                low: (z) => getHeight(z, low),
                offset,
                stations: [from, ...inside.sort((a, b) => a - b), to],
            },
        );
    };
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

/** Returns a sideways range on the left (-1) or the right (1) side. */
export function sideRange(
    side: number,
    inner: number,
    outer: number,
): readonly [from: number, to: number] {
    return side < 0 ? [-outer, -inner] : [inner, outer];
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
