import type { Vector3Tuple } from 'three';
import {
    LAYER,
    addRectangle,
    type Panel,
    type Range,
} from '#/scene/vehicles/models/emergencyLivery';
import type { VehicleFinish } from '#/scene/vehicles/models/vehicleBodyFinishes';
import { createVehicleBodyShell } from '#/scene/vehicles/models/vehicleBodyGeometry';
import type { VehicleBodyShell } from '#/scene/vehicles/models/vehicleBodyShell';
import {
    FIRE_TRUCK_BODY_STYLES,
    type FireTruckStyleId,
} from '#/scene/vehicles/models/vehicleBodyStyles';
import type {
    SurfaceBuilder,
    SurfacePoint,
} from '#/scene/vehicles/models/vehicleBodySurface';
import { sceneColors } from '#/shared/theme/colors';
import { VEHICLE_TYPES } from '#/traffic/vehicles/vehicleTypes';

/* Finishes, positions, and signs that both fire trucks share. */

export const GOLD: VehicleFinish = {
    color: sceneColors.fireTruckLettering,
    gloss: 0.5,
};
export const RED: VehicleFinish = {
    color: sceneColors.fireTruckRed,
    gloss: 0.5,
};
export const RED_LENS: VehicleFinish = {
    color: sceneColors.roadSignRed,
    gloss: 0.6,
};
export const WHITE: VehicleFinish = {
    color: sceneColors.policePanelWhite,
    gloss: 0.4,
};
const HAZARD: VehicleFinish = {
    color: sceneColors.fireTruckHazard,
    gloss: 0.3,
};

/** Contains the main positions of a truck in world units. */
export interface FireTruckLayout {
    /** Height at which the side windows of the cab begin. */
    readonly belt: number;
    /** Front of the windscreen. */
    readonly cabFront: number;
    /** Ends of the body behind the cab. */
    readonly front: number;
    readonly rear: number;
    /** Upper edge of this body. */
    readonly top: number;
    readonly halfWidth: number;
    readonly length: number;
    readonly nose: number;
    readonly shell: VehicleBodyShell;
    /** Returns the outside of the body on the left (-1) or the right (1). */
    readonly getSidePanel: (side: number) => Panel;
    /** Orders two lengthwise positions for a viewer of a side. */
    readonly getSideRange: (side: number, from: number, to: number) => Range;
}

export function createFireTruckLayout(id: FireTruckStyleId): FireTruckLayout {
    const style = FIRE_TRUCK_BODY_STYLES[id];
    const { cargoBox, sections } = style;
    const shell: VehicleBodyShell = createVehicleBodyShell(
        style,
        VEHICLE_TYPES[id],
    );
    const { halfWidth, length } = shell;
    const windscreen =
        sections.find(({ upper }) => upper === 'glass') ?? sections[0];

    return {
        belt: windscreen.belt,
        cabFront: windscreen.x * length,
        front: cargoBox.front * length,
        getSidePanel: (side) => (along, y, offset) => [
            along * side,
            y,
            side * (halfWidth + offset),
        ],
        getSideRange: (side, from, to) =>
            side > 0 ? [from, to] : [-to, -from],
        halfWidth,
        length,
        nose: sections[0].x * length,
        rear: cargoBox.rear * length,
        shell,
        top: cargoBox.top,
    };
}

/** Adds yellow and red stripes that fall from the middle to both sides. */
export function addHazardStripes(
    surface: SurfaceBuilder,
    panel: Panel,
    halfWidth: number,
    [low, high]: Range,
    stripeCount: number = 5,
): void {
    addRectangle(
        surface,
        HAZARD,
        panel,
        [-halfWidth, halfWidth],
        [low, high],
        LAYER - 0.0006,
    );
    const pitch: number = (halfWidth + high - low) / stripeCount;
    const area: readonly SurfacePoint[] = [
        [0, low],
        [halfWidth, low],
        [halfWidth, high],
        [0, high],
    ];
    for (let index: number = 0; index < stripeCount; index += 1) {
        const start: number = low + index * pitch;
        const stripe: readonly SurfacePoint[] = clip(
            clip(area, ([along, y]) => along + y - start),
            ([along, y]) => start + pitch / 2 - along - y,
        );
        if (stripe.length < 3) continue;

        const place = (side: number): Vector3Tuple[] =>
            stripe.map(([along, y]) => panel(along * side, y, LAYER));
        surface.addQuad(RED, place(1));
        surface.addQuad(RED, place(-1).reverse());
    }
}

/** Returns the part of a convex area at which a distance is not negative. */
function clip(
    area: readonly SurfacePoint[],
    getDistance: (point: SurfacePoint) => number,
): readonly SurfacePoint[] {
    return area.flatMap((point, index): readonly SurfacePoint[] => {
        const next: SurfacePoint = area[(index + 1) % area.length];
        const from: number = getDistance(point);
        const to: number = getDistance(next);
        const kept: readonly SurfacePoint[] = from >= 0 ? [point] : [];
        if (from * to >= 0) return kept;

        const share: number = from / (from - to);

        return [
            ...kept,
            [
                point[0] + (next[0] - point[0]) * share,
                point[1] + (next[1] - point[1]) * share,
            ],
        ];
    });
}
