import type { BufferGeometry } from 'three';
import {
    assembleModel,
    block,
    box,
    hull,
    wheels,
} from '#/scene/models/modelParts';
import { sceneColors, vehiclePaintColors } from '#/shared/theme/colors';
import type {
    VehicleTypeDefinition,
    VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';

/** Height of the road below the origin of a pooled vehicle model. */
export const VEHICLE_GROUND_Y: number = -0.12;
/** Height of the headlights and tail lights relative to the model origin. */
export const VEHICLE_LIGHT_Y: number = -0.045;

const BODY_TOP_Y: number = -0.012;
const GLASS_TOP_Y: number = 0.054;
const ROOF_TOP_Y: number = 0.082;
const WHEEL_RADIUS: number = 0.052;

/** Lengthwise layout of the cabin as shares of the vehicle length. */
interface CabinLayout {
    readonly bottomFront: number;
    readonly bottomRear: number;
    readonly pillar: number;
    readonly topFront: number;
    readonly topRear: number;
}

const CABINS: Readonly<Record<VehicleTypeId, CabinLayout>> = {
    // The cabin of a hatchback reaches its tail.
    hatchback: {
        bottomFront: 0.2,
        bottomRear: -0.455,
        pillar: -0.12,
        topFront: 0.05,
        topRear: -0.375,
    },
    // A sedan has a boot behind a shorter cabin.
    sedan: {
        bottomFront: 0.17,
        bottomRear: -0.31,
        pillar: -0.07,
        topFront: 0.04,
        topRear: -0.19,
    },
};

/**
 * Creates the body of one vehicle type in every paint colour.
 *
 * The parts of one body form a single geometry, so a vehicle needs one draw
 * call.
 */
export function createVehicleBodyGeometries(
    definition: VehicleTypeDefinition,
): readonly BufferGeometry[] {
    return vehiclePaintColors.map((paint) =>
        assembleModel(createBodyParts(definition, paint)),
    );
}

function createBodyParts(
    { id, length, width }: VehicleTypeDefinition,
    paint: string,
): readonly BufferGeometry[] {
    const cabin: CabinLayout = CABINS[id];
    const bodyWidth: number = width * 0.92;
    const isSedan: boolean = id === 'sedan';

    return [
        ...wheels(
            { hub: sceneColors.vehicleHub, tyre: sceneColors.vehicleTyre },
            [-length * 0.29, length * 0.3],
            WHEEL_RADIUS,
            width * 0.96,
            VEHICLE_GROUND_Y,
        ),
        block(
            sceneColors.serviceVehicleDark,
            [length * 0.97, 0.03, bodyWidth * 0.94],
            [0, -0.082, 0],
        ),
        hull(
            paint,
            {
                maxX: length * 0.475,
                minX: -length * 0.475,
                width: bodyWidth,
                y: -0.078,
            },
            {
                maxX: length * 0.455,
                minX: -length * 0.465,
                width: bodyWidth * 0.95,
                y: BODY_TOP_Y,
            },
        ),
        // The raised bonnet, and the boot of a sedan, catch the light.
        hull(
            paint,
            {
                maxX: length * 0.42,
                minX: length * 0.1,
                width: bodyWidth * 0.8,
                y: BODY_TOP_Y - 0.01,
            },
            {
                maxX: length * 0.38,
                minX: length * 0.1,
                width: bodyWidth * 0.72,
                y: BODY_TOP_Y + 0.01,
            },
        ),
        ...(isSedan
            ? [
                  hull(
                      paint,
                      {
                          maxX: -length * 0.2,
                          minX: -length * 0.455,
                          width: bodyWidth * 0.86,
                          y: BODY_TOP_Y - 0.01,
                      },
                      {
                          maxX: -length * 0.2,
                          minX: -length * 0.44,
                          width: bodyWidth * 0.78,
                          y: BODY_TOP_Y + 0.014,
                      },
                  ),
              ]
            : []),
        hull(
            sceneColors.vehicleGlass,
            {
                maxX: length * cabin.bottomFront,
                minX: length * cabin.bottomRear,
                width: bodyWidth * 0.9,
                y: BODY_TOP_Y - 0.01,
            },
            {
                maxX: length * cabin.topFront,
                minX: length * cabin.topRear,
                width: bodyWidth * 0.74,
                y: GLASS_TOP_Y,
            },
        ),
        // The middle pillar follows the slope of the side windows.
        hull(
            paint,
            {
                maxX: length * cabin.pillar + 0.016,
                minX: length * cabin.pillar - 0.016,
                width: bodyWidth * 0.915,
                y: BODY_TOP_Y - 0.01,
            },
            {
                maxX: length * cabin.pillar + 0.012,
                minX: length * cabin.pillar - 0.012,
                width: bodyWidth * 0.76,
                y: GLASS_TOP_Y,
            },
            0.003,
        ),
        hull(
            paint,
            {
                maxX: length * cabin.topFront + 0.012,
                minX: length * cabin.topRear - 0.012,
                width: bodyWidth * 0.78,
                y: GLASS_TOP_Y - 0.008,
            },
            {
                maxX: length * cabin.topFront - 0.008,
                minX: length * cabin.topRear + 0.004,
                width: bodyWidth * 0.68,
                y: ROOF_TOP_Y,
            },
        ),
        ...[-1, 1].flatMap((side) => [
            box(
                sceneColors.vehicleFront,
                [0.018, 0.028, width * 0.2],
                [length * 0.468, VEHICLE_LIGHT_Y, side * width * 0.31],
            ),
            box(
                sceneColors.vehicleRear,
                [0.018, 0.028, width * 0.2],
                [-length * 0.47, VEHICLE_LIGHT_Y, side * width * 0.31],
            ),
            box(
                paint,
                [0.022, 0.02, 0.022],
                [
                    length * cabin.bottomFront - 0.03,
                    0.004,
                    side * width * 0.455,
                ],
            ),
        ]),
    ];
}
