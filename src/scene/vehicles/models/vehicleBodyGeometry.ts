import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    type Vector3Tuple,
} from 'three';
import { assembleModel } from '#/scene/models/modelParts';
import {
    createLightPatch,
    type LightPatch,
} from '#/scene/vehicles/models/vehicleLightGeometry';
import {
    ROUND_CREASE_ANGLE,
    createSurfaceBuilder,
    mirror,
    type SurfaceBuilder,
} from '#/scene/vehicles/models/vehicleBodySurface';
import {
    VEHICLE_BODY_STYLES,
    type BodySection,
    type BodySurface,
    type VehicleBodyStyle,
} from '#/scene/vehicles/models/vehicleBodyStyles';
import { sceneColors, vehiclePaintColors } from '#/shared/theme/colors';
import type { VehicleTypeDefinition } from '#/traffic/vehicles/vehicleTypes';

/** Height of the road below the origin of a pooled vehicle model. */
export const VEHICLE_GROUND_Y: number = -0.12;

/** Marks painted vertices until they receive a body colour. It has no green. */
const PAINT_KEY: string = '#ff00ff';
const TRIM: string = sceneColors.serviceVehicleDark;
const TYRE: string = sceneColors.vehicleTyre;

/** Share of the registered width that the body uses between the mirrors. */
export const BODY_WIDTH: number = 0.94;
const ARCH_GAP: number = 0.006;
/** Angles of the sections that form one wheel arch, from front to rear. */
const ARCH_ANGLES: readonly number[] = [0, 0.2, 0.4, 0.6, 0.8, 1].map(
    (share) => share * Math.PI,
);
/** Inner edge of a wheel arch as a share of half the body width. */
const ARCH_DEPTH: number = 0.66;
const LIP_HEIGHT: number = 0.007;
const CLADDING_HEIGHT: number = 0.015;
const SHOULDER_HEIGHT: number = 0.009;
const TYRE_THICKNESS: number = 0.042;
const WHEEL_SEGMENTS: number = 12;
const SPOKE_SEGMENTS: number = 2;
/** Overlap of the two body halves, which hides gaps above the arches. */
const SHOULDER_OVERLAP: number = 0.004;

const SURFACE_COLORS: Readonly<Record<BodySurface, string>> = {
    glass: sceneColors.vehicleGlass,
    paint: PAINT_KEY,
    pillar: TYRE,
};

/** Describes the lower edge of the body at one lengthwise position. */
interface LowerSection {
    readonly belt: number;
    readonly bottom: number;
    /** Height of the lip or the cladding above the lower edge. */
    readonly lip: number;
    readonly width: number;
    readonly x: number;
}

/**
 * Creates the bodies of one vehicle type: every style in every paint colour.
 *
 * The paints of a style share their positions, normals, and indices. The parts
 * of one body form a single geometry, so a vehicle needs one draw call.
 */
export function createVehicleBodyGeometries(
    definition: VehicleTypeDefinition,
): readonly BufferGeometry[] {
    return VEHICLE_BODY_STYLES[definition.id].flatMap((style) => {
        const body: BufferGeometry = assembleModel(
            createBodyParts(style, definition),
        ).translate(0, VEHICLE_GROUND_Y, 0);
        body.computeBoundingSphere();

        return vehiclePaintColors.map((paint) => paintBody(body, paint));
    });
}

function createBodyParts(
    style: VehicleBodyStyle,
    { length, width: totalWidth }: VehicleTypeDefinition,
): readonly BufferGeometry[] {
    const halfWidth: number = (totalWidth * BODY_WIDTH) / 2;
    // Separate surfaces keep a crisp shoulder line between the two halves.
    const lowerBody: SurfaceBuilder = createSurfaceBuilder();
    const upperBody: SurfaceBuilder = createSurfaceBuilder();
    const details: SurfaceBuilder = createSurfaceBuilder(ROUND_CREASE_ANGLE);
    addLowerBody(lowerBody, style, length, halfWidth);
    addUpperBody(upperBody, style, length, halfWidth);
    addWheels(details, style, length, halfWidth);
    addTrim(details, style, length, halfWidth, totalWidth);

    return [
        lowerBody.build(),
        upperBody.build(),
        details.build(),
        ...createLightParts(style, length, halfWidth),
    ];
}

/** Adds the sides below the shoulder line with open wheel arches. */
function addLowerBody(
    surface: SurfaceBuilder,
    style: VehicleBodyStyle,
    length: number,
    halfWidth: number,
): void {
    const sections: readonly LowerSection[] = createLowerSections(
        style,
        length,
    );
    const lipColor: string = style.hasCladding ? TRIM : PAINT_KEY;

    sections.slice(1).forEach((rear, index) => {
        const front: LowerSection = sections[index];
        const frontRing: readonly Vector3Tuple[] = getLowerRing(
            front,
            halfWidth,
        );
        const rearRing: readonly Vector3Tuple[] = getLowerRing(rear, halfWidth);
        const isFlat: boolean =
            front.bottom === style.sill && rear.bottom === style.sill;
        if (isFlat) addUnderside(surface, frontRing[1], rearRing[1]);

        [TYRE, lipColor, PAINT_KEY, PAINT_KEY].forEach((color, strip) => {
            if (strip === 0 && isFlat) return;

            surface.addMirrored(color, [
                frontRing[strip],
                frontRing[strip + 1],
                rearRing[strip + 1],
                rearRing[strip],
            ]);
        });
    });

    // The underside continues between the wheels. It keeps the shadow closed.
    for (const axle of style.axles) {
        const radius: number = style.wheelRadius + ARCH_GAP;
        const z: number = halfWidth * ARCH_DEPTH;
        addUnderside(
            surface,
            [axle * length + radius, style.sill, z],
            [axle * length - radius, style.sill, z],
        );
    }

    // The bumpers close the nose and the tail.
    for (const [section, isFront] of [
        [sections[0], true],
        [sections[sections.length - 1], false],
    ] as const) {
        const ring: readonly Vector3Tuple[] = getLowerRing(section, halfWidth);
        [TRIM, TRIM, PAINT_KEY, PAINT_KEY].forEach((color, strip) =>
            addBand(surface, color, ring[strip], ring[strip + 1], isFront),
        );
    }
}

/** Adds the bonnet, the windows, and the roof above the shoulder line. */
function addUpperBody(
    surface: SurfaceBuilder,
    { sections }: VehicleBodyStyle,
    length: number,
    halfWidth: number,
): void {
    sections.slice(1).forEach((rear, index) => {
        const front: BodySection = sections[index];
        const frontRing: readonly Vector3Tuple[] = getUpperRing(
            front,
            length,
            halfWidth,
        );
        const rearRing: readonly Vector3Tuple[] = getUpperRing(
            rear,
            length,
            halfWidth,
        );
        const colors: readonly string[] = [
            SURFACE_COLORS[front.side ?? 'paint'],
            PAINT_KEY,
        ];

        colors.forEach((color, strip) =>
            surface.addMirrored(color, [
                frontRing[strip],
                frontRing[strip + 1],
                rearRing[strip + 1],
                rearRing[strip],
            ]),
        );
        surface.addQuad(SURFACE_COLORS[front.upper ?? 'paint'], [
            frontRing[2],
            mirror(frontRing[2]),
            mirror(rearRing[2]),
            rearRing[2],
        ]);
    });

    for (const [section, isFront] of [
        [sections[0], true],
        [sections[sections.length - 1], false],
    ] as const) {
        const ring: readonly Vector3Tuple[] = getUpperRing(
            section,
            length,
            halfWidth,
        );
        [0, 1].forEach((strip) =>
            addBand(surface, PAINT_KEY, ring[strip], ring[strip + 1], isFront),
        );
    }
}

/**
 * Returns the body sections together with the additional wheel arch sections.
 */
function createLowerSections(
    style: VehicleBodyStyle,
    length: number,
): readonly LowerSection[] {
    const radius: number = style.wheelRadius + ARCH_GAP;
    const centers: readonly number[] = style.axles.map((x) => x * length);
    const lip: number = style.hasCladding ? CLADDING_HEIGHT : LIP_HEIGHT;
    const arches: readonly LowerSection[] = centers.flatMap((center) => {
        const curve: readonly LowerSection[] = ARCH_ANGLES.map((angle) => {
            const x: number = center + Math.cos(angle) * radius;

            return {
                ...interpolateSection(style.sections, x / length),
                bottom: style.wheelRadius + Math.sin(angle) * radius,
                lip,
                x,
            };
        });
        // The arch continues straight down from the axle to the sill.
        const front: LowerSection = { ...curve[0], bottom: style.sill };
        const rear: LowerSection = {
            ...curve[curve.length - 1],
            bottom: style.sill,
        };

        return [front, ...curve, rear];
    });
    const plain: readonly LowerSection[] = style.sections
        .map(({ belt, width, x }) => ({
            belt,
            bottom: style.sill,
            lip,
            width,
            x: x * length,
        }))
        // The side between the arches is one smooth surface.
        .filter(({ x }) => x > centers[0] + radius || x < centers[1] - radius);

    return [...plain, ...arches].sort((a, b) => b.x - a.x);
}

function interpolateSection(
    sections: readonly BodySection[],
    x: number,
): { readonly belt: number; readonly width: number } {
    const index: number = Math.max(
        sections.findIndex((section) => section.x <= x),
        1,
    );
    const front: BodySection = sections[index - 1];
    const rear: BodySection = sections[index];
    const share: number = (front.x - x) / (front.x - rear.x);

    return {
        belt: front.belt + (rear.belt - front.belt) * share,
        width: front.width + (rear.width - front.width) * share,
    };
}

/** Returns the right side of a section from the inner arch to the shoulder. */
function getLowerRing(
    { belt, bottom, lip, width, x }: LowerSection,
    halfWidth: number,
): readonly Vector3Tuple[] {
    const side: number = halfWidth * width;

    return [
        [x, bottom, side * ARCH_DEPTH],
        [x, bottom, side * 0.965],
        [x, bottom + lip, side],
        [x, belt - SHOULDER_HEIGHT, side * 0.99],
        [x, belt, side * 0.94],
    ];
}

/** Returns the right side of a section from the shoulder to the top. */
function getUpperRing(
    { belt, top, upperWidth, width, x }: BodySection,
    length: number,
    halfWidth: number,
): readonly Vector3Tuple[] {
    const upper: number = halfWidth * upperWidth;
    const edge: number = Math.min((top - belt) * 0.4, 0.013);

    return [
        [x * length, belt - SHOULDER_OVERLAP, halfWidth * width * 0.94],
        [x * length, top - edge, upper],
        [x * length, top, upper - 0.016],
    ];
}

/** Adds a face below the body between two corners of its right side. */
function addUnderside(
    surface: SurfaceBuilder,
    front: Vector3Tuple,
    rear: Vector3Tuple,
): void {
    surface.addQuad(TRIM, [front, rear, mirror(rear), mirror(front)]);
}

/** Adds a face across the nose or the tail between two heights. */
function addBand(
    surface: SurfaceBuilder,
    color: string,
    lower: Vector3Tuple,
    upper: Vector3Tuple,
    isFront: boolean,
): void {
    const corners: readonly Vector3Tuple[] = [
        lower,
        mirror(lower),
        mirror(upper),
        upper,
    ];
    surface.addQuad(color, isFront ? corners : [...corners].reverse());
}

/** Returns a sideways range on the left (-1) or the right (1) side. */
export function getSideRange(
    side: number,
    inner: number,
    outer: number,
): { readonly from: number; readonly to: number } {
    return side < 0 ? { from: -outer, to: -inner } : { from: inner, to: outer };
}

/** Adds wheels with a bright six-spoke rim inside the arches. */
function addWheels(
    surface: SurfaceBuilder,
    { axles, wheelRadius }: VehicleBodyStyle,
    length: number,
    halfWidth: number,
): void {
    const outer: number = halfWidth * 0.985;
    const inner: number = outer - TYRE_THICKNESS;

    for (const x of axles.map((axle) => axle * length)) {
        const point = (index: number, radius: number, z: number) => {
            const angle: number = (index / WHEEL_SEGMENTS) * Math.PI * 2;

            return [
                x + Math.cos(angle) * radius,
                wheelRadius + Math.sin(angle) * radius,
                z,
            ] satisfies Vector3Tuple;
        };

        for (let index: number = 0; index < WHEEL_SEGMENTS; index += 1) {
            const next: number = index + 1;
            const rim: number = wheelRadius * 0.7;
            const isGap: boolean = index % SPOKE_SEGMENTS === 0;

            surface.addMirrored(TYRE, [
                point(index, wheelRadius, inner),
                point(next, wheelRadius, inner),
                point(next, wheelRadius, outer - 0.006),
                point(index, wheelRadius, outer - 0.006),
            ]);
            surface.addMirrored(TYRE, [
                point(index, wheelRadius, outer - 0.006),
                point(next, wheelRadius, outer - 0.006),
                point(next, rim, outer),
                point(index, rim, outer),
            ]);
            const spoke: readonly Vector3Tuple[] = [
                point(index, rim, outer),
                point(next, rim, outer),
                [x, wheelRadius, outer - 0.004],
            ];
            const color: string = isGap ? TRIM : sceneColors.vehicleHub;
            surface.addMirrored(color, spoke);
        }
    }
}

/** Creates the lights, the grille, and the number plates. */
function createLightParts(
    style: VehicleBodyStyle,
    length: number,
    halfWidth: number,
): readonly BufferGeometry[] {
    const { sections } = style;
    const front: number = sections[0].belt - 0.006;
    const rear: number = sections[sections.length - 1].belt - 0.004;
    const patches: readonly Omit<LightPatch, 'offset'>[] = [
        ...[-1, 1].flatMap((side): Omit<LightPatch, 'offset'>[] => [
            {
                ...getSideRange(side, 0.46, 0.93),
                color: sceneColors.vehicleFront,
                end: 'front',
                lowerY: front - 0.016,
                upperY: front,
            },
            {
                ...getSideRange(side, 0.5, 0.95),
                color: sceneColors.vehicleRear,
                end: 'rear',
                lowerY: rear - 0.02,
                upperY: rear,
            },
        ]),
        // A thin light bar joins the tail lights.
        {
            color: sceneColors.vehicleRear,
            end: 'rear',
            from: -0.5,
            lowerY: rear - 0.008,
            to: 0.5,
            upperY: rear - 0.002,
        },
        {
            color: TRIM,
            end: 'front',
            from: -0.5,
            lowerY: style.sill + 0.012,
            to: 0.5,
            upperY: front - 0.024,
        },
        {
            color: sceneColors.serviceVehicleLight,
            end: 'rear',
            from: -0.2,
            lowerY: rear - 0.036,
            to: 0.2,
            upperY: rear - 0.022,
        },
    ];

    return patches.map((patch) =>
        createLightPatch(style, length, halfWidth, {
            ...patch,
            offset: 0.0025,
        }),
    );
}

/** Adds the door mirrors and the roof rails. */
function addTrim(
    surface: SurfaceBuilder,
    { hasRoofRails, mirror: position, sections }: VehicleBodyStyle,
    length: number,
    halfWidth: number,
    totalWidth: number,
): void {
    addRoundedBox(
        surface,
        PAINT_KEY,
        [0.026, 0.02, 0.022],
        [position.x * length, position.y, totalWidth / 2 - 0.011],
    );
    if (!hasRoofRails) return;

    const roof: readonly BodySection[] = sections.filter(
        ({ belt, top }) => top - belt > 0.06,
    );
    const front: BodySection = roof[1];
    const rear: BodySection = roof[roof.length - 2];
    addRoundedBox(
        surface,
        TRIM,
        [(front.x - rear.x) * length, 0.009, 0.01],
        [
            ((front.x + rear.x) * length) / 2,
            front.top + 0.002,
            halfWidth * front.upperWidth * 0.93,
        ],
    );
}

/** Adds a small box with rounded shading on both sides of the body. */
function addRoundedBox(
    surface: SurfaceBuilder,
    color: string,
    size: Vector3Tuple,
    center: Vector3Tuple,
): void {
    const at = (x: number, y: number, z: number): Vector3Tuple => [
        center[0] + (x * size[0]) / 2,
        center[1] + (y * size[1]) / 2,
        center[2] + (z * size[2]) / 2,
    ];
    const faces: readonly (readonly Vector3Tuple[])[] = [
        [at(1, -1, 1), at(1, -1, -1), at(1, 1, -1), at(1, 1, 1)],
        [at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1)],
        [at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1)],
        [at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1)],
    ];
    faces.forEach((face) => surface.addMirrored(color, face));
}

/** Returns a body that differs from the given one only in its paint. */
function paintBody(body: BufferGeometry, paint: string): BufferGeometry {
    const { b, g, r }: Color = new Color(paint);
    const source = body.getAttribute('color');
    const colors: Float32BufferAttribute = new Float32BufferAttribute(
        source.count * 3,
        3,
    );

    for (let index: number = 0; index < source.count; index += 1) {
        // The marker keeps the contact shading in its red component.
        const shade: number = source.getX(index);
        if (source.getY(index) === 0) {
            colors.setXYZ(index, r * shade, g * shade, b * shade);
        } else {
            colors.setXYZ(index, shade, source.getY(index), source.getZ(index));
        }
    }

    const geometry: BufferGeometry = new BufferGeometry();
    geometry.setIndex(body.index);
    geometry.setAttribute('position', body.getAttribute('position'));
    geometry.setAttribute('normal', body.getAttribute('normal'));
    geometry.setAttribute('color', colors);
    geometry.boundingSphere = body.boundingSphere;

    return geometry;
}
