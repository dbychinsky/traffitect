import type { DetailLevel } from '#/scene/lod/detailLevels';
import {
    LAYER,
    TOP_LAYER,
    addFrame,
    addRectangle,
    type Panel,
    type Range,
} from '#/scene/vehicles/models/emergencyLivery';
import {
    RED_LENS,
    type FireTruckLayout,
} from '#/scene/vehicles/models/fireTruckLivery';
import {
    VEHICLE_FINISHES,
    type VehicleFinish,
} from '#/scene/vehicles/models/vehicleBodyFinishes';
import {
    getSteps,
    type SurfaceBuilder,
} from '#/scene/vehicles/models/vehicleBodySurface';
import {
    addBeam,
    addBox,
    addPanelDisc,
} from '#/scene/vehicles/models/vehicleSolids';
import { sceneColors } from '#/shared/theme/colors';

const HOSE: VehicleFinish = { color: sceneColors.fireTruckHose, gloss: 0 };
const STEEL: VehicleFinish = { color: sceneColors.serviceMetal, gloss: 0.5 };

/** Length of the panel with the pump controls behind the cab. */
const PUMP_LENGTH: number = 0.13;
/** Heights of the roller shutters above the stripes. */
const SHUTTERS: Range = [0.226, 0.378];
/** Upper shares of the shutter positions between the pump and the tail. */
const SHUTTER_EDGES: readonly number[] = [0.02, 0.34, 0.66, 0.98];
const RAIL_HEIGHT: number = 0.024;
const RAIL_WIDTH: number = 0.014;
const HOSE_COUNT: number = 5;

/** Adds the pump, the lockers, and the hoses of an ordinary fire engine. */
export function addPumperBody(
    surface: SurfaceBuilder,
    layout: FireTruckLayout,
    level: DetailLevel,
): void {
    const { front, getSidePanel, getSideRange, rear } = layout;
    const { glossBlack } = VEHICLE_FINISHES;
    const pumpRear: number = front - PUMP_LENGTH;
    for (const side of [-1, 1]) {
        const panel: Panel = getSidePanel(side);
        addRectangle(
            surface,
            STEEL,
            panel,
            getSideRange(side, pumpRear, front - 0.004),
            [0.17, SHUTTERS[1]],
            LAYER,
        );
        const edges: readonly number[] = SHUTTER_EDGES.map(
            (share) => pumpRear + (rear - pumpRear) * share,
        );
        edges.slice(1).forEach((from, index) => {
            const range: Range = getSideRange(
                side,
                from + 0.007,
                edges[index] - 0.007,
            );
            addRectangle(surface, STEEL, panel, range, SHUTTERS, LAYER);
            if (level > 0) return;

            addFrame(surface, glossBlack, panel, range, SHUTTERS);
            addShutterDetails(surface, panel, range);
        });
        if (level === 0) {
            addPumpDetails(surface, panel, side * (front - PUMP_LENGTH / 2));
        }
    }
    addHoseBed(surface, layout, level);
}

/** Adds the slats and the handle of a roller shutter. */
function addShutterDetails(
    surface: SurfaceBuilder,
    panel: Panel,
    range: Range,
): void {
    const { chrome, lampHousing } = VEHICLE_FINISHES;
    const [low, high] = SHUTTERS;
    for (const y of getSteps(low, high, 9).slice(1, -1)) {
        addRectangle(
            surface,
            lampHousing,
            panel,
            range,
            [y - 0.0008, y + 0.0008],
            LAYER + 0.0004,
        );
    }
    addRectangle(
        surface,
        chrome,
        panel,
        [range[0] + 0.01, range[1] - 0.01],
        [low + 0.005, low + 0.012],
        TOP_LAYER,
    );
}

/** Adds gauges and hose connections. */
function addPumpDetails(
    surface: SurfaceBuilder,
    panel: Panel,
    middle: number,
): void {
    const { chrome, glossBlack, plate } = VEHICLE_FINISHES;
    addRectangle(
        surface,
        glossBlack,
        panel,
        [middle - 0.05, middle + 0.05],
        [0.31, 0.366],
        LAYER + 0.0006,
    );
    for (const along of [-0.034, 0, 0.034]) {
        addPanelDisc(
            surface,
            plate,
            panel,
            [middle + along, 0.338],
            0.013,
            TOP_LAYER,
        );
    }
    for (const [along, y, radius] of [
        [-0.03, 0.27, 0.016],
        [0.03, 0.27, 0.016],
        [0, 0.232, 0.024],
    ] as const) {
        addPanelDisc(
            surface,
            chrome,
            panel,
            [middle + along, y],
            radius,
            TOP_LAYER,
        );
        addPanelDisc(
            surface,
            glossBlack,
            panel,
            [middle + along, y],
            radius * 0.62,
            TOP_LAYER + 0.0008,
        );
    }
}

/** Adds the open bed with folded hoses, its rails, and the water cannon. */
function addHoseBed(
    surface: SurfaceBuilder,
    { front, halfWidth, rear, top }: FireTruckLayout,
    level: DetailLevel,
): void {
    const { chrome, glossBlack, plastic } = VEHICLE_FINISHES;
    const roof: Panel = (along, y, offset) => [y, top + offset, along];
    const bedFront: number = front - PUMP_LENGTH - 0.02;
    const bedRear: number = rear + 0.05;
    const inner: number = halfWidth - RAIL_WIDTH - 0.02;
    addRectangle(
        surface,
        level === 2 ? HOSE : plastic,
        roof,
        [-inner, inner],
        [bedRear, bedFront],
    );
    if (level === 2) return;

    const pitch: number = (inner * 2) / HOSE_COUNT;
    for (let index: number = 0; index < HOSE_COUNT; index += 1) {
        const z: number = (index + 0.5) * pitch - inner;
        addBeam(
            surface,
            HOSE,
            [bedRear + 0.01, top + 0.008, z],
            [bedFront - 0.02, top + 0.008, z],
            [0.014, pitch * 0.72],
        );
    }
    for (const side of [-1, 1]) {
        const z: number = side * (halfWidth - RAIL_WIDTH / 2 - 0.002);
        addBeam(
            surface,
            chrome,
            [rear + 0.045, top + RAIL_HEIGHT / 2, z],
            [front - 0.01, top + RAIL_HEIGHT / 2, z],
            [RAIL_HEIGHT, RAIL_WIDTH],
        );
    }
    if (level === 1) return;

    // The water cannon stands above the pump.
    const x: number = front - PUMP_LENGTH / 2;
    addBox(surface, glossBlack, [
        [x - 0.026, top, -0.026],
        [x + 0.026, top + 0.016, 0.026],
    ]);
    addBeam(
        surface,
        RED_LENS,
        [x - 0.02, top + 0.024, 0],
        [x + 0.032, top + 0.046, 0],
        [0.02, 0.02],
    );
    addBeam(
        surface,
        chrome,
        [x + 0.032, top + 0.046, 0],
        [x + 0.06, top + 0.058, 0],
        [0.013, 0.013],
    );
}
