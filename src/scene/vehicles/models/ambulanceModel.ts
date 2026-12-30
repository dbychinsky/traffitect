import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import {
    LAYER,
    TOP_LAYER,
    addFrame,
    addRectangle,
    addStroke,
    addText,
    createGlow,
    createLens,
    placeOnGround,
    type BeaconGeometries,
    type Panel,
    type Range,
} from '#/scene/vehicles/models/emergencyLivery';
import {
    VEHICLE_FINISHES,
    type VehicleFinish,
} from '#/scene/vehicles/models/vehicleBodyFinishes';
import {
    VEHICLE_GROUND_Y,
    createVehicleBodyGeometry,
    createVehicleBodyShell,
    type VehicleBodySize,
} from '#/scene/vehicles/models/vehicleBodyGeometry';
import type {
    VehicleBodyShell,
    VehicleDetailLevel,
} from '#/scene/vehicles/models/vehicleBodyShell';
import { AMBULANCE_BODY_STYLE } from '#/scene/vehicles/models/vehicleBodyStyles';
import {
    addPatch,
    createSurfaceBuilder,
    getSteps,
    type SurfaceBuilder,
    type SurfacePoint,
} from '#/scene/vehicles/models/vehicleBodySurface';
import { sceneColors } from '#/shared/theme/colors';

const SIZE: VehicleBodySize = { length: 0.92, width: 0.37 };
const BODY_LEVELS: Readonly<Record<DetailLevel, VehicleDetailLevel>> = {
    0: 'near',
    1: 'far',
    2: 'minimal',
};

const STRIPE: VehicleFinish = {
    color: sceneColors.ambulanceStripe,
    gloss: 0.4,
};
const EMBLEM: VehicleFinish = {
    color: sceneColors.ambulanceEmblem,
    gloss: 0.2,
};
const RED_LENS: VehicleFinish = { color: sceneColors.roadSignRed, gloss: 0.6 };

/** Heights of the stripe on the box. */
const STRIPE_RANGE: Range = [0.228, 0.254];
/** Creates the body for the instanced vehicles of the traffic. */
export function createAmbulanceBodyGeometry(
    level: DetailLevel,
): BufferGeometry {
    const shell: VehicleBodyShell = createVehicleBodyShell(
        AMBULANCE_BODY_STYLE,
        SIZE,
    );
    const livery: SurfaceBuilder = createSurfaceBuilder();
    addLivery(livery, shell, level);

    return mergeGeometries([
        createVehicleBodyGeometry(
            AMBULANCE_BODY_STYLE,
            SIZE,
            BODY_LEVELS[level],
        ),
        livery.build().translate(0, VEHICLE_GROUND_Y, 0),
    ]);
}

const RED_LIGHT: string = sceneColors.vehicleBrakeLight;
const WHITE_LIGHT: string = sceneColors.vehicleHeadlightFlash;
const GLOW_RADIUS: number = 0.26;
/**
 * Creates the lit beacons. Their lenses rise above the roof, and a soft glow
 * keeps them visible from above and from far away.
 */
export function createAmbulanceBeaconGeometries(): BeaconGeometries {
    const { cargoBox } = AMBULANCE_BODY_STYLE;
    const front: number = cargoBox.front * SIZE.length;
    const rear: number = cargoBox.rear * SIZE.length;
    const edge: number = SIZE.width / 2;
    const { top } = cargoBox;
    const createSide = (side: number): BufferGeometry =>
        placeOnGround([
            createLens(
                RED_LIGHT,
                [0.02, 0.034, 0.12],
                [front, top - 0.012, side * 0.11],
            ),
            ...[front - 0.045, rear + 0.045].map((x) =>
                createLens(
                    RED_LIGHT,
                    [0.04, 0.034, 0.016],
                    [x, top - 0.012, side * (edge - 0.0085)],
                ),
            ),
            createLens(
                RED_LIGHT,
                [0.016, 0.034, 0.04],
                [rear, top - 0.012, side * (edge - 0.03)],
            ),
            createGlow(
                RED_LIGHT,
                [front - 0.02, top + 0.03, side * 0.13],
                GLOW_RADIUS,
            ),
            createGlow(
                RED_LIGHT,
                [rear + 0.05, top + 0.03, side * 0.13],
                GLOW_RADIUS * 0.8,
            ),
        ]);

    return {
        left: createSide(-1),
        right: createSide(1),
        white: placeOnGround([
            createLens(
                WHITE_LIGHT,
                [0.024, 0.036, 0.05],
                [front, top - 0.012, 0],
            ),
            createGlow(WHITE_LIGHT, [front, top + 0.034, 0], GLOW_RADIUS * 0.7),
        ]),
    };
}

/** Adds everything that turns the plain box body into an ambulance. */
function addLivery(
    surface: SurfaceBuilder,
    shell: VehicleBodyShell,
    level: DetailLevel,
): void {
    const { cargoBox } = AMBULANCE_BODY_STYLE;
    const { chrome, glass, glossBlack, seam } = VEHICLE_FINISHES;
    const { halfWidth, length } = shell;
    const front: number = cargoBox.front * length;
    const rear: number = cargoBox.rear * length;
    const { bottom, top } = cargoBox;
    const back: Panel = (along, y, offset) => [rear - offset, y, along];

    for (const side of [-1, 1]) {
        const panel: Panel = (along, y, offset) => [
            along * side,
            y,
            side * (halfWidth + offset),
        ];
        /** Orders two lengthwise positions for a viewer of this side. */
        const range = (from: number, to: number): Range =>
            side > 0 ? [from, to] : [-to, -from];
        addRectangle(surface, STRIPE, panel, range(rear, front), STRIPE_RANGE);
        addStar(
            surface,
            EMBLEM,
            panel,
            [side * (rear + 0.06), 0.303],
            0.033,
            LAYER,
        );
        if (level === 2) continue;

        addRectangle(
            surface,
            glass,
            panel,
            range(0.002, 0.052),
            [0.275, 0.335],
            TOP_LAYER,
        );
        for (const x of [rear + 0.045, -0.02, front - 0.045]) {
            addLight(surface, panel, side * x, top - 0.026, chrome);
        }
        if (level === 1) continue;

        addFrame(
            surface,
            glossBlack,
            panel,
            range(-0.002, 0.056),
            [0.271, 0.339],
        );
        // The side door and the lockers for equipment.
        for (const [from, to, high] of [
            [rear + 0.012, rear + 0.108, top - 0.05],
            [-0.03, 0.062, top - 0.045],
            [0.068, front - 0.008, 0.3],
        ] as const) {
            addFrame(surface, seam, panel, range(from, to), [
                bottom + 0.012,
                high,
            ]);
            addRectangle(
                surface,
                glossBlack,
                panel,
                range(from + 0.008, from + 0.014),
                [0.196, 0.216],
                TOP_LAYER,
            );
        }
        addText(surface, EMBLEM, panel, 'AMBULANCE', [side * -0.17, 0.19]);
    }

    addCabStripe(surface, shell);
    addRectangle(surface, STRIPE, back, [-halfWidth, halfWidth], STRIPE_RANGE);
    addRoofStar(surface, (front + rear) / 2, top);
    addLightBar(surface, front, top, halfWidth, level);
    if (level === 2) return;

    for (const side of [-1, 1]) {
        const middle: number = side * halfWidth * 0.48;
        addRectangle(
            surface,
            glass,
            back,
            [middle - 0.045, middle + 0.045],
            [0.28, 0.345],
            TOP_LAYER,
        );
        addLight(surface, back, side * (halfWidth - 0.03), top - 0.026, chrome);
        if (level === 1) continue;

        addFrame(
            surface,
            glossBlack,
            back,
            [middle - 0.049, middle + 0.049],
            [0.276, 0.349],
        );
        addFrame(
            surface,
            seam,
            back,
            side > 0 ? [0.002, halfWidth - 0.014] : [0.014 - halfWidth, -0.002],
            [bottom + 0.012, top - 0.05],
        );
        addStar(surface, EMBLEM, back, [middle, 0.198], 0.02, LAYER);
    }
}

/** Continues the stripe over the door and the wing down to the lamps. */
function addCabStripe(
    surface: SurfaceBuilder,
    { length, side }: VehicleBodyShell,
): void {
    const { cargoBox } = AMBULANCE_BODY_STYLE;
    const from: number = cargoBox.front * length;
    const to: number = 0.43 * length;
    const middle = (x: number): number =>
        0.182 - (0.034 * (x - from)) / (to - from);
    addPatch(surface, side, {
        finish: STRIPE,
        high: (x) => middle(x) + 0.011,
        low: (x) => middle(x) - 0.011,
        offset: 0.0024,
        rows: 2,
        stations: getSteps(from, to, 12),
    });
}

/** Adds the row of flashing lights above the cab. */
function addLightBar(
    surface: SurfaceBuilder,
    front: number,
    top: number,
    halfWidth: number,
    level: DetailLevel,
): void {
    const { chrome, glossBlack, headlight } = VEHICLE_FINISHES;
    const panel: Panel = (along, y, offset) => [front + offset, y, -along];
    addRectangle(
        surface,
        level === 2 ? RED_LENS : glossBlack,
        panel,
        [-halfWidth * 0.94, halfWidth * 0.94],
        [top - 0.042, top - 0.01],
    );
    if (level === 2) return;

    const count: number = 7;
    const pitch: number = (halfWidth * 1.84) / count;
    for (let index: number = 0; index < count; index += 1) {
        const middle: number = (index - (count - 1) / 2) * pitch;
        const isWhite: boolean = index === (count - 1) / 2;
        const lens: Range = [middle - pitch * 0.38, middle + pitch * 0.38];
        if (level === 0) {
            addRectangle(
                surface,
                chrome,
                panel,
                [lens[0] - 0.002, lens[1] + 0.002],
                [top - 0.039, top - 0.013],
                TOP_LAYER,
            );
        }
        addRectangle(
            surface,
            isWhite ? headlight : RED_LENS,
            panel,
            lens,
            [top - 0.036, top - 0.016],
            TOP_LAYER + 0.0012,
        );
    }
}

/** Adds a warning light in a chrome frame. */
function addLight(
    surface: SurfaceBuilder,
    panel: Panel,
    along: number,
    y: number,
    frame: VehicleFinish,
): void {
    addRectangle(
        surface,
        frame,
        panel,
        [along - 0.018, along + 0.018],
        [y - 0.012, y + 0.012],
        LAYER,
    );
    addRectangle(
        surface,
        RED_LENS,
        panel,
        [along - 0.0145, along + 0.0145],
        [y - 0.0085, y + 0.0085],
        TOP_LAYER,
    );
}

/** Adds the large star on the roof, where the camera sees it. */
function addRoofStar(surface: SurfaceBuilder, x: number, top: number): void {
    const roof: Panel = (along, y, offset) => [x - y, top + offset, -along];
    addStar(surface, EMBLEM, roof, [0, 0], 0.1, LAYER);
}

/** Adds the six-pointed star of the medical service. */
function addStar(
    surface: SurfaceBuilder,
    finish: VehicleFinish,
    panel: Panel,
    [along, y]: SurfacePoint,
    radius: number,
    offset: number,
): void {
    for (let index: number = 0; index < 3; index += 1) {
        const angle: number = Math.PI / 2 + (index * Math.PI) / 3;
        const reach: SurfacePoint = [
            Math.cos(angle) * radius,
            Math.sin(angle) * radius,
        ];
        addStroke(
            surface,
            finish,
            panel,
            [along - reach[0], y - reach[1]],
            [along + reach[0], y + reach[1]],
            radius * 0.52,
            // Bars at one height would flicker where they cross.
            offset + index * 0.0003,
        );
    }
}
