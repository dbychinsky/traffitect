import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import {
    BODY_LEVELS,
    LAYER,
    TOP_LAYER,
    addRectangle,
    addText,
    createGlow,
    createLens,
    paintBody,
    placeOnGround,
    type BeaconGeometries,
    type Panel,
    type Range,
} from '#/scene/vehicles/models/emergencyLivery';
import { addAerialLadder } from '#/scene/vehicles/models/fireLadderEquipment';
import { addPumperBody } from '#/scene/vehicles/models/firePumperEquipment';
import {
    GOLD,
    RED_LENS,
    WHITE,
    addHazardStripes,
    createFireTruckLayout,
    type FireTruckLayout,
} from '#/scene/vehicles/models/fireTruckLivery';
import {
    VEHICLE_FINISHES,
    type VehicleFinish,
} from '#/scene/vehicles/models/vehicleBodyFinishes';
import {
    VEHICLE_GROUND_Y,
    createVehicleBodyGeometry,
} from '#/scene/vehicles/models/vehicleBodyGeometry';
import {
    FIRE_TRUCK_BODY_STYLES,
    type FireTruckStyleId,
} from '#/scene/vehicles/models/vehicleBodyStyles';
import {
    addPatch,
    createSurfaceBuilder,
    getOffsetPoint,
    getSteps,
    type SurfaceBuilder,
} from '#/scene/vehicles/models/vehicleBodySurface';
import { addBeam, addBox } from '#/scene/vehicles/models/vehicleSolids';
import { sceneColors } from '#/shared/theme/colors';
import { VEHICLE_TYPES } from '#/traffic/vehicles/vehicleTypes';

/** Describes one half of the light bar on the cab. */
interface LightBar {
    /** Sideways range of the lenses on one side. */
    readonly lenses: Range;
    /** The ladder needs the middle of the roof. */
    readonly isDivided: boolean;
}

const LIGHT_BARS: Readonly<Record<FireTruckStyleId, LightBar>> = {
    'fire-engine': { isDivided: false, lenses: [0.022, 0.16] },
    'ladder-truck': { isDivided: true, lenses: [0.112, 0.172] },
};
const BAR_LENGTH: number = 0.05;
const BAR_HEIGHT: number = 0.028;
/** Lies above the crown of the cab roof. */
const BAR_GAP: number = 0.008;
const GLOW_RADIUS: number = 0.27;

/** Heights of the two stripes above the wheel arches. */
const STRIPES: readonly Range[] = [
    [0.186, 0.206],
    [0.212, 0.217],
];
/** Lies above the seams of the ordinary body. */
const CAB_LAYER: number = 0.0032;
const CAB_TEXT_LAYER: number = 0.0042;
/** The roof of the cab is visible above the side windows. */
const WINDOW_TOP: number = 0.4;
const PILLAR_WIDTH: number = 0.028;

/** Creates the body for the instanced vehicles of the traffic. */
export function createFireTruckBodyGeometry(
    id: FireTruckStyleId,
    level: DetailLevel,
): BufferGeometry {
    const layout: FireTruckLayout = createFireTruckLayout(id);
    const livery: SurfaceBuilder = createSurfaceBuilder();
    addCab(livery, layout, level);
    addStripes(livery, layout, level);
    addLightBar(livery, id, layout, level);
    addBumper(livery, layout, level);
    addRear(livery, layout, level);
    if (id === 'ladder-truck') addAerialLadder(livery, layout, level);
    else addPumperBody(livery, layout, level);

    return mergeGeometries([
        paintBody(
            createVehicleBodyGeometry(
                FIRE_TRUCK_BODY_STYLES[id],
                VEHICLE_TYPES[id],
                BODY_LEVELS[level],
            ),
            // Only the cab is white above the shoulder.
            ({ top, x }) =>
                x > layout.front && top > layout.belt + 0.012
                    ? sceneColors.policePanelWhite
                    : sceneColors.fireTruckRed,
        ),
        livery.build().translate(0, VEHICLE_GROUND_Y, 0),
    ]);
}

/** Creates the lit beacons on the cab and at the rear corners. */
export function createFireTruckBeaconGeometries(
    id: FireTruckStyleId,
): BeaconGeometries {
    const layout: FireTruckLayout = createFireTruckLayout(id);
    const { halfWidth, rear, top } = layout;
    const [barX, barY] = getBarPosition(layout);
    const [inner, outer] = LIGHT_BARS[id].lenses;
    const red: string = sceneColors.vehicleBrakeLight;
    const white: string = sceneColors.vehicleHeadlightFlash;
    const createSide = (side: number): BufferGeometry =>
        placeOnGround([
            createLens(
                red,
                [BAR_LENGTH + 0.004, BAR_HEIGHT + 0.004, outer - inner],
                [barX, barY, (side * (inner + outer)) / 2],
            ),
            createLens(
                red,
                [0.032, 0.026, 0.032],
                [rear + 0.022, top + 0.022, side * (halfWidth - 0.022)],
            ),
            createLens(
                red,
                [0.04, 0.018, 0.006],
                [layout.length * 0.12, 0.236, side * (halfWidth + 0.002)],
            ),
            createGlow(red, [barX, barY + 0.024, side * 0.14], GLOW_RADIUS),
            createGlow(
                red,
                [rear + 0.03, top + 0.044, side * 0.15],
                GLOW_RADIUS * 0.7,
            ),
        ]);

    return {
        left: createSide(-1),
        right: createSide(1),
        white: placeOnGround([
            // The divided bar leaves room for the ladder.
            ...(LIGHT_BARS[id].isDivided ? [-1, 1] : [0]).map((side) =>
                createLens(
                    white,
                    [BAR_LENGTH + 0.005, BAR_HEIGHT + 0.002, 0.02],
                    [barX, barY, side * (inner - 0.008)],
                ),
            ),
            createGlow(white, [layout.nose - 0.01, 0.29, 0], GLOW_RADIUS * 0.6),
        ]),
    };
}

/** Returns the lengthwise position and the height of the light bar. */
function getBarPosition({
    cabFront,
    shell,
}: FireTruckLayout): readonly [x: number, y: number] {
    const x: number = cabFront - 0.09;

    return [x, shell.getSection(x).top + BAR_GAP + BAR_HEIGHT / 2];
}

/** Adds white pillars, a golden line, the name, and the grab rails. */
function addCab(
    surface: SurfaceBuilder,
    { belt, front, shell }: FireTruckLayout,
    level: DetailLevel,
): void {
    const { chrome } = VEHICLE_FINISHES;
    const { getRoofEdge, length, side, style } = shell;
    const [crewDoor, cabEnd] = style.doors.edges;
    const windowFront: number = style.mirror.x * length - 0.012;
    const addPanel = (
        finish: VehicleFinish,
        [from, to]: Range,
        low: number,
        high: (x: number) => number,
    ): void =>
        addPatch(surface, side, {
            finish,
            high,
            low: () => low,
            offset: CAB_LAYER,
            stations: getSteps(from, to, level === 0 ? 14 : 3),
        });
    addPanel(
        WHITE,
        [front + 0.02, windowFront],
        WINDOW_TOP,
        (x) => getRoofEdge(x) + 0.001,
    );
    if (level === 2) return;

    const middle: number = (crewDoor * length + windowFront) / 2;
    for (const x of [middle, crewDoor * length + 0.01]) {
        addPanel(
            WHITE,
            [x - PILLAR_WIDTH / 2, x + PILLAR_WIDTH / 2],
            belt + 0.003,
            () => WINDOW_TOP + 0.001,
        );
    }
    addPanel(
        GOLD,
        [front + 0.012, windowFront],
        belt - 0.014,
        () => belt - 0.009,
    );
    if (level === 1) return;

    for (const sign of [-1, 1]) {
        const panel: Panel = (along, y, offset) => {
            const [x, height, z] = getOffsetPoint(
                side,
                [along * sign, y],
                offset,
            );

            return [x, height, z * sign];
        };
        addText(
            surface,
            GOLD,
            panel,
            'FIRE',
            [sign * (windowFront - 0.068), 0.2205],
            { offset: CAB_TEXT_LAYER, unit: 0.0058 },
        );
        // Rails beside the doors.
        for (const x of [cabEnd * length - 0.008, middle - 0.024]) {
            const z: number = sign * (shell.halfWidth + 0.004);
            addBeam(
                surface,
                chrome,
                [x, 0.225, z],
                [x, 0.35, z],
                [0.006, 0.006],
            );
        }
    }
}

/** Adds the white stripes from the nose to the tail. */
function addStripes(
    surface: SurfaceBuilder,
    {
        cabFront,
        front,
        getSidePanel,
        getSideRange,
        rear,
        shell,
    }: FireTruckLayout,
    level: DetailLevel,
): void {
    const stripes: readonly Range[] = level === 0 ? STRIPES : [STRIPES[0]];
    // The sides are flat in a distant view, so one stripe covers the cab as well.
    const bodyFront: number = level === 2 ? cabFront - 0.02 : front;
    for (const [low, high] of stripes) {
        for (const side of [-1, 1]) {
            addRectangle(
                surface,
                WHITE,
                getSidePanel(side),
                getSideRange(side, rear, bodyFront),
                [low, high],
            );
        }
        if (level === 2) continue;

        addPatch(surface, shell.side, {
            finish: WHITE,
            high: () => high,
            low: () => low,
            offset: CAB_LAYER,
            stations: getSteps(front, cabFront - 0.02, 6),
        });
    }
}

function addLightBar(
    surface: SurfaceBuilder,
    id: FireTruckStyleId,
    layout: FireTruckLayout,
    level: DetailLevel,
): void {
    const { chrome, glossBlack, headlight } = VEHICLE_FINISHES;
    const { isDivided, lenses } = LIGHT_BARS[id];
    const [inner, outer] = lenses;
    const [x, y] = getBarPosition(layout);
    const half: number = BAR_LENGTH / 2;
    const low: number = y - BAR_HEIGHT / 2;
    const high: number = y + BAR_HEIGHT / 2;
    for (const side of [-1, 1]) {
        const addPart = (
            finish: VehicleFinish,
            [from, to]: Range,
            [bottom, upper]: Range,
            margin: number = 0,
        ): void =>
            addBox(surface, finish, [
                [x - half - margin, bottom, side > 0 ? from : -to],
                [x + half + margin, upper, side > 0 ? to : -from],
            ]);
        addPart(RED_LENS, [inner, outer], [low, high]);
        if (isDivided) {
            addPart(headlight, [inner - 0.018, inner], [low, high]);
        }
        if (level > 0) continue;

        addPart(
            chrome,
            [isDivided ? inner - 0.02 : 0, outer + 0.003],
            [low - 0.007, low + 0.004],
            0.003,
        );
        // A bridge divides the lenses.
        addPart(
            glossBlack,
            [(inner + outer) / 2 - 0.003, (inner + outer) / 2 + 0.003],
            [low, high + 0.001],
            0.001,
        );
    }
    if (isDivided) return;

    addBox(surface, headlight, [
        [x - half, low, -inner],
        [x + half, high, inner],
    ]);
}

/** Adds the deep chrome bumper with its horns and warning stripes. */
function addBumper(
    surface: SurfaceBuilder,
    { halfWidth, length, nose }: FireTruckLayout,
    level: DetailLevel,
): void {
    const { chrome, glossBlack, headlight } = VEHICLE_FINISHES;
    const front: number = length / 2 - 0.004;
    const low: number = 0.056;
    const high: number = 0.118;
    const half: number = halfWidth - 0.004;
    addBox(surface, chrome, [
        [nose - 0.03, low, -half],
        [front, high, half],
    ]);
    if (level === 2) return;

    const panel: Panel = (along, y, offset) => [front + offset, y, -along];
    addHazardStripes(surface, panel, half - 0.004, [low + 0.006, high - 0.006]);
    if (level === 1) return;

    for (const side of [-1, 1]) {
        addRectangle(
            surface,
            glossBlack,
            panel,
            [side * 0.075 - 0.02, side * 0.075 + 0.02],
            [low + 0.014, high - 0.014],
            LAYER + 0.0006,
        );
        addRectangle(
            surface,
            headlight,
            panel,
            [side * 0.075 - 0.016, side * 0.075 + 0.016],
            [low + 0.019, high - 0.019],
            TOP_LAYER,
        );
        // Air horns lie on the bumper.
        addBeam(
            surface,
            chrome,
            [nose + 0.004, high + 0.008, side * 0.13],
            [front - 0.004, high + 0.008, side * 0.13],
            [0.014, 0.014],
        );
    }
}

/** Adds the warning stripes, the step, and the lights of the rear. */
function addRear(
    surface: SurfaceBuilder,
    { halfWidth, length, rear, top }: FireTruckLayout,
    level: DetailLevel,
): void {
    const { chrome, glossBlack } = VEHICLE_FINISHES;
    const panel: Panel = (along, y, offset) => [rear - offset, y, along];
    addHazardStripes(
        surface,
        panel,
        halfWidth - 0.012,
        [0.19, top - 0.03],
        level === 2 ? 1 : 4,
    );
    for (const side of [-1, 1]) {
        const z: number = side * (halfWidth - 0.022);
        addBox(surface, RED_LENS, [
            [rear + 0.008, top, z - 0.014],
            [rear + 0.036, top + 0.034, z + 0.014],
        ]);
    }
    if (level === 2) return;

    addBox(surface, chrome, [
        [0.002 - length / 2, 0.066, 0.012 - halfWidth],
        [rear + 0.01, 0.084, halfWidth - 0.012],
    ]);
    if (level === 1) return;

    // The door of the rear compartment.
    addRectangle(
        surface,
        glossBlack,
        panel,
        [-0.07, 0.07],
        [0.196, top - 0.05],
        TOP_LAYER,
    );
    addRectangle(
        surface,
        chrome,
        panel,
        [-0.066, 0.066],
        [0.2, top - 0.054],
        TOP_LAYER + 0.0008,
    );
    addRectangle(
        surface,
        glossBlack,
        panel,
        [-0.02, 0.02],
        [0.21, 0.216],
        TOP_LAYER + 0.0016,
    );
}
