import {
    createEndPatcher,
    sideRange,
    type EndPatcher,
} from '#/scene/vehicles/models/vehicleEndPatches';
import {
    VEHICLE_FINISHES,
    type VehicleFinish,
} from '#/scene/vehicles/models/vehicleBodyFinishes';
import type {
    BodyEnd,
    VehicleBodyShell,
} from '#/scene/vehicles/models/vehicleBodyShell';
import {
    addDisc,
    addLine,
    getSteps,
    type SurfaceBuilder,
    type SurfacePoint,
} from '#/scene/vehicles/models/vehicleBodySurface';
import {
    VEHICLE_FACES,
    type FaceArea,
    type FaceGrille,
    type FaceHeadlight,
    type FaceTail,
} from '#/scene/vehicles/models/vehicleFaces';

/* Draws the nose and the tail of a body from the description of its face. */

/** Heights above the paint. Later layers cover earlier ones. */
const SEAM: number = 0.0008;
const TRIM: number = 0.0013;
const INLAY: number = 0.0019;
const TOP_LAYER: number = 0.0026;
const RAISED: number = 0.0034;
/** Details of a distant body keep more distance to the coarse mesh. */
const DISTANT_LAYER: number = 0.004;
const SEAM_WIDTH: number = 0.0024;
const SIDES: readonly number[] = [-1, 1];

const GRILLE_FINISHES: Readonly<Record<FaceGrille['frame'], VehicleFinish>> = {
    black: VEHICLE_FINISHES.lampHousing,
    chrome: VEHICLE_FINISHES.chrome,
    paint: VEHICLE_FINISHES.paint,
};

interface FaceContext {
    readonly add: EndPatcher;
    readonly end: BodyEnd;
    readonly shell: VehicleBodyShell;
    readonly surface: SurfaceBuilder;
}

function createContext(
    surface: SurfaceBuilder,
    shell: VehicleBodyShell,
    end: BodyEnd,
): FaceContext {
    return { add: createEndPatcher(surface, shell, end), end, shell, surface };
}

/** Adds the bumper, the grille, the headlights, and the front plate. */
export function addFront(
    surface: SurfaceBuilder,
    shell: VehicleBodyShell,
): void {
    const context: FaceContext = createContext(surface, shell, 'front');
    const { bumper, grille, headlight, plate } = VEHICLE_FACES[shell.style.id];

    addBumper(context, bumper);
    if (grille !== null) addGrille(context, grille);
    addHeadlights(context, headlight);
    addPlate(context, plate, 0.13);
    // The seam between the bumper and the wings.
    addLine(surface, shell.ends.front, {
        finish: VEHICLE_FINISHES.seam,
        offset: SEAM,
        points: shell.endColumns.front
            .filter((z) => z > shell.halfWidth * 0.9)
            .map((z): SurfacePoint => [
                z,
                shell.getEndHeight('front', z, 0.47),
            ]),
        width: 0.002,
    });
}

/** Adds only the large shapes of the face for a distant camera. */
export function addDistantFace(
    surface: SurfaceBuilder,
    shell: VehicleBodyShell,
): void {
    const { glossBlack, headlight: light, plate, rearLamp } = VEHICLE_FINISHES;
    const { bumper, grille, headlight, tail } = VEHICLE_FACES[shell.style.id];
    const front: FaceContext = createContext(surface, shell, 'front');
    const rear: FaceContext = createContext(surface, shell, 'rear');

    if (bumper === 'chrome') {
        front.add(
            VEHICLE_FINISHES.chrome,
            [-0.9, 0.9],
            [0.06, 0.3],
            DISTANT_LAYER,
        );
    } else {
        front.add(glossBlack, [-0.56, 0.56], [0.1, 0.4], DISTANT_LAYER);
    }
    if (grille !== null && grille.frame !== 'paint') {
        front.add(
            glossBlack,
            [-grille.half, grille.half],
            grille.heights,
            DISTANT_LAYER,
        );
    }
    rear.add(plate, [-0.2, 0.2], [0.5, 0.72], DISTANT_LAYER);
    for (const side of SIDES) {
        front.add(
            light,
            sideRange(side, ...headlight.range),
            headlight.heights,
            DISTANT_LAYER,
            { isSwept: isSwept(headlight) },
        );
        for (const { heights, range } of [tail.brake, tail.turn]) {
            rear.add(
                rearLamp,
                sideRange(side, ...range),
                heights,
                DISTANT_LAYER,
                { isSwept: tail.shape === 'swept' },
            );
        }
    }
}

/** Returns whether the lamp follows the corner of the body. */
export function isSwept({ shape }: FaceHeadlight): boolean {
    return shape === 'slim' || shape === 'swept';
}

function addBumper(
    { add }: FaceContext,
    shape: (typeof VEHICLE_FACES)['sedan']['bumper'],
): void {
    const { chrome, glossBlack, headlight, lampHousing, plastic } =
        VEHICLE_FINISHES;

    switch (shape) {
        case 'chrome':
            add(chrome, [-0.94, 0.94], [0.06, 0.3], RAISED, { isRaised: true });
            for (const side of SIDES) {
                add(
                    glossBlack,
                    sideRange(side, 0.56, 0.74),
                    [0.13, 0.24],
                    0.0042,
                );
            }
            add(plastic, [-0.7, 0.7], [0, 0.05], TRIM);
            break;
        case 'mouth':
            add(glossBlack, [-0.66, 0.66], [0.08, 0.42], TRIM, {
                cut: { high: 0.14 },
            });
            for (const height of [0.17, 0.25, 0.33]) {
                add(
                    lampHousing,
                    [-0.5, 0.5],
                    [height - 0.01, height + 0.01],
                    INLAY,
                );
            }
            add(plastic, [-0.72, 0.72], [0.01, 0.07], RAISED, {
                isRaised: true,
            });
            break;
        case 'plain':
            add(plastic, [-0.96, 0.96], [0.02, 0.46], TRIM, { isRaised: true });
            add(glossBlack, [-0.46, 0.46], [0.07, 0.15], INLAY);
            break;
        case 'split':
            add(plastic, [-0.62, 0.62], [0.02, 0.1], RAISED, {
                isRaised: true,
            });
            add(glossBlack, [-0.5, 0.5], [0.13, 0.36], TRIM);
            for (const side of SIDES) {
                add(glossBlack, sideRange(side, 0.6, 0.86), [0.17, 0.4], TRIM);
                add(
                    headlight,
                    sideRange(side, 0.66, 0.77),
                    [0.24, 0.33],
                    INLAY,
                );
            }
            break;
    }
}

function addGrille(
    { add, end, shell, surface }: FaceContext,
    { bars, cut, frame, half, hasBadge, heights, pattern, trim }: FaceGrille,
): void {
    const { chrome, glossBlack } = VEHICLE_FINISHES;
    const [low, high] = heights;
    const edge: number = 0.035;
    if (frame !== 'paint') {
        add(
            GRILLE_FINISHES[frame],
            [-half - edge * 0.8, half + edge * 0.8],
            [low - edge, high + edge],
            TRIM,
            { cut },
        );
    }
    add(glossBlack, [-half, half], heights, INLAY, { cut });

    const finish: VehicleFinish = GRILLE_FINISHES[trim];
    /** One bar is heavy, and many bars are fine. */
    const size: number = bars === 1 ? 0.035 : 0.013;
    // The ends of the bars stay inside an opening with cut corners.
    const reach: number = half - (cut === undefined ? 0.015 : 0.1);
    if (pattern !== 'vertical') {
        const rows: number = pattern === 'grid' ? 2 : bars;
        for (const height of getSteps(low, high, rows + 1).slice(1, -1)) {
            add(
                finish,
                [-reach, reach],
                [height - size, height + size],
                TOP_LAYER,
            );
        }
    }
    if (pattern !== 'horizontal') {
        for (const z of getSteps(-half, half, bars + 1).slice(1, -1)) {
            const inset: number = Math.abs(z) > half * 0.6 ? 0.12 : 0.03;
            add(
                finish,
                [z - 0.011, z + 0.011],
                [low + (cut?.low === undefined ? 0.03 : inset), high - 0.03],
                TOP_LAYER,
            );
        }
    }
    if (hasBadge) {
        // A neutral round badge without a brand.
        addDisc(
            surface,
            shell.ends.front,
            [0, shell.getEndHeight(end, 0, (low + high) / 2)],
            [0.0085, 0.0075],
            { finish: chrome, isMirrored: false, offset: 0.0038 },
        );
    }
}

function addHeadlights(context: FaceContext, lamp: FaceHeadlight): void {
    const { add } = context;
    const { amber, chrome, headlight, lampHousing, seam } = VEHICLE_FINISHES;
    const [inner, outer] = lamp.range;
    const [low, high] = lamp.heights;
    const width: number = outer - inner;
    const size: number = high - low;

    for (const side of SIDES) {
        /** Adds a part of the lamp: shares of its width and of its height. */
        const addPart = (
            finish: VehicleFinish,
            [from, to]: readonly [number, number],
            [bottom, top]: readonly [number, number],
            offset: number,
        ): void =>
            add(
                finish,
                sideRange(side, inner + width * from, inner + width * to),
                [low + size * bottom, low + size * top],
                offset,
                { isSwept: isSwept(lamp) },
            );

        switch (lamp.shape) {
            case 'round':
                break;
            case 'slim':
                addPart(seam, [-0.04, 1.02], [-0.16, 1.1], SEAM);
                addPart(lampHousing, [0, 1], [0, 1], TRIM);
                addPart(headlight, [0.05, 0.96], [0.12, 0.52], INLAY);
                break;
            case 'square': {
                addPart(chrome, [-0.06, 1.06], [-0.1, 1.1], TRIM);
                addPart(lampHousing, [0, 1], [0, 1], INLAY);
                const isTall: boolean = size > width * 1.4;
                for (let index: number = 0; index < lamp.count; index += 1) {
                    const from: number = index / lamp.count + 0.06;
                    const to: number = (index + 1) / lamp.count - 0.06;
                    addPart(
                        headlight,
                        isTall ? [0.1, 0.9] : [from, to],
                        isTall ? [from, to] : [0.14, 0.86],
                        TOP_LAYER,
                    );
                }
                break;
            }
            case 'swept':
                addPart(seam, [-0.04, 1.02], [-0.06, 1.06], SEAM);
                addPart(lampHousing, [0, 1], [0, 1], TRIM);
                // A running light below the lenses.
                addPart(headlight, [0.03, 0.96], [0.05, 0.18], INLAY);
                addPart(
                    headlight,
                    lamp.count === 2 ? [0.1, 0.38] : [0.1, 0.56],
                    [0.32, 0.68],
                    INLAY,
                );
                if (lamp.count === 2) {
                    addPart(chrome, [0.46, 0.68], [0.34, 0.66], INLAY);
                }
                break;
        }
        add(
            amber,
            sideRange(side, ...lamp.indicator.range),
            lamp.indicator.heights,
            TOP_LAYER,
            { isSwept: isSwept(lamp) },
        );
    }
    if (lamp.shape === 'round') {
        addRoundLamps(context, lamp, lamp.count, [
            [1, chrome, TRIM],
            [0.84, lampHousing, INLAY],
            [0.66, headlight, TOP_LAYER],
        ]);
    }
}

/** Adds round lamps of nested rings that fill an area on both sides. */
function addRoundLamps(
    { end, shell, surface }: FaceContext,
    { heights, range }: FaceArea,
    count: number,
    rings: readonly (readonly [
        share: number,
        finish: VehicleFinish,
        offset: number,
    ])[],
): void {
    const { endColumns, ends, getEndHeight } = shell;
    const columns: readonly number[] = endColumns[end];
    const half: number = columns[columns.length - 1];
    const [inner, outer] = range;

    for (let index: number = 0; index < count; index += 1) {
        const z: number =
            (inner + ((index + 0.5) * (outer - inner)) / count) * half;
        const low: number = getEndHeight(end, z, heights[0]);
        const high: number = getEndHeight(end, z, heights[1]);
        const radius: number = Math.min(
            (high - low) / 2,
            ((outer - inner) * half) / count / 2,
        );
        for (const [share, finish, offset] of rings) {
            addDisc(
                surface,
                ends[end],
                [z, (low + high) / 2],
                [radius * share, radius * share],
                { finish, offset, segments: 16 },
            );
        }
    }
}

/** Adds the tail lamps, the bumper insert, and the plate. */
export function addRear(
    surface: SurfaceBuilder,
    shell: VehicleBodyShell,
): void {
    const context: FaceContext = createContext(surface, shell, 'rear');
    const { add } = context;
    const { style } = shell;
    const { chrome, plastic, rearLamp } = VEHICLE_FINISHES;
    const { bumper, tail } = VEHICLE_FACES[style.id];
    const hasChrome: boolean = bumper === 'chrome';

    // The insert of the bumper with its reflectors.
    add(
        hasChrome ? chrome : plastic,
        hasChrome ? [-0.94, 0.94] : [-0.8, 0.8],
        [0.02, style.hasCladding ? 0.34 : 0.24],
        0.003,
        { isRaised: true },
    );
    for (const side of SIDES) {
        add(rearLamp, sideRange(side, 0.6, 0.78), [0.27, 0.31], 0.0042);
    }
    if (style.id === 'crossover') {
        add(chrome, [-0.42, 0.42], [0.05, 0.16], 0.0046);
    }
    addExhausts(context);
    addTailLamps(context, tail);
    if (tail.shape !== 'tall') addTailgateSeam(context);
    addPlate(context, tail.shape === 'tall' ? 0.42 : 0.52, 0.2);
}

/** Sideways positions of the exhausts on each side with one. */
const EXHAUSTS: Partial<
    Record<
        VehicleBodyShell['style']['id'],
        {
            readonly shares: readonly number[];
            readonly sides: readonly number[];
        }
    >
> = {
    coupe: { shares: [0.5, 0.62], sides: SIDES },
    hatchback: { shares: [0.56], sides: [1] },
    sedan: { shares: [0.52, 0.64], sides: SIDES },
};

function addExhausts({ end, shell, surface }: FaceContext): void {
    const { chrome, glossBlack } = VEHICLE_FINISHES;
    const exhausts = EXHAUSTS[shell.style.id];
    if (exhausts === undefined) return;

    for (const side of exhausts.sides) {
        for (const share of exhausts.shares) {
            const z: number = side * share * shell.halfWidth;
            const y: number = shell.getEndHeight(end, z, 0.13);
            for (const [radius, finish, offset] of [
                [1, chrome, 0.0045],
                [0.68, glossBlack, 0.0051],
            ] as const) {
                addDisc(
                    surface,
                    shell.ends.rear,
                    [z, y],
                    [0.0075 * radius, 0.0055 * radius],
                    { finish, isMirrored: false, offset },
                );
            }
        }
    }
}

function addTailLamps(
    context: FaceContext,
    { brake, shape, turn }: FaceTail,
): void {
    const { add } = context;
    const {
        amber,
        chrome,
        glossBlack,
        headlight,
        rearLamp,
        rearLampHousing,
        seam,
    } = VEHICLE_FINISHES;
    const [low, high] = brake.heights;
    const inner: number = brake.range[0];
    const outer: number = turn.range[1];

    if (shape === 'round') {
        for (const lamp of [brake, turn]) {
            addRoundLamps(context, lamp, 1, [
                [1, chrome, TRIM],
                [0.86, rearLamp, INLAY],
                [0.36, rearLampHousing, TOP_LAYER],
            ]);
        }

        return;
    }

    for (const side of SIDES) {
        const range = (from: number, to: number) => sideRange(side, from, to);
        switch (shape) {
            case 'bar':
                add(
                    seam,
                    range(inner - 0.015, outer + 0.007),
                    [low - 0.03, high + 0.03],
                    SEAM,
                );
                add(glossBlack, range(inner, outer), [low, high], TRIM);
                add(
                    rearLamp,
                    range(inner, outer - 0.02),
                    [low + 0.06, high - 0.06],
                    INLAY,
                );
                break;
            case 'block':
                add(
                    chrome,
                    range(inner - 0.02, outer + 0.02),
                    [low - 0.035, high + 0.035],
                    TRIM,
                );
                add(rearLampHousing, range(inner, outer), [low, high], INLAY);
                add(
                    rearLamp,
                    range(inner + 0.015, brake.range[1]),
                    [low + 0.03, high - 0.03],
                    TOP_LAYER,
                );
                add(
                    headlight,
                    range(...turn.range),
                    [low + 0.03, low + 0.11],
                    TOP_LAYER,
                );
                add(
                    amber,
                    range(...turn.range),
                    [low + 0.14, high - 0.03],
                    TOP_LAYER,
                );
                break;
            case 'swept':
                add(
                    seam,
                    range(inner - 0.015, outer + 0.007),
                    [low - 0.05, high + 0.05],
                    SEAM,
                    { isSwept: true },
                );
                add(rearLampHousing, range(inner, outer), [low, high], TRIM, {
                    isSwept: true,
                });
                for (const strip of [low + 0.05, low + 0.32]) {
                    add(
                        rearLamp,
                        range(inner + 0.02, outer - 0.02),
                        [strip, strip + 0.09],
                        INLAY,
                        { isSwept: true },
                    );
                }
                add(
                    headlight,
                    range(inner + 0.05, inner + 0.15),
                    [0.75, 0.85],
                    INLAY,
                );
                break;
            case 'tall':
                // Upright lamps stand at the corners, clear of the doors.
                add(
                    seam,
                    range(inner - 0.01, outer + 0.01),
                    [turn.heights[0] - 0.02, high + 0.02],
                    SEAM,
                );
                add(
                    rearLampHousing,
                    range(inner, outer),
                    [turn.heights[0], high],
                    TRIM,
                );
                add(
                    rearLamp,
                    range(inner + 0.02, outer - 0.015),
                    [low, high - 0.05],
                    INLAY,
                );
                add(
                    amber,
                    range(inner + 0.02, outer - 0.015),
                    [low - 0.14, low - 0.04],
                    INLAY,
                );
                add(
                    headlight,
                    range(inner + 0.02, outer - 0.015),
                    [turn.heights[0] + 0.04, turn.heights[0] + 0.14],
                    INLAY,
                );
                break;
        }
    }
    if (shape === 'bar' || shape === 'swept') {
        // A light bar joins the lamps across the tailgate.
        add(glossBlack, [-inner, inner], [0.84, 0.98], TRIM);
        add(rearLamp, [-inner, inner], [0.88, 0.94], INLAY);
    }
}

function addTailgateSeam({ end, shell, surface }: FaceContext): void {
    const { getEndHeight, halfWidth } = shell;
    addLine(surface, shell.ends.rear, {
        finish: VEHICLE_FINISHES.seam,
        offset: SEAM,
        points: (
            [
                [0, 0.42],
                [0.68, 0.42],
                [0.76, 0.56],
            ] as const
        ).map(([share, height]): SurfacePoint => [
            share * halfWidth,
            getEndHeight(end, share * halfWidth, height),
        ]),
        width: SEAM_WIDTH,
    });
}

/** Adds a number plate with a dark frame and dark characters. */
function addPlate({ add }: FaceContext, low: number, height: number): void {
    const { glossBlack, plate, seam } = VEHICLE_FINISHES;
    add(glossBlack, [-0.22, 0.22], [low - 0.02, low + height + 0.02], 0.0044);
    add(plate, [-0.205, 0.205], [low, low + height], 0.005);
    for (const center of [-0.14, -0.085, -0.03, 0.035, 0.09, 0.145]) {
        add(
            seam,
            [center - 0.018, center + 0.018],
            [low + height * 0.24, low + height * 0.76],
            0.0055,
        );
    }
}
