import type { VehicleTypeId } from '#/traffic/vehicles/vehicleTypes';

/** Names the visual body styles of ordinary vehicles. */
export type VehicleBodyStyleId = 'crossover' | 'hatchback' | 'sedan' | 'van';

/** Names the surface between one body section and the next one. */
export type BodySurface = 'glass' | 'paint' | 'pillar';

/**
 * Describes one cross-section of a body.
 *
 * Lengthwise positions are shares of the vehicle length. Widths are shares of
 * the body width. Heights are measured from the road.
 */
export interface BodySection {
    /** Height of the shoulder line, where the side windows begin. */
    readonly belt: number;
    /** Surface of the side above the shoulder, up to the next section. */
    readonly side?: BodySurface;
    /** Height of the bonnet, the roof, or the boot. */
    readonly top: number;
    /** Surface of the upper face, up to the next section. */
    readonly upper?: BodySurface;
    /** Width of the upper face. */
    readonly upperWidth: number;
    readonly width: number;
    readonly x: number;
}

/** Lengthwise positions of the door edges as shares of the vehicle length. */
export interface VehicleDoors {
    /** Edges from the front to the rear. */
    readonly edges: readonly number[];
    /** Positions of the door handles. */
    readonly handles: readonly number[];
}

/** Describes one body style of an ordinary vehicle. */
export interface VehicleBodyStyle {
    readonly axles: readonly [front: number, rear: number];
    readonly doors: VehicleDoors;
    /** Whether dark cladding protects the sills and the wheel arches. */
    readonly hasCladding: boolean;
    readonly id: VehicleBodyStyleId;
    /** Position of the door mirrors. */
    readonly mirror: { readonly x: number; readonly y: number };
    /** Cross-sections from the nose to the tail. */
    readonly sections: readonly BodySection[];
    readonly sill: number;
    readonly wheelRadius: number;
}

const HATCHBACK: VehicleBodyStyle = {
    axles: [0.31, -0.3],
    doors: { edges: [0.19, -0.083, -0.268], handles: [-0.045, -0.225] },
    hasCladding: false,
    id: 'hatchback',
    mirror: { x: 0.182, y: 0.148 },
    sections: [
        ...createNose(0.097, 0.125, 0.39),
        ...createCabin([
            [0.25, 0.131, 0.143, 0.87, 'paint', 'glass'],
            [0.208, 0.132, 0.162, 0.845, 'glass', 'glass'],
            [0.08, 0.134, 0.214, 0.78, 'glass'],
            [0.015, 0.135, 0.225, 0.78, 'glass'],
            [-0.07, 0.136, 0.229, 0.78, 'pillar'],
            [-0.095, 0.136, 0.229, 0.78, 'glass'],
            [-0.29, 0.14, 0.222, 0.77],
            [-0.385, 0.142, 0.21, 0.75, 'paint', 'glass'],
        ]),
        ...createTail(0.112, 0.138, -0.455),
    ],
    sill: 0.03,
    wheelRadius: 0.049,
};

const CROSSOVER: VehicleBodyStyle = {
    axles: [0.305, -0.3],
    doors: { edges: [0.18, -0.078, -0.27], handles: [-0.04, -0.225] },
    hasCladding: true,
    id: 'crossover',
    mirror: { x: 0.17, y: 0.164 },
    sections: [
        ...createNose(0.115, 0.142, 0.39),
        ...createCabin([
            [0.24, 0.147, 0.159, 0.88, 'paint', 'glass'],
            [0.2, 0.148, 0.178, 0.855, 'glass', 'glass'],
            [0.085, 0.149, 0.232, 0.8, 'glass'],
            [0.02, 0.15, 0.242, 0.81, 'glass'],
            [-0.065, 0.15, 0.246, 0.81, 'pillar'],
            [-0.09, 0.15, 0.246, 0.81, 'glass'],
            [-0.32, 0.153, 0.24, 0.8],
            [-0.415, 0.155, 0.229, 0.78, 'paint', 'glass'],
        ]),
        ...createTail(0.128, 0.152, -0.458),
    ],
    sill: 0.042,
    wheelRadius: 0.056,
};

const SEDAN: VehicleBodyStyle = {
    axles: [0.315, -0.29],
    doors: { edges: [0.155, -0.081, -0.25], handles: [-0.045, -0.21] },
    hasCladding: false,
    id: 'sedan',
    mirror: { x: 0.145, y: 0.142 },
    sections: [
        ...createNose(0.094, 0.123, 0.39),
        ...createCabin([
            [0.205, 0.128, 0.139, 0.87, 'paint', 'glass'],
            [0.165, 0.129, 0.153, 0.84, 'glass', 'glass'],
            [0.045, 0.13, 0.194, 0.75, 'glass'],
            [-0.015, 0.131, 0.202, 0.75, 'glass'],
            [-0.07, 0.132, 0.204, 0.75, 'pillar'],
            [-0.092, 0.132, 0.204, 0.75, 'glass'],
            [-0.19, 0.134, 0.196, 0.74, 'glass', 'glass'],
            [-0.265, 0.135, 0.175, 0.77, 'paint', 'glass'],
            [-0.365, 0.137, 0.147, 0.82],
        ]),
        ...createTail(0.114, 0.137, -0.445),
    ],
    sill: 0.029,
    wheelRadius: 0.05,
};

const VAN: VehicleBodyStyle = {
    axles: [0.33, -0.285],
    doors: { edges: [0.245, 0.125, -0.11], handles: [0.15, 0.095] },
    hasCladding: true,
    id: 'van',
    mirror: { x: 0.285, y: 0.176 },
    sections: [
        ...createNose(0.122, 0.148, 0.42),
        ...createCabin([
            [0.375, 0.152, 0.165, 0.88, 'paint', 'glass'],
            [0.335, 0.153, 0.191, 0.865, 'glass', 'glass'],
            [0.21, 0.155, 0.268, 0.82, 'glass'],
            [0.135, 0.156, 0.284, 0.83],
            [0.02, 0.156, 0.29, 0.84],
            [-0.36, 0.156, 0.29, 0.84],
            [-0.445, 0.156, 0.281, 0.82, 'paint', 'glass'],
        ]),
        ...createTail(0.138, 0.154, -0.462),
    ],
    sill: 0.034,
    wheelRadius: 0.051,
};

/**
 * Contains the body styles that share the footprint of each vehicle type.
 *
 * The simulation knows only the type. The style is decoration.
 */
export const VEHICLE_BODY_STYLES: Readonly<
    Record<VehicleTypeId, readonly VehicleBodyStyle[]>
> = { hatchback: [HATCHBACK, CROSSOVER], sedan: [SEDAN, VAN] };

type CabinRow = readonly [
    x: number,
    belt: number,
    top: number,
    upperWidth: number,
    side?: BodySurface,
    upper?: BodySurface,
];

function createCabin(rows: readonly CabinRow[]): readonly BodySection[] {
    return rows.map(([x, belt, top, upperWidth, side, upper]) => ({
        belt,
        side,
        top,
        upper,
        upperWidth,
        width: 1,
        x,
    }));
}

/** Creates a nose that is rounded in plan and rises towards the wheels. */
function createNose(
    low: number,
    high: number,
    rearX: number,
): readonly BodySection[] {
    return createRoundedEnd(low, high, 0.475, rearX);
}

/** Creates a rounded tail below the rear window or the boot lid. */
function createTail(
    low: number,
    high: number,
    frontX: number,
): readonly BodySection[] {
    return [...createRoundedEnd(low, high, -0.475, frontX)].reverse();
}

/** Number of sections that round the nose or the tail in plan. */
export const END_SECTION_COUNT: number = 6;

/** Creates sections from the outer end of a body towards its middle. */
function createRoundedEnd(
    low: number,
    high: number,
    outerX: number,
    innerX: number,
): readonly BodySection[] {
    const innerWidth: number = outerX > 0 ? 1 : 0.97;

    return (
        [
            [0, 0, 0.66],
            [0.07, 0.24, 0.79],
            [0.18, 0.5, 0.88],
            [0.38, 0.74, 0.945],
            [0.65, 0.9, 0.98],
            [1, 1, 1],
        ] as const
    ).map(([distance, rise, width]) => {
        const belt: number = low + (high - low) * rise;

        return {
            belt,
            top: belt + 0.005 + rise * 0.006,
            upperWidth: width * innerWidth * 0.85,
            width: width * innerWidth,
            x: outerX + (innerX - outerX) * distance,
        };
    });
}
