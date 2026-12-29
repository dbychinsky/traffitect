import {
    DoubleSide,
    MeshBasicMaterial,
    Path,
    PlaneGeometry,
    Shape,
    ShapeGeometry,
    Vector2,
    type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TrafficSignPresentation } from '#/config/regions/trafficSignPresentation';
import type { SpeedLimitSignSize } from '#/roads/speedLimitSigns';
import {
    SPEED_LIMIT_SIGN_FACES,
    TRAFFIC_SIGN_DIMENSIONS,
} from '#/roads/trafficSignDimensions';
import type { DetailLimits } from '#/scene/lod/detailLevels';
import type { LodMagnification } from '#/scene/lod/lodInstances';
import type { LodModel } from '#/scene/lod/lodModel';
import { assembleModel, box, cylinder, paint } from '#/scene/models/modelParts';
import { sceneColors } from '#/shared/theme/colors';

/** Height of the middle of a sign face, in the units of a sign model. */
export const SIGN_FACE_HEIGHT: number = 1.35;
export const SIGN_POLE_HEIGHT: number = 1.42;
export const SIGN_FACE_OFFSET: number = 0.04;
/** Height of the plate below a pedestrian crossing sign. */
const PLATE_OFFSET: number = -0.46;
const ARROW_OFFSET: number = -0.28;
const LEGEND_LAYER: number = 0.012;

/**
 * Detail limits of signs. A sign has real text only while its letters are at
 * least four pixels high.
 */
export const SIGN_DETAIL_LIMITS: DetailLimits = [130, 30];

/** Keeps the shape and the colour of a sign readable on the whole map. */
export const SIGN_MAGNIFICATION: LodMagnification = {
    maximum: 1.8,
    pixelsPerUnit: 38,
};

/** Signs have the exact colours of the region, without light. */
export const signFaceMaterial: MeshBasicMaterial = new MeshBasicMaterial({
    side: DoubleSide,
    vertexColors: true,
});

type SignOutline = TrafficSignPresentation['shape'] | 'diamond' | 'rectangle';
type FaceSize = readonly [width: number, height: number];

const COMMON_FACE_SIZE: FaceSize = [0.44, 0.44];

/** Contains the two models of one sign, which need different materials. */
export interface SignModels {
    readonly face: LodModel;
    readonly post: LodModel;
}

const models: Map<string, SignModels> = new Map();

/** Returns the shared models of a STOP or YIELD sign without its text. */
export function getTrafficSignModels(
    presentation: TrafficSignPresentation,
): SignModels {
    const { faceColor, labelColor, shape } = presentation;

    return getSignModels(`${shape}:${faceColor}:${labelColor}`, shape, () => {
        const isOctagon: boolean = shape === 'octagon';
        const white: string = sceneColors.roadSignWhite;
        const middle: string = isOctagon ? faceColor : white;
        const full: readonly BufferGeometry[] = [
            createRing(shape, 0.27, 0.235, faceColor),
            createRing(shape, 0.235, 0.205, white),
            createRing(shape, 0.205, 0, middle),
        ];

        return {
            0: full,
            // A bar replaces the letters that are too small to read.
            1: [
                ...full.map((part) => part.clone()),
                createBar(labelColor, [0.29, 0.07], 0),
            ],
            // A wider border survives a face of a few pixels.
            2: [
                createRing(shape, 0.27, 0.205, isOctagon ? white : faceColor),
                createRing(shape, 0.205, 0, middle),
            ],
        };
    });
}

/** Returns the shared models of a pedestrian crossing sign without its text. */
export function getPedestrianSignModels(): SignModels {
    return getSignModels('pedestrian', 'diamond', () => {
        const {
            pedestrianSignFace,
            pedestrianSignLegend,
            pedestrianSignPlate,
        } = sceneColors;
        const createFace = (): readonly BufferGeometry[] => [
            createRing('diamond', 0.3, 0, pedestrianSignFace),
            createBar(
                pedestrianSignPlate,
                [TRAFFIC_SIGN_DIMENSIONS.pedestrianPlateWidth, 0.18],
                PLATE_OFFSET,
            ),
        ];

        return {
            0: createFace(),
            1: [
                ...createFace(),
                createBar(pedestrianSignLegend, [0.2, 0.08], 0),
                createBar(pedestrianSignLegend, [0.03, 0.1], ARROW_OFFSET),
            ],
            2: createFace(),
        };
    });
}

/** Returns the shared models of a speed limit sign without its text. */
export function getSpeedLimitSignModels(size: SpeedLimitSignSize): SignModels {
    const face: FaceSize = SPEED_LIMIT_SIGN_FACES[size];
    const [width, height] = face;

    return getSignModels(
        `speed-limit:${size}`,
        'rectangle',
        () => {
            const { roadSignLegend, roadSignWhite } = sceneColors;
            const createFace = (borderWidth: number): BufferGeometry[] => [
                createFrame(face, 0, width * 0.04, roadSignWhite),
                createFrame(face, width * 0.04, borderWidth, roadSignLegend),
                createBar(
                    roadSignWhite,
                    [
                        width * 0.92 - 2 * borderWidth,
                        height - width * 0.08 - 2 * borderWidth,
                    ],
                    0,
                    0,
                ),
            ];

            return {
                0: createFace(width * 0.035),
                // Bars replace the two words and the number.
                1: [
                    ...createFace(width * 0.035),
                    createBar(
                        roadSignLegend,
                        [width * 0.62, height * 0.07],
                        height * 0.31,
                    ),
                    createBar(
                        roadSignLegend,
                        [width * 0.5, height * 0.07],
                        height * 0.15,
                    ),
                    createBar(
                        roadSignLegend,
                        [width * 0.56, height * 0.28],
                        height * -0.17,
                    ),
                ],
                2: createFace(width * 0.08),
            };
        },
        face,
    );
}

function getSignModels(
    key: string,
    outline: SignOutline,
    createFaces: () => Readonly<Record<0 | 1 | 2, readonly BufferGeometry[]>>,
    size: FaceSize = COMMON_FACE_SIZE,
): SignModels {
    const existing: SignModels | undefined = models.get(key);
    if (existing !== undefined) return existing;

    const faces = createFaces();
    const shadow: BufferGeometry = createShadowGeometry(outline, size);
    const created: SignModels = {
        face: {
            key: `sign-face:${key}`,
            levels: {
                0: mergeFace(faces[0]),
                1: mergeFace(faces[1]),
                2: mergeFace(faces[2]),
            },
            shadow: null,
        },
        post: {
            key: 'sign-post',
            levels: { 0: createPost(8), 1: createPost(5), 2: createPost(4) },
            shadow: {
                far: shadow,
                key: `sign:${outline}:${size.join()}`,
                near: shadow,
            },
        },
    };
    models.set(key, created);

    return created;
}

function createPost(segments: number): BufferGeometry {
    return assembleModel([
        cylinder(
            sceneColors.roadSignPost,
            TRAFFIC_SIGN_DIMENSIONS.stopYieldPoleRadius,
            SIGN_POLE_HEIGHT,
            [0, SIGN_POLE_HEIGHT / 2, 0],
            segments,
            'y',
        ),
    ]);
}

/** Creates the post with a closed face, because a plane casts no shadow. */
function createShadowGeometry(
    outline: SignOutline,
    size: FaceSize,
): BufferGeometry {
    const { roadSignPost } = sceneColors;
    const face: BufferGeometry = box(roadSignPost, [...size, 0.02], [0, 0, 0]);
    if (outline === 'diamond') face.rotateZ(Math.PI / 4);

    return assembleModel([
        createPost(4),
        face.translate(0, SIGN_FACE_HEIGHT, SIGN_FACE_OFFSET),
    ]);
}

function mergeFace(parts: readonly BufferGeometry[]): BufferGeometry {
    const geometry: BufferGeometry = mergeGeometries([...parts]);
    parts.forEach((part) => part.dispose());

    return geometry.translate(0, SIGN_FACE_HEIGHT, SIGN_FACE_OFFSET);
}

/**
 * Creates one colour of a sign face.
 *
 * The colours lie side by side instead of on top of each other, so they cannot
 * flicker at a distance.
 */
function createRing(
    outline: SignOutline,
    outer: number,
    inner: number,
    color: string,
): BufferGeometry {
    const shape: Shape = new Shape(getOutlinePoints(outline, outer));
    if (inner > 0) {
        shape.holes.push(new Path(getOutlinePoints(outline, inner)));
    }

    return paint(new ShapeGeometry(shape), color);
}

/** Creates a rectangular frame. The inset is measured from the sign edge. */
function createFrame(
    [width, height]: FaceSize,
    inset: number,
    frameWidth: number,
    color: string,
): BufferGeometry {
    const createCorners = (margin: number): Vector2[] => {
        const x: number = width / 2 - margin;
        const y: number = height / 2 - margin;

        return [
            new Vector2(-x, -y),
            new Vector2(x, -y),
            new Vector2(x, y),
            new Vector2(-x, y),
        ];
    };
    const shape: Shape = new Shape(createCorners(inset));
    shape.holes.push(new Path(createCorners(inset + frameWidth)));

    return paint(new ShapeGeometry(shape), color);
}

function createBar(
    color: string,
    [width, height]: FaceSize,
    y: number,
    layer: number = LEGEND_LAYER,
): BufferGeometry {
    return paint(
        new PlaneGeometry(width, height).translate(0, y, layer),
        color,
    );
}

function getOutlinePoints(outline: SignOutline, radius: number): Vector2[] {
    if (outline === 'octagon') {
        return Array.from({ length: 8 }, (_, index) => {
            const angle: number = Math.PI / 8 + (index * Math.PI) / 4;

            return new Vector2(
                Math.cos(angle) * radius,
                Math.sin(angle) * radius,
            );
        });
    }
    if (outline === 'diamond') {
        return [
            new Vector2(0, radius),
            new Vector2(-radius, 0),
            new Vector2(0, -radius),
            new Vector2(radius, 0),
        ];
    }

    return [
        new Vector2(0, -radius),
        new Vector2(radius, radius * 0.8),
        new Vector2(-radius, radius * 0.8),
    ];
}
