import type { Vector3Tuple } from 'three';
import {
    VEHICLE_FINISHES,
    type VehicleFinish,
} from '#/scene/vehicles/models/vehicleBodyFinishes';
import type {
    VehicleBodyShell,
    VehicleDetailLevel,
} from '#/scene/vehicles/models/vehicleBodyShell';
import type { SurfaceBuilder } from '#/scene/vehicles/models/vehicleBodySurface';
import type { VehicleBodyStyleId } from '#/scene/vehicles/models/vehicleBodyStyles';

const TYRE_THICKNESS: number = 0.044;
const NEAR_SEGMENTS: number = 24;
const FAR_SEGMENTS: number = 10;
/** Outer radius of the rim as a share of the wheel radius. */
const RIM_RADIUS: number = 0.74;
/** Depth of the dark space behind the spokes. */
const RIM_DEPTH: number = 0.009;

/** Describes the spokes of a rim. */
interface RimDesign {
    readonly count: number;
    /** Half angle of a spoke at the hub and at the rim. */
    readonly hubAngle: number;
    readonly rimAngle: number;
    /** Marks a painted steel wheel instead of a bright rim. */
    readonly isDark?: boolean;
}

const RIM_DESIGNS: Readonly<Record<VehicleBodyStyleId, RimDesign>> = {
    ambulance: { count: 8, hubAngle: 0.4, rimAngle: 0.3 },
    bus: { count: 8, hubAngle: 0.4, rimAngle: 0.3 },
    // Narrow bright spokes like a wire wheel.
    'classic-sedan': { count: 14, hubAngle: 0.16, rimAngle: 0.07 },
    coupe: { count: 5, hubAngle: 0.3, rimAngle: 0.14 },
    crossover: { count: 5, hubAngle: 0.5, rimAngle: 0.26 },
    'fire-engine': { count: 10, hubAngle: 0.3, rimAngle: 0.2 },
    hatchback: { count: 5, hubAngle: 0.42, rimAngle: 0.2 },
    'ladder-truck': { count: 10, hubAngle: 0.3, rimAngle: 0.2 },
    pickup: { count: 6, hubAngle: 0.38, rimAngle: 0.24 },
    // Black steel wheels with a light cap.
    'police-sedan': { count: 5, hubAngle: 0.5, isDark: true, rimAngle: 0.4 },
    'police-suv': { count: 5, hubAngle: 0.5, isDark: true, rimAngle: 0.4 },
    sedan: { count: 10, hubAngle: 0.24, rimAngle: 0.1 },
    truck: { count: 8, hubAngle: 0.4, rimAngle: 0.3 },
    // A closed steel wheel with small openings.
    van: { count: 6, hubAngle: 0.5, rimAngle: 0.36 },
};

/** Adds four wheels with a tyre, a rim, and spokes inside the arches. */
export function addWheels(
    surface: SurfaceBuilder,
    { halfWidth, length, style }: VehicleBodyShell,
    level: Exclude<VehicleDetailLevel, 'minimal'>,
): void {
    for (const axle of style.axles) {
        addWheel(
            surface,
            [axle * length, style.wheelRadius, halfWidth * 0.985],
            style.wheelRadius,
            RIM_DESIGNS[style.id],
            level,
        );
    }
}

function addWheel(
    surface: SurfaceBuilder,
    [x, y, outer]: Vector3Tuple,
    radius: number,
    design: RimDesign,
    level: VehicleDetailLevel,
): void {
    const { chrome, plastic, rubber } = VEHICLE_FINISHES;
    const rim: VehicleFinish =
        design.isDark === true
            ? VEHICLE_FINISHES.lampHousing
            : VEHICLE_FINISHES.rim;
    const point = (
        angle: number,
        share: number,
        depth: number,
    ): Vector3Tuple => [
        x + Math.cos(angle) * radius * share,
        y + Math.sin(angle) * radius * share,
        outer - depth,
    ];
    /** Adds a surface of revolution between two circles. */
    const addRing = (
        finish: VehicleFinish,
        segments: number,
        [innerShare, innerDepth]: readonly [share: number, depth: number],
        [outerShare, outerDepth]: readonly [share: number, depth: number],
    ): void => {
        for (let index: number = 0; index < segments; index += 1) {
            const from: number = (index / segments) * Math.PI * 2;
            const to: number = ((index + 1) / segments) * Math.PI * 2;
            surface.addMirrored(finish, [
                point(from, innerShare, innerDepth),
                point(from, outerShare, outerDepth),
                point(to, outerShare, outerDepth),
                point(to, innerShare, innerDepth),
            ]);
        }
    };

    if (level === 'far') {
        addRing(rubber, FAR_SEGMENTS, [1, 0.004], [1, TYRE_THICKNESS]);
        addRing(rubber, FAR_SEGMENTS, [RIM_RADIUS, 0], [1, 0.004]);
        addRing(rim, FAR_SEGMENTS, [0, 0.003], [RIM_RADIUS, 0]);
        return;
    }

    addRing(rubber, NEAR_SEGMENTS, [1, 0.007], [1, TYRE_THICKNESS]);
    addRing(rubber, NEAR_SEGMENTS, [0.94, 0.0012], [1, 0.007]);
    addRing(rubber, NEAR_SEGMENTS, [RIM_RADIUS, 0], [0.94, 0.0012]);
    addRing(
        chrome,
        NEAR_SEGMENTS,
        [RIM_RADIUS - 0.07, 0.0012],
        [RIM_RADIUS, 0],
    );
    addRing(
        plastic,
        NEAR_SEGMENTS,
        [RIM_RADIUS - 0.07, RIM_DEPTH],
        [RIM_RADIUS - 0.07, 0.0012],
    );
    addRing(plastic, 12, [0, RIM_DEPTH], [RIM_RADIUS - 0.07, RIM_DEPTH]);
    // The brake disc shows between the spokes.
    addRing(rim, 12, [0.2, RIM_DEPTH - 0.002], [0.42, RIM_DEPTH - 0.002]);

    for (let index: number = 0; index < design.count; index += 1) {
        const angle: number = (index / design.count) * Math.PI * 2 + 0.3;
        const { hubAngle, rimAngle } = design;
        const end: number = RIM_RADIUS - 0.05;
        const face: readonly Vector3Tuple[] = [
            point(angle - hubAngle, 0.2, 0.0025),
            point(angle - rimAngle, end, 0.001),
            point(angle + rimAngle, end, 0.001),
            point(angle + hubAngle, 0.2, 0.0025),
        ];
        const back: readonly Vector3Tuple[] = face.map(([a, b, z]) => [
            a,
            b,
            z - 0.005,
        ]);
        surface.addMirrored(rim, face);
        // The sides give the spokes their thickness.
        surface.addMirrored(plastic, [face[0], back[0], back[1], face[1]]);
        surface.addMirrored(plastic, [face[2], back[2], back[3], face[3]]);
    }

    addRing(rim, 10, [0.1, 0.0005], [0.22, 0.002]);
    addRing(plastic, 10, [0, 0], [0.1, 0.0005]);
}
