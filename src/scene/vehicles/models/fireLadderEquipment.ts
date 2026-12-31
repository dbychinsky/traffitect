import type { Vector3Tuple } from 'three';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import {
    LAYER,
    TOP_LAYER,
    addFrame,
    addRectangle,
    addText,
    type Panel,
    type Range,
} from '#/scene/vehicles/models/emergencyLivery';
import {
    GOLD,
    RED,
    WHITE,
    type FireTruckLayout,
} from '#/scene/vehicles/models/fireTruckLivery';
import { VEHICLE_FINISHES } from '#/scene/vehicles/models/vehicleBodyFinishes';
import {
    getSteps,
    type SurfaceBuilder,
} from '#/scene/vehicles/models/vehicleBodySurface';
import { addBeam, addBox } from '#/scene/vehicles/models/vehicleSolids';

/** Positions of the ladder; it rises slightly above the roof of the cab. */
const PIVOT_X: number = -0.65;
const PIVOT_Y: number = 0.418;
const TIP_X: number = 0.58;
const TIP_Y: number = 0.486;
const RAIL: readonly [height: number, width: number] = [0.013, 0.012];

/** Describes one section of the ladder, relative to its lower rail. */
interface LadderSection {
    readonly halfWidth: number;
    readonly height: number;
    readonly lift: number;
    /** Ends as shares of the way from the pivot to the tip. */
    readonly range: Range;
}

/** The narrow section slides inside the wide one. */
const SECTIONS: readonly LadderSection[] = [
    { halfWidth: 0.088, height: 0.058, lift: 0, range: [0, 0.9] },
    { halfWidth: 0.062, height: 0.05, lift: 0.016, range: [0.06, 1] },
];
const TRUSS_STEP: number = 0.075;
const RUNG_STEP: number = 0.045;

/** Half of the width of the platform at the tip. */
const PLATFORM_HALF_WIDTH: number = 0.125;
const PLATFORM_HEIGHT: number = 0.112;
const WALL: number = 0.008;

/** Adds the lockers, the turntable, the ladder, and its platform. */
export function addAerialLadder(
    surface: SurfaceBuilder,
    layout: FireTruckLayout,
    level: DetailLevel,
): void {
    addLockers(surface, layout, level);
    addTurntable(surface, layout, level);
    if (level === 2) {
        const [{ halfWidth, height }] = SECTIONS;
        addBeam(surface, WHITE, at(0, height / 2, 0), at(1, height / 2, 0), [
            height,
            halfWidth * 2,
        ]);
    } else {
        for (const section of SECTIONS) addSection(surface, section, level);
        addNameBoards(surface, level);
    }
    addPlatform(surface, layout, level);
}

/** Returns a position on the ladder at a height above its lower rail. */
function at(share: number, height: number, z: number): Vector3Tuple {
    return [
        PIVOT_X + (TIP_X - PIVOT_X) * share,
        PIVOT_Y + (TIP_Y - PIVOT_Y) * share + height,
        z,
    ];
}

/** Adds one section with its rails, struts, and rungs. */
function addSection(
    surface: SurfaceBuilder,
    { halfWidth, height, lift, range: [from, to] }: LadderSection,
    level: DetailLevel,
): void {
    const length: number = (to - from) * (TIP_X - PIVOT_X);
    for (const side of [-1, 1]) {
        const z: number = side * halfWidth;
        for (const y of [lift, lift + height]) {
            addBeam(surface, WHITE, at(from, y, z), at(to, y, z), RAIL);
        }
        if (level > 0) continue;

        const joints: readonly number[] = getSteps(
            from,
            to,
            Math.round(length / TRUSS_STEP),
        );
        joints.slice(1).forEach((joint, index) => {
            const isRising: boolean = index % 2 === 0;
            addBeam(
                surface,
                WHITE,
                at(joints[index], lift + (isRising ? 0 : height), z),
                at(joint, lift + (isRising ? height : 0), z),
                [0.007, 0.007],
            );
        });
    }

    const rungs: readonly number[] = getSteps(
        from,
        to,
        Math.round(length / (level === 0 ? RUNG_STEP : RUNG_STEP * 3)),
    );
    for (const share of rungs) {
        addBeam(
            surface,
            VEHICLE_FINISHES.chrome,
            at(share, lift, -halfWidth),
            at(share, lift, halfWidth),
            level === 0 ? [0.006, 0.008] : [0.006, 0.02],
        );
    }
}

/** Adds the red boards with the name on both sides of the ladder. */
function addNameBoards(surface: SurfaceBuilder, level: DetailLevel): void {
    const [{ halfWidth, height }] = SECTIONS;
    const [from, to]: Range = [0.2, 0.56];
    const z: number = halfWidth + 0.011;
    for (const side of [-1, 1]) {
        addBeam(
            surface,
            RED,
            at(from, height / 2, side * z),
            at(to, height / 2, side * z),
            [height + 0.012, 0.008],
        );
        if (level > 0) continue;

        // The letters follow the slope of the ladder.
        const length: number = TIP_X - PIVOT_X;
        const panel: Panel = (along, y, offset) =>
            at(
                (along * side - PIVOT_X) / length,
                y,
                side * (z + 0.004 + offset),
            );
        const middle: number = PIVOT_X + (length * (from + to)) / 2;
        addText(
            surface,
            GOLD,
            panel,
            'FIRE RESCUE',
            [side * middle, height / 2 - 0.019],
            { offset: LAYER, strokeWidth: 0.0068, unit: 0.0095 },
        );
    }
}

/** Adds the turning base with the lift cylinders and the control stand. */
function addTurntable(
    surface: SurfaceBuilder,
    { top }: FireTruckLayout,
    level: DetailLevel,
): void {
    const { chrome, glossBlack, plastic } = VEHICLE_FINISHES;
    const x: number = PIVOT_X + 0.13;
    addBox(surface, level === 2 ? WHITE : plastic, [
        [x - 0.14, top, -0.14],
        [x + 0.12, top + 0.022, 0.14],
    ]);
    if (level === 2) return;

    for (const side of [-1, 1]) {
        const z: number = side * 0.108;
        // The arms carry the lower end of the ladder.
        addBeam(
            surface,
            WHITE,
            [x + 0.05, top + 0.03, z],
            [PIVOT_X + 0.01, PIVOT_Y + 0.02, z],
            [0.055, 0.018],
        );
        addBeam(
            surface,
            chrome,
            [x + 0.09, top + 0.03, side * 0.045],
            at(0.42, -0.004, side * 0.045),
            [0.022, 0.022],
        );
    }
    if (level === 1) return;

    addBox(surface, WHITE, [
        [x - 0.03, top + 0.022, 0.124],
        [x + 0.03, top + 0.085, 0.164],
    ]);
    addBox(surface, glossBlack, [
        [x - 0.024, top + 0.085, 0.128],
        [x + 0.024, top + 0.09, 0.16],
    ]);
    // A rail protects the operator.
    for (const end of [-0.1, 0.08]) {
        addBeam(
            surface,
            chrome,
            [x + end, top, 0.182],
            [x + end, top + 0.1, 0.182],
            [0.006, 0.006],
        );
    }
    addBeam(
        surface,
        chrome,
        [x - 0.1, top + 0.1, 0.182],
        [x + 0.08, top + 0.1, 0.182],
        [0.006, 0.006],
    );
}

/** Adds the white platform with its open top in front of the windscreen. */
function addPlatform(
    surface: SurfaceBuilder,
    { length }: FireTruckLayout,
    level: DetailLevel,
): void {
    const { chrome, glossBlack, headlight, plastic } = VEHICLE_FINISHES;
    const rear: number = TIP_X + 0.012;
    const front: number = length / 2 - 0.006;
    const low: number = TIP_Y - 0.002;
    const high: number = low + PLATFORM_HEIGHT;
    const half: number = PLATFORM_HALF_WIDTH;
    if (level === 2) {
        addBox(surface, WHITE, [
            [rear, low, -half],
            [front, high, half],
        ]);
        return;
    }

    addBox(surface, RED, [
        [rear, low - 0.01, -half],
        [front, low + 0.004, half],
    ]);
    addRectangle(
        surface,
        plastic,
        (along, y, offset) => [y, low + 0.004 + offset, along],
        [WALL - half, half - WALL],
        [rear + WALL, front - WALL],
        0.001,
    );
    addBox(surface, WHITE, [
        [front - WALL, low + 0.004, -half],
        [front, high, half],
    ]);
    for (const side of [-1, 1]) {
        const [from, to]: Range =
            side > 0 ? [half - WALL, half] : [-half, WALL - half];
        addBox(surface, WHITE, [
            [rear + 0.02, low + 0.004, from],
            [front - WALL, high, to],
        ]);
        // Beams join the platform and the ladder.
        addBeam(
            surface,
            chrome,
            at(0.96, 0.02, side * 0.05),
            [rear + 0.004, low + 0.02, side * 0.08],
            [0.018, 0.014],
        );
    }
    addBox(surface, WHITE, [
        [rear, low + 0.004, WALL - half],
        [rear + WALL, high - 0.045, half - WALL],
    ]);
    if (level === 1) return;

    const face: Panel = (along, y, offset) => [front + offset, y, -along];
    addRectangle(
        surface,
        RED,
        face,
        [0.004 - half, half - 0.004],
        [low + 0.018, low + 0.034],
        LAYER,
    );
    addText(surface, RED, face, 'FIRE', [0, low + 0.05], {
        strokeWidth: 0.007,
        unit: 0.0098,
    });
    for (const side of [-1, 1]) {
        addBox(surface, glossBlack, [
            [front - 0.034, high, side * (half - 0.022) - 0.017],
            [front - 0.01, high + 0.024, side * (half - 0.022) + 0.017],
        ]);
        addRectangle(
            surface,
            headlight,
            (along, y, offset) => [front - 0.01 + offset, y, -along],
            [-side * (half - 0.022) - 0.014, -side * (half - 0.022) + 0.014],
            [high + 0.003, high + 0.021],
            0.001,
        );
    }
}

/** Adds the red locker doors and the stripe with a step in it. */
function addLockers(
    surface: SurfaceBuilder,
    { front, getSidePanel, getSideRange, rear, top }: FireTruckLayout,
    level: DetailLevel,
): void {
    const { chrome, glossBlack } = VEHICLE_FINISHES;
    const edges: readonly number[] = getSteps(rear + 0.012, front - 0.012, 4);
    const high: number = top - 0.014;
    for (const side of [-1, 1]) {
        const panel: Panel = getSidePanel(side);
        // The controls behind the cab.
        addRectangle(
            surface,
            chrome,
            panel,
            getSideRange(side, front - 0.1, front - 0.014),
            [0.226, high],
        );
        addRectangle(
            surface,
            WHITE,
            panel,
            getSideRange(side, rear + 0.012, edges[2]),
            [high - 0.036, high - 0.022],
        );
        if (level > 0) continue;

        edges.slice(1).forEach((edge, index) => {
            const isLast: boolean = index === edges.length - 2;
            const range: Range = getSideRange(
                side,
                edges[index] + 0.004,
                (isLast ? front - 0.104 : edge) - 0.004,
            );
            addFrame(surface, glossBlack, panel, range, [0.224, high]);
            const middle: number = (range[0] + range[1]) / 2;
            addRectangle(
                surface,
                chrome,
                panel,
                [middle - 0.016, middle + 0.016],
                [0.232, 0.238],
                TOP_LAYER,
            );
        });
        for (const y of [0.25, 0.276, 0.302]) {
            addRectangle(
                surface,
                glossBlack,
                panel,
                getSideRange(side, front - 0.088, front - 0.026),
                [y - 0.006, y + 0.006],
                TOP_LAYER,
            );
        }
    }
}
