import { sceneColors } from '#/shared/theme/colors';

/**
 * Describes how a surface of a vehicle looks.
 *
 * Every finish is stored in the vertices, so a complete vehicle needs only one
 * material and one draw call.
 */
export interface VehicleFinish {
    /** Colour, or a brightness of the body colour for a painted surface. */
    readonly color: string;
    /** Strength of the reflections, from matte (0) to glass (1). */
    readonly gloss: number;
    readonly isPainted?: boolean;
}

/** Contains the finishes of ordinary vehicles. */
export const VEHICLE_FINISHES = {
    amber: { color: sceneColors.vehicleAmberLens, gloss: 0.5 },
    chrome: { color: sceneColors.vehicleChrome, gloss: 0.7 },
    glass: { color: sceneColors.vehicleWindow, gloss: 1 },
    glossBlack: { color: sceneColors.vehicleGlossBlack, gloss: 0.45 },
    headlight: { color: sceneColors.vehicleFront, gloss: 0.3 },
    lampHousing: { color: sceneColors.vehicleLampHousing, gloss: 0.8 },
    paint: { color: '#ffffff', gloss: 0.36, isPainted: true },
    /** Marks pressed lines and panels in the colour of the body. */
    paintShade: { color: '#c9c9c9', gloss: 0.3, isPainted: true },
    plastic: { color: sceneColors.serviceVehicleDark, gloss: 0.1 },
    plate: { color: sceneColors.vehiclePlate, gloss: 0.1 },
    rearLamp: { color: sceneColors.vehicleRear, gloss: 0.6 },
    rearLampHousing: { color: sceneColors.vehicleRearHousing, gloss: 0.8 },
    rim: { color: sceneColors.vehicleHub, gloss: 0.45 },
    rubber: { color: sceneColors.vehicleTyre, gloss: 0 },
    /** Keeps a hint of the body colour, so light cars get soft seams. */
    seam: { color: sceneColors.vehicleSeam, gloss: 0, isPainted: true },
} as const satisfies Readonly<Record<string, VehicleFinish>>;
