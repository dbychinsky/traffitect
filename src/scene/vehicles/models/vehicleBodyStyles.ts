import type { VehicleTypeId } from '#/traffic/vehicles/vehicleTypes';

/** Names the visual body styles of ordinary vehicles. */
export type VehicleBodyStyleId =
    | 'ambulance'
    | 'bus'
    | 'classic-sedan'
    | 'coupe'
    | 'crossover'
    | 'fire-engine'
    | 'hatchback'
    | 'ladder-truck'
    | 'pickup'
    | 'police-sedan'
    | 'police-suv'
    | 'sedan'
    | 'truck'
    | 'van';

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

/** Describes the box of a truck. Lengths are shares of the vehicle length. */
export interface CargoBox {
    readonly bottom: number;
    readonly front: number;
    readonly rear: number;
    readonly top: number;
}

/** Describes one body style of an ordinary vehicle. */
export interface VehicleBodyStyle {
    /** Separate box behind the cab. */
    readonly cargoBox?: CargoBox;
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

/** A flat end has an upright edge; a round one is rounded in plan. */
type EndShape = 'flat' | 'round';

/** Distance from the outer end, rise, and width of the sections as shares. */
const END_SHAPES: Readonly<
    Record<
        EndShape,
        readonly (readonly [distance: number, rise: number, width: number])[]
    >
> = {
    flat: [
        [0, 0, 0.85],
        [0.07, 0.4, 0.91],
        [0.18, 0.66, 0.95],
        [0.38, 0.84, 0.98],
        [0.65, 0.95, 0.993],
        [1, 1, 1],
    ],
    round: [
        [0, 0, 0.66],
        [0.07, 0.24, 0.79],
        [0.18, 0.5, 0.88],
        [0.38, 0.74, 0.945],
        [0.65, 0.9, 0.98],
        [1, 1, 1],
    ],
};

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

const CLASSIC_SEDAN: VehicleBodyStyle = {
    axles: [0.315, -0.29],
    doors: { edges: [0.15, -0.081, -0.25], handles: [-0.045, -0.21] },
    hasCladding: false,
    id: 'classic-sedan',
    mirror: { x: 0.145, y: 0.144 },
    sections: [
        ...createNose(0.114, 0.13, 0.41, 'flat'),
        ...createCabin([
            [0.195, 0.132, 0.141, 0.91, 'paint', 'glass'],
            [0.165, 0.133, 0.154, 0.88, 'glass', 'glass'],
            [0.075, 0.134, 0.2, 0.8, 'glass'],
            [0.02, 0.134, 0.207, 0.81, 'glass'],
            [-0.07, 0.135, 0.209, 0.81, 'pillar'],
            [-0.092, 0.135, 0.209, 0.81, 'glass'],
            [-0.185, 0.135, 0.203, 0.81, 'glass', 'glass'],
            [-0.24, 0.135, 0.174, 0.84, 'paint', 'glass'],
            [-0.27, 0.135, 0.148, 0.89],
            [-0.42, 0.134, 0.144, 0.9],
        ]),
        ...createTail(0.122, 0.133, -0.445, 'flat'),
    ],
    sill: 0.03,
    wheelRadius: 0.05,
};

const PICKUP: VehicleBodyStyle = {
    axles: [0.32, -0.3],
    doors: { edges: [0.175, 0.03, -0.125], handles: [0.06, -0.09] },
    hasCladding: true,
    id: 'pickup',
    mirror: { x: 0.165, y: 0.18 },
    sections: [
        ...createNose(0.146, 0.16, 0.42, 'flat'),
        ...createCabin([
            [0.215, 0.164, 0.175, 0.9, 'paint', 'glass'],
            [0.185, 0.165, 0.193, 0.88, 'glass', 'glass'],
            [0.1, 0.166, 0.252, 0.81, 'glass'],
            [0.06, 0.166, 0.26, 0.82, 'glass'],
            [0.04, 0.166, 0.261, 0.82, 'pillar'],
            [0.02, 0.166, 0.261, 0.82, 'glass'],
            [-0.1, 0.166, 0.258, 0.82, 'paint', 'glass'],
            [-0.14, 0.166, 0.186, 0.86],
            [-0.155, 0.166, 0.173, 0.9],
            [-0.42, 0.166, 0.173, 0.9],
        ]),
        ...createTail(0.156, 0.166, -0.45, 'flat'),
    ],
    sill: 0.048,
    wheelRadius: 0.06,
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

const COUPE: VehicleBodyStyle = {
    axles: [0.32, -0.29],
    doors: { edges: [0.13, -0.14], handles: [-0.1] },
    hasCladding: false,
    id: 'coupe',
    mirror: { x: 0.115, y: 0.128 },
    sections: [
        ...createNose(0.078, 0.108, 0.39),
        ...createCabin([
            [0.17, 0.118, 0.127, 0.84, 'paint', 'glass'],
            [0.13, 0.119, 0.139, 0.8, 'glass', 'glass'],
            [0.0, 0.12, 0.17, 0.68, 'glass'],
            [-0.05, 0.121, 0.175, 0.67, 'glass'],
            [-0.11, 0.123, 0.174, 0.67, 'pillar'],
            [-0.14, 0.125, 0.171, 0.67, 'paint', 'glass'],
            [-0.3, 0.13, 0.146, 0.76],
            [-0.37, 0.13, 0.141, 0.8],
        ]),
        ...createTail(0.112, 0.13, -0.445),
    ],
    sill: 0.024,
    wheelRadius: 0.053,
};

const BUS: VehicleBodyStyle = {
    axles: [0.32, -0.27],
    doors: { edges: [0.445, 0.385], handles: [] },
    hasCladding: true,
    id: 'bus',
    mirror: { x: 0.455, y: 0.36 },
    sections: [
        ...createNose(0.17, 0.2, 0.464, 'flat'),
        ...createCabin([
            [0.46, 0.2, 0.215, 0.94, 'paint', 'glass'],
            [0.456, 0.2, 0.25, 0.93, 'glass', 'glass'],
            [0.436, 0.2, 0.47, 0.9, 'glass'],
            [0.42, 0.2, 0.488, 0.9, 'glass'],
            [0.27, 0.2, 0.492, 0.9, 'pillar'],
            [0.262, 0.2, 0.492, 0.9, 'glass'],
            [0.1, 0.2, 0.492, 0.9, 'pillar'],
            [0.092, 0.2, 0.492, 0.9, 'glass'],
            [-0.07, 0.2, 0.492, 0.9, 'pillar'],
            [-0.078, 0.2, 0.492, 0.9, 'glass'],
            [-0.24, 0.2, 0.492, 0.9, 'pillar'],
            [-0.248, 0.2, 0.492, 0.9, 'glass'],
            [-0.41, 0.2, 0.49, 0.9],
            [-0.448, 0.2, 0.475, 0.89, 'paint', 'glass'],
            [-0.458, 0.2, 0.3, 0.91],
        ]),
        ...createTail(0.17, 0.2, -0.464),
    ],
    sill: 0.045,
    wheelRadius: 0.078,
};

const TRUCK: VehicleBodyStyle = {
    axles: [0.34, -0.29],
    cargoBox: { bottom: 0.175, front: 0.225, rear: -0.472, top: 0.512 },
    doors: { edges: [0.415, 0.275], handles: [0.3] },
    hasCladding: true,
    id: 'truck',
    mirror: { x: 0.43, y: 0.3 },
    sections: [
        ...createNose(0.19, 0.21, 0.455, 'flat'),
        ...createCabin([
            [0.45, 0.21, 0.225, 0.93, 'paint', 'glass'],
            [0.445, 0.21, 0.25, 0.92, 'glass', 'glass'],
            [0.415, 0.21, 0.38, 0.87, 'glass'],
            [0.39, 0.21, 0.395, 0.87, 'glass'],
            [0.3, 0.21, 0.4, 0.87],
            [0.25, 0.21, 0.395, 0.87],
            [0.24, 0.172, 0.178, 0.87],
            [-0.4, 0.172, 0.178, 0.87],
        ]),
        ...createTail(0.165, 0.172, -0.455),
    ],
    sill: 0.05,
    wheelRadius: 0.078,
};

/** Describes the van of the road service, which is the ordinary van. */
export const SERVICE_VAN_STYLE: VehicleBodyStyle = VAN;

/**
 * Describes a low truck of the road service without a box. The cab takes the
 * given share of the length.
 */
export function createServiceTruckStyle(cabShare: number): VehicleBodyStyle {
    /** Places a part of the cab: 0 is its front and 1 its rear. */
    const place = (distance: number): number => 0.475 - distance * cabShare;

    return {
        axles: [place(0.56), -0.32],
        doors: { edges: [place(0.25), place(0.84)], handles: [place(0.72)] },
        hasCladding: true,
        id: 'truck',
        mirror: { x: place(0.2), y: 0.225 },
        sections: [
            ...createNose(0.132, 0.145, place(0.085), 'flat'),
            ...createCabin([
                [place(0.1), 0.145, 0.157, 0.93, 'paint', 'glass'],
                [place(0.13), 0.145, 0.172, 0.92, 'glass', 'glass'],
                [place(0.27), 0.145, 0.284, 0.87, 'glass'],
                [place(0.38), 0.145, 0.298, 0.87, 'glass'],
                [place(0.78), 0.145, 0.302, 0.87],
                [place(0.97), 0.145, 0.298, 0.87],
                [place(1), 0.112, 0.118, 0.87],
                [-0.4, 0.112, 0.118, 0.87],
            ]),
            ...createTail(0.106, 0.112, -0.455),
        ],
        sill: 0.044,
        wheelRadius: 0.062,
    };
}

/**
 * Describes an ambulance.
 */
export const AMBULANCE_BODY_STYLE: VehicleBodyStyle & {
    readonly cargoBox: CargoBox;
} = {
    axles: [0.325, -0.28],
    cargoBox: { bottom: 0.158, front: 0.135, rear: -0.474, top: 0.402 },
    doors: { edges: [0.262, 0.142], handles: [0.158] },
    hasCladding: false,
    id: 'ambulance',
    mirror: { x: 0.255, y: 0.222 },
    sections: [
        ...createNose(0.135, 0.165, 0.42),
        ...createCabin([
            [0.3, 0.19, 0.202, 0.9, 'paint', 'glass'],
            [0.27, 0.198, 0.232, 0.89, 'glass', 'glass'],
            [0.2, 0.2, 0.302, 0.86, 'glass'],
            [0.15, 0.2, 0.31, 0.86],
            [0.125, 0.2, 0.31, 0.86],
            [0.12, 0.16, 0.166, 0.9],
            [-0.41, 0.16, 0.166, 0.9],
        ]),
        ...createTail(0.15, 0.16, -0.455),
    ],
    sill: 0.036,
    wheelRadius: 0.064,
};

/** Names the body styles of the fire department. */
export type FireTruckStyleId = 'fire-engine' | 'ladder-truck';

/** Describes a truck with a crew cab and a separate body behind it. */
export type FireTruckBodyStyle = VehicleBodyStyle & {
    readonly cargoBox: CargoBox;
};

/** Describes the fire trucks. The cab has the same size on both. */
export const FIRE_TRUCK_BODY_STYLES: Readonly<
    Record<FireTruckStyleId, FireTruckBodyStyle>
> = {
    'fire-engine': createFireTruckStyle('fire-engine', 1, 0.4),
    'ladder-truck': createFireTruckStyle('ladder-truck', 1.3 / 1.55, 0.34),
};

/** The cab positions belong to the shorter truck; `scale` keeps them longer. */
function createFireTruckStyle(
    id: FireTruckStyleId,
    scale: number,
    bodyTop: number,
): FireTruckBodyStyle {
    const place = (x: number): number => 0.475 - (0.475 - x) * scale;

    return {
        axles: [place(0.29), -0.285],
        cargoBox: {
            bottom: 0.168,
            front: place(0.095),
            rear: -0.474,
            top: bodyTop,
        },
        doors: { edges: [place(0.215), place(0.12)], handles: [place(0.135)] },
        hasCladding: true,
        id,
        mirror: { x: place(0.435), y: 0.33 },
        sections: [
            ...createNose(0.24, 0.26, place(0.455)),
            ...createCabin([
                [place(0.452), 0.26, 0.273, 0.94, 'paint', 'glass'],
                [place(0.448), 0.26, 0.3, 0.93, 'glass', 'glass'],
                [place(0.425), 0.26, 0.425, 0.91, 'glass'],
                [place(0.41), 0.26, 0.44, 0.91, 'glass'],
                [place(0.23), 0.26, 0.445, 0.91, 'pillar'],
                [place(0.215), 0.26, 0.445, 0.91, 'glass'],
                [place(0.135), 0.26, 0.445, 0.91],
                [place(0.105), 0.26, 0.44, 0.91],
                [place(0.1), 0.172, 0.178, 0.9],
                [-0.41, 0.172, 0.178, 0.9],
            ]),
            ...createTail(0.165, 0.172, -0.455),
        ],
        sill: 0.05,
        wheelRadius: 0.078,
    };
}

/** Names the body styles of the police. */
export type PoliceStyleId = 'police-sedan' | 'police-suv';

/** Describes the patrol cars, which are ordinary bodies with other equipment. */
export const POLICE_BODY_STYLES: Readonly<
    Record<PoliceStyleId, VehicleBodyStyle>
> = {
    'police-sedan': { ...SEDAN, id: 'police-sedan' },
    'police-suv': { ...CROSSOVER, id: 'police-suv' },
};

/**
 * Contains the body styles that share the footprint of each vehicle type.
 *
 * The simulation knows only the type. The style is decoration.
 */
export const VEHICLE_BODY_STYLES: Readonly<
    Record<VehicleTypeId, readonly VehicleBodyStyle[]>
> = {
    ambulance: [AMBULANCE_BODY_STYLE],
    bus: [BUS],
    coupe: [COUPE],
    'fire-engine': [FIRE_TRUCK_BODY_STYLES['fire-engine']],
    hatchback: [HATCHBACK, CROSSOVER],
    'ladder-truck': [FIRE_TRUCK_BODY_STYLES['ladder-truck']],
    minivan: [VAN, PICKUP],
    'police-sedan': [POLICE_BODY_STYLES['police-sedan']],
    'police-suv': [POLICE_BODY_STYLES['police-suv']],
    sedan: [SEDAN, CLASSIC_SEDAN],
    truck: [TRUCK],
};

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

/** Creates a nose that rises towards the wheels. */
function createNose(
    low: number,
    high: number,
    rearX: number,
    shape: EndShape = 'round',
): readonly BodySection[] {
    return createEnd([low, high], [0.475, rearX], shape);
}

/** Creates a tail below the rear window or the boot lid. */
function createTail(
    low: number,
    high: number,
    frontX: number,
    shape: EndShape = 'round',
): readonly BodySection[] {
    return [...createEnd([low, high], [-0.475, frontX], shape)].reverse();
}

/** Number of sections that round the nose or the tail in plan. */
export const END_SECTION_COUNT: number = 6;

/** Creates sections from the outer end of a body towards its middle. */
function createEnd(
    [low, high]: readonly [number, number],
    [outerX, innerX]: readonly [number, number],
    shape: EndShape,
): readonly BodySection[] {
    const innerWidth: number = outerX > 0 ? 1 : 0.97;

    return END_SHAPES[shape].map(([distance, rise, width]) => {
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
