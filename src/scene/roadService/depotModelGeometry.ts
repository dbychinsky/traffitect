import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
    DEPOT_BUILDING,
    DEPOT_GATE_CENTERS,
    DEPOT_GATE_WIDTH,
    DEPOT_LOT,
    DEPOT_PARKING,
    DEPOT_PARKING_SPACE_COUNT,
} from '#/roadService/depot';
import { createLodModel, type LodModel } from '#/scene/lod/lodModel';
import {
    assembleModel,
    foliage,
    block,
    box,
    cylinder,
    hull,
} from '#/scene/models/modelParts';
import { DEPOT_LOT_ELEVATION } from '#/scene/roadService/depotGeometry';
import { createWorkZoneObjectGeometry } from '#/scene/roadService/workZone/workZoneObjectGeometry';
import { sceneColors } from '#/shared/theme/colors';

const ACCENT: string = sceneColors.depotAccent;
const DARK: string = sceneColors.serviceVehicleDark;
const DOOR: string = sceneColors.depotDoor;
const GLASS: string = sceneColors.depotWindow;
const METAL: string = sceneColors.serviceMetal;
const PLINTH: string = sceneColors.depotPlinth;
const ROOF: string = sceneColors.depotRoof;
const ROOF_LIGHT: string = sceneColors.depotRoofLight;
const WALL: string = sceneColors.depotWall;

const BORDER_WIDTH: number = 0.08;
const BORDER_HEIGHT: number = 0.07;
const LINE_WIDTH: number = 0.05;
const LINE_THICKNESS: number = 0.004;

const LEFT: number = DEPOT_BUILDING.centerX - DEPOT_BUILDING.width / 2;
const RIGHT: number = DEPOT_BUILDING.centerX + DEPOT_BUILDING.width / 2;
const FRONT: number = DEPOT_BUILDING.centerZ - DEPOT_BUILDING.depth / 2;
/** Boundary between the workshop on the left and the office on the right. */
const OFFICE_LEFT: number = LEFT + 1.94;
const WORKSHOP_HEIGHT: number = 0.58;
/** Top of the roof, the same as the height of the whole building. */
const ROOF_TOP: number = 0.79;
const OFFICE_HEIGHT: number = 0.5;
const BAY_COUNT: number = 2;

let model: LodModel | null = null;
let markingGeometry: BufferGeometry | null = null;

/**
 * Returns the shared building, border, storage, and planting of a depot.
 *
 * The geometry uses depot coordinates with the surface of the lot at zero, and
 * belongs to `miniatureMaterial`. Do not dispose or change it.
 */
export function getDepotModelGeometry(): BufferGeometry {
    return getDepotModel().levels[0];
}

/** Returns the shared depot model with all of its detail levels. */
export function getDepotModel(): LodModel {
    model ??= createLodModel('depot', () =>
        mergeGeometries([
            // Each group receives its own contact shading.
            assembleModel([...createWorkshopParts(), ...createOfficeParts()]),
            assembleModel(createStorageParts()),
            assembleModel(createPlantingParts()),
            assembleModel(createBorderParts()),
        ]),
    );

    return model;
}

/**
 * Returns the shared parking lines of a depot in depot coordinates.
 */
export function getDepotMarkingGeometry(): BufferGeometry {
    markingGeometry ??= mergeGeometries(createMarkingParts());

    return markingGeometry;
}

/** Creates the workshop with one saw-tooth roof and one door for each bay. */
function createWorkshopParts(): readonly BufferGeometry[] {
    const { centerZ, depth } = DEPOT_BUILDING;
    const width: number = OFFICE_LEFT - LEFT;
    const centerX: number = LEFT + width / 2;
    const bayWidth: number = width / BAY_COUNT;

    return [
        block(
            PLINTH,
            [width + 0.03, 0.08, depth + 0.03],
            [centerX, 0.04, centerZ],
        ),
        block(
            WALL,
            [width, WORKSHOP_HEIGHT, depth],
            [centerX, WORKSHOP_HEIGHT / 2, centerZ],
        ),
        block(
            ACCENT,
            [width + 0.02, 0.05, depth + 0.02],
            [centerX, WORKSHOP_HEIGHT - 0.045, centerZ],
        ),
        ...Array.from({ length: BAY_COUNT }, (_, index) => {
            const start: number = LEFT + index * bayWidth;

            return [
                ...createRoofBayParts(start, start + bayWidth),
                ...createGarageDoorParts(start + bayWidth / 2),
            ];
        }).flat(),
        cylinder(METAL, 0.045, 0.16, [LEFT + 0.3, 0.7, 1.75], 12, 'y'),
        cylinder(DARK, 0.058, 0.025, [LEFT + 0.3, 0.785, 1.75], 12, 'y'),
    ];
}

function createRoofBayParts(
    start: number,
    end: number,
): readonly BufferGeometry[] {
    const { centerZ, depth } = DEPOT_BUILDING;
    const roofWidth: number = depth + 0.12;
    const glassX: number = end - 0.05;
    const paneCount: number = 4;
    const paneWidth: number = (depth - 0.16) / paneCount;

    return [
        // Each bay rises towards a band of north-light windows.
        hull(
            ROOF,
            {
                maxX: end - 0.055,
                minX: start - 0.03,
                width: roofWidth,
                y: WORKSHOP_HEIGHT - 0.01,
            },
            {
                maxX: end - 0.055,
                minX: end - 0.13,
                width: roofWidth,
                y: ROOF_TOP,
            },
        ).translate(0, 0, centerZ),
        ...Array.from({ length: paneCount }, (_, index) =>
            box(
                GLASS,
                [0.012, 0.11, paneWidth - 0.03],
                [
                    glassX,
                    ROOF_TOP - 0.105,
                    centerZ + (index - (paneCount - 1) / 2) * paneWidth,
                ],
            ),
        ),
        ...[-0.45, 0.05, 0.55].map((z) =>
            // Seams run down the slope of the roof.
            box(
                ROOF_LIGHT,
                [end - start - 0.12, 0.014, 0.022],
                [
                    (start + end) / 2 - 0.06,
                    (WORKSHOP_HEIGHT + ROOF_TOP) / 2,
                    centerZ + z - 0.05,
                ],
                Math.atan2(
                    ROOF_TOP - WORKSHOP_HEIGHT + 0.01,
                    end - start - 0.1,
                ),
            ),
        ),
    ];
}

function createGarageDoorParts(x: number): readonly BufferGeometry[] {
    const ribCount: number = 5;
    const doorHeight: number = 0.42;

    return [
        block(ACCENT, [0.8, 0.46, 0.03], [x, 0.23, FRONT - 0.004]),
        block(
            DOOR,
            [0.71, doorHeight, 0.03],
            [x, doorHeight / 2, FRONT - 0.012],
        ),
        ...Array.from({ length: ribCount }, (_, index) =>
            box(
                PLINTH,
                [0.69, 0.01, 0.006],
                [x, 0.035 + (index * doorHeight) / ribCount, FRONT - 0.029],
            ),
        ),
        ...[-0.21, 0, 0.21].map((offset) =>
            box(GLASS, [0.15, 0.05, 0.006], [x + offset, 0.327, FRONT - 0.029]),
        ),
        // Yellow bollards protect the door frame.
        ...[-0.43, 0.43].map((offset) =>
            cylinder(
                sceneColors.serviceVehiclePaint,
                0.018,
                0.11,
                [x + offset, 0.055, FRONT - 0.06],
                10,
                'y',
            ),
        ),
    ];
}

/** Creates the lower office with a terrace roof, windows, and an awning. */
function createOfficeParts(): readonly BufferGeometry[] {
    const width: number = RIGHT - OFFICE_LEFT;
    const centerX: number = (OFFICE_LEFT + RIGHT) / 2;
    const depth: number = DEPOT_BUILDING.depth - 0.1;
    const centerZ: number = DEPOT_BUILDING.centerZ;
    const front: number = centerZ - depth / 2;
    const doorX: number = centerX - 0.24;
    const windowX: number = centerX + 0.16;

    return [
        block(
            PLINTH,
            [width + 0.02, 0.08, depth + 0.03],
            [centerX, 0.04, centerZ],
        ),
        block(
            WALL,
            [width, OFFICE_HEIGHT, depth],
            [centerX, OFFICE_HEIGHT / 2, centerZ],
        ),
        // A parapet surrounds the terrace roof.
        block(
            ROOF,
            [width + 0.06, 0.06, depth + 0.08],
            [centerX, OFFICE_HEIGHT + 0.005, centerZ],
        ),
        block(
            ROOF_LIGHT,
            [width - 0.06, 0.012, depth - 0.04],
            [centerX, OFFICE_HEIGHT + 0.035, centerZ],
        ),
        // Ventilation units and a skylight.
        block(DOOR, [0.24, 0.12, 0.24], [centerX + 0.12, 0.6, centerZ + 0.45]),
        cylinder(
            DARK,
            0.085,
            0.008,
            [centerX + 0.12, 0.663, centerZ + 0.45],
            14,
            'y',
        ),
        block(DOOR, [0.38, 0.05, 0.42], [centerX, 0.56, centerZ - 0.25]),
        block(GLASS, [0.32, 0.02, 0.36], [centerX, 0.582, centerZ - 0.25]),
        // Front.
        block(DARK, [0.19, 0.33, 0.02], [doorX, 0.165, front - 0.004]),
        block(ROOF, [0.16, 0.31, 0.02], [doorX, 0.155, front - 0.01]),
        box(GLASS, [0.1, 0.12, 0.006], [doorX, 0.225, front - 0.021]),
        block(DOOR, [0.4, 0.21, 0.02], [windowX, 0.26, front - 0.004]),
        box(GLASS, [0.165, 0.16, 0.01], [windowX - 0.09, 0.26, front - 0.013]),
        box(GLASS, [0.165, 0.16, 0.01], [windowX + 0.09, 0.26, front - 0.013]),
        block(
            ACCENT,
            [width - 0.06, 0.026, 0.17],
            [centerX, 0.405, front - 0.075],
        ),
        // Side windows look at the parked fleet.
        ...[-0.42, 0.02, 0.46].flatMap((z) => [
            block(DOOR, [0.02, 0.2, 0.3], [RIGHT + 0.004, 0.28, centerZ + z]),
            box(GLASS, [0.01, 0.15, 0.25], [RIGHT + 0.014, 0.28, centerZ + z]),
        ]),
    ];
}

/** Creates barrels, a pallet, and spare cones between office and parking. */
function createStorageParts(): readonly BufferGeometry[] {
    const x: number = RIGHT + 0.24;

    return [
        ...(
            [
                [ACCENT, -0.075, 1.95],
                [ROOF, 0.075, 1.97],
                [ACCENT, 0.03, 1.82],
            ] as const
        ).flatMap(([color, offset, z]) => [
            cylinder(color, 0.062, 0.15, [x + offset, 0.075, z], 14, 'y'),
            cylinder(METAL, 0.052, 0.006, [x + offset, 0.152, z], 14, 'y'),
        ]),
        ...[-0.09, 0, 0.09].map((offset) =>
            box(
                sceneColors.foliageTrunk,
                [0.05, 0.025, 0.3],
                [x + offset, 0.0125, 1.4],
            ),
        ),
        block(sceneColors.serviceCargo, [0.24, 0.11, 0.26], [x, 0.08, 1.4]),
        block(DOOR, [0.24, 0.05, 0.12], [x, 0.16, 1.35]),
        ...[0.95, 1.12].map((z) =>
            createWorkZoneObjectGeometry('traffic-cone').translate(
                x + 0.04,
                0,
                z,
            ),
        ),
    ];
}

/** Creates the planted bed between both gates. */
function createPlantingParts(): readonly BufferGeometry[] {
    const z: number = -DEPOT_LOT.depth / 2 + 0.24;
    const { foliageDark, foliageLight } = sceneColors;

    return [
        block(sceneColors.roadCurbTop, [4.3, 0.05, 0.32], [0, 0.025, z]),
        block(sceneColors.ground, [4.2, 0.03, 0.22], [0, 0.043, z]),
        ...(
            [
                [-1.85, 0.18, foliageDark],
                [-1.2, 0.2, foliageLight],
                [-0.98, 0.15, foliageDark],
                [0.95, 0.16, foliageLight],
                [1.16, 0.2, foliageDark],
                [1.9, 0.17, foliageLight],
            ] as const
        ).map(([x, size, color]) =>
            foliage(
                color,
                [size * 1.15, size * 0.85, size],
                [x, 0.05 + size * 0.3, z],
            ),
        ),
        ...createTreeParts(-1.55, z, 0.95),
        ...createTreeParts(1.55, z, 1.08),
        // The board shows the colours of the road service.
        ...[-0.26, 0.26].map((x) =>
            box(DARK, [0.025, 0.28, 0.025], [x, 0.14, z]),
        ),
        block(WALL, [0.66, 0.2, 0.035], [0, 0.26, z]),
        box(ACCENT, [0.6, 0.05, 0.039], [0, 0.2, z]),
        ...[-0.18, 0, 0.18].map((x) =>
            box(ROOF, [0.12, 0.06, 0.039], [x, 0.285, z]),
        ),
    ];
}

function createTreeParts(
    x: number,
    z: number,
    scale: number,
): readonly BufferGeometry[] {
    const { foliageDark, foliageLight, foliageTrunk } = sceneColors;

    return [
        cylinder(foliageTrunk, 0.024, 0.24, [x, 0.14, z], 8, 'y', 0.018),
        foliage(
            foliageDark,
            [0.32 * scale, 0.27 * scale, 0.31 * scale],
            [x, 0.33, z],
        ),
        foliage(
            foliageLight,
            [0.24 * scale, 0.21 * scale, 0.23 * scale],
            [x + 0.02, 0.33 + 0.12 * scale, z - 0.01],
        ),
    ];
}

function createBorderParts(): readonly BufferGeometry[] {
    const halfWidth: number = DEPOT_LOT.width / 2;
    const halfDepth: number = DEPOT_LOT.depth / 2;
    const sideX: number = halfWidth - BORDER_WIDTH / 2;
    const endZ: number = halfDepth - BORDER_WIDTH / 2;
    const y: number = BORDER_HEIGHT / 2;
    const halfGate: number = DEPOT_GATE_WIDTH / 2;
    const { entrance, exit } = DEPOT_GATE_CENTERS;
    const frontRanges: readonly (readonly [number, number])[] = [
        [-halfWidth, entrance - halfGate],
        [entrance + halfGate, exit - halfGate],
        [exit + halfGate, halfWidth],
    ];
    const color: string = sceneColors.roadCurbTop;

    return [
        ...[-sideX, sideX].map((x) =>
            block(
                color,
                [BORDER_WIDTH, BORDER_HEIGHT, DEPOT_LOT.depth],
                [x, y, 0],
            ),
        ),
        block(
            color,
            [DEPOT_LOT.width, BORDER_HEIGHT, BORDER_WIDTH],
            [0, y, endZ],
        ),
        ...frontRanges.map(([start, end]) =>
            block(
                color,
                [end - start, BORDER_HEIGHT, BORDER_WIDTH],
                [(start + end) / 2, y, -endZ],
            ),
        ),
        // Gate posts make both openings visible from above.
        ...[entrance, exit].flatMap((center) =>
            [-1, 1].flatMap((side) => {
                const x: number = center + side * (halfGate + 0.035);

                return [
                    block(WALL, [0.09, 0.17, 0.09], [x, 0.085, -endZ]),
                    block(ACCENT, [0.1, 0.035, 0.1], [x, 0.18, -endZ]),
                ];
            }),
        ),
    ];
}

function createMarkingParts(): BufferGeometry[] {
    const { centerX, centerZ, depth, width } = DEPOT_PARKING;
    const left: number = centerX - width / 2;
    const y: number = DEPOT_LOT_ELEVATION + 0.006;
    const color: string = sceneColors.roadMarking;

    return [
        ...Array.from({ length: DEPOT_PARKING_SPACE_COUNT + 1 }, (_, index) =>
            box(
                color,
                [LINE_WIDTH, LINE_THICKNESS, depth],
                [
                    left + (index * width) / DEPOT_PARKING_SPACE_COUNT,
                    y,
                    centerZ,
                ],
            ),
        ),
        box(
            color,
            [width + LINE_WIDTH, LINE_THICKNESS, LINE_WIDTH],
            [centerX, y, centerZ + depth / 2],
        ),
    ];
}
