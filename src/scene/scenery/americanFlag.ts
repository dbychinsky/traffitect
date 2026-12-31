import { PlaneGeometry, type BufferGeometry } from 'three';
import {
    blob,
    block,
    box,
    cylinder,
    getModelDetail,
    paint,
} from '#/scene/models/modelParts';
import { sceneColors } from '#/shared/theme/colors';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Parts = readonly BufferGeometry[];

export const FLAG_WIDTH: number = 0.46;
export const FLAG_POLE_GAP: number = 0.015;
export const FLAG_ATTACHMENT_HEIGHT: number = 1.7;
const FLAG_HEIGHT: number = 0.26;
const STRIPE_HEIGHT: number = FLAG_HEIGHT / 13;
const CANTON_WIDTH: number = 0.19;
const CANTON_HEIGHT: number = STRIPE_HEIGHT * 7;

/** Creates a flagpole with a flag facing both sides of the street. */
export function createFlagpole(x: number, z: number): Parts {
    const height: number = 1.75;
    return [
        block(sceneColors.sceneryConcrete, [0.2, 0.08, 0.2], [x, 0.08, z]),
        cylinder(
            sceneColors.serviceMetal,
            0.017,
            height,
            [x, height / 2, z],
            6,
            'y',
            0.012,
        ),
        blob(
            sceneColors.serviceMetal,
            [0.05, 0.05, 0.05],
            [x, height + 0.01, z],
        ),
    ];
}

/** Creates a subdivided flag cloth relative to the pole. */
export function createFlagCloth(): BufferGeometry {
    const parts: Parts = createWindFlagParts().map((part) =>
        part.translate(
            -FLAG_WIDTH / 2 - FLAG_POLE_GAP,
            FLAG_ATTACHMENT_HEIGHT - FLAG_HEIGHT / 2,
            0,
        ),
    );
    const geometry: BufferGeometry = mergeGeometries([...parts]);
    parts.forEach((part) => part.dispose());
    return geometry;
}

function createWindFlagParts(): Parts {
    const cantonX: number = (FLAG_WIDTH - CANTON_WIDTH) / 2;
    const cantonY: number = (FLAG_HEIGHT - CANTON_HEIGHT) / 2;

    return [-1, 1].flatMap((side) => [
        createFlagPlane(
            sceneColors.roadSignRed,
            FLAG_WIDTH,
            FLAG_HEIGHT,
            0,
            0,
            side * 0.007,
            side,
            12,
        ),
        ...Array.from({ length: 6 }, (_, index) =>
            createFlagPlane(
                sceneColors.policePanelWhite,
                FLAG_WIDTH,
                STRIPE_HEIGHT,
                0,
                FLAG_HEIGHT / 2 - (index * 2 + 1.5) * STRIPE_HEIGHT,
                side * 0.009,
                side,
                12,
            ),
        ),
        createFlagPlane(
            sceneColors.ambulanceEmblem,
            CANTON_WIDTH,
            CANTON_HEIGHT,
            cantonX,
            cantonY,
            side * 0.012,
            side,
            6,
        ),
        ...createStars(cantonX, cantonY, side),
    ]);
}

function createFlagPlane(
    color: string,
    width: number,
    height: number,
    x: number,
    y: number,
    z: number,
    side: number,
    segments: number,
): BufferGeometry {
    return paint(
        new PlaneGeometry(width, height, segments)
            .rotateY(side < 0 ? Math.PI : 0)
            .translate(x, y, z),
        color,
    );
}

/** Creates a two-sided miniature flag centered on the origin. */
export function createAmericanFlag(): Parts {
    const cantonX: number = (FLAG_WIDTH - CANTON_WIDTH) / 2;
    const cantonY: number = (FLAG_HEIGHT - CANTON_HEIGHT) / 2;
    return [
        box(
            sceneColors.roadSignRed,
            [FLAG_WIDTH, FLAG_HEIGHT, 0.014],
            [0, 0, 0],
        ),
        ...[-1, 1].flatMap((side) => [
            ...Array.from({ length: 6 }, (_, index) =>
                box(
                    sceneColors.policePanelWhite,
                    [FLAG_WIDTH, STRIPE_HEIGHT, 0.002],
                    [
                        0,
                        FLAG_HEIGHT / 2 - (index * 2 + 1.5) * STRIPE_HEIGHT,
                        side * 0.008,
                    ],
                ),
            ),
            box(
                sceneColors.ambulanceEmblem,
                [CANTON_WIDTH, CANTON_HEIGHT, 0.004],
                [cantonX, cantonY, side * 0.01],
            ),
            ...createStars(cantonX, cantonY, side),
        ]),
    ];
}

function createStars(x: number, y: number, side: number): Parts {
    if (getModelDetail() !== 0) return [];
    return Array.from({ length: 50 }, (_, index) =>
        paint(
            new PlaneGeometry(0.008, 0.008)
                .rotateY(side < 0 ? Math.PI : 0)
                .translate(
                    x - 0.0765 + (index % 10) * 0.017,
                    y - 0.045 + Math.floor(index / 10) * 0.0225,
                    side * 0.013,
                ),
            sceneColors.policePanelWhite,
        ),
    );
}
