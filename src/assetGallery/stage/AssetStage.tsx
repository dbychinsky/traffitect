import { Canvas, useFrame } from '@react-three/fiber';
import {
    memo,
    useMemo,
    useRef,
    useState,
    type ReactElement,
    type RefObject,
} from 'react';
import {
    Box3,
    PCFShadowMap,
    PerspectiveCamera,
    Vector3,
    type Group,
} from 'three';
import type { Asset, AssetFocus } from '#/assetGallery/registry/assetTypes';
import { sceneLook } from '#/scene/look/sceneLook';
import { ASSETS } from '#/assetGallery/registry/assetRegistry';
import { AssetPreview } from '#/assetGallery/stage/AssetPreview';
import {
    getCameraDirection,
    hasSameModel,
    isBlinking,
    type AssetLook,
} from '#/assetGallery/stage/assetLook';
import type { AssetPreviewOptions } from '#/assetGallery/stage/assetPreviewOptions';
import {
    countTriangles,
    frameBounds,
    getVisibleBounds,
    isModelFading,
    isModelLoaded,
} from '#/assetGallery/stage/modelInspection';
import {
    getNextAssetId,
    getLook,
    useThumbnailStore,
    type AssetPicture,
    type LivePicture,
} from '#/assetGallery/stage/thumbnailStore';
import {
    createWireframeMaterials,
    type WireframeMaterials,
} from '#/assetGallery/stage/wireframeMaterials';
import {
    CAMERA_FAR_CLIP,
    CAMERA_FIELD_OF_VIEW,
} from '#/scene/camera/cameraConstants';
import { GalleryGround } from '#/assetGallery/stage/GalleryGround';
import { SceneErrorBoundary } from '#/scene/SceneErrorBoundary';
import { SceneLighting } from '#/scene/SceneLighting';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';
import { VEHICLE_LAMPS_OFF } from '#/scene/vehicles/models/vehicleSignalLamps';

/** The same output as in the game, see `CityScene`. */
const RENDERER_OPTIONS = {
    toneMapping: sceneLook.toneMapping,
    toneMappingExposure: sceneLook.exposure,
} as const;
const SHADOW_OPTIONS = { type: PCFShadowMap } as const;

/** Shares of the camera distance that keep thin road layers apart. */
const NEAR_CLIP_SHARE: number = 0.03;

/** Position from which every model is inside the view. */
const FIRST_CAMERA_POSITION: readonly [number, number, number] = [2, 2, 5];
/**
 * Frames that a picture needs. The light follows the camera of the previous
 * frame. Signs and road objects also choose their instances from that camera.
 */
const PICTURE_FRAMES = { fixed: 2, instanced: 6 } as const;
/** Longest time that a card waits for a font or a texture. */
const PICTURE_TIMEOUT_SECONDS: number = 4;
/** Keeps the pictures sharp on the wide cards of three in a row. */
const PICTURE_PIXEL_RATIO: number = 2;
const PICTURE_QUALITY: number = 0.85;

/**
 * Owns the only WebGL context of the gallery.
 *
 * It draws the card that the user changes, then the requested card pictures one
 * after another, and then stops.
 */
export function AssetStage(): ReactElement {
    const requestedId: string | undefined = useThumbnailStore(getNextAssetId);
    const requested: Asset | undefined = ASSETS.find(
        ({ id }) => id === requestedId,
    );

    return (
        <Canvas
            camera={{ far: CAMERA_FAR_CLIP, fov: CAMERA_FIELD_OF_VIEW }}
            dpr={PICTURE_PIXEL_RATIO}
            frameloop={requested === undefined ? 'never' : 'always'}
            gl={RENDERER_OPTIONS}
            shadows={SHADOW_OPTIONS}
        >
            <color attach="background" args={[sceneLook.surfaces.ground]} />
            <SceneLighting />
            <GalleryGround />
            {requested === undefined ? null : (
                <CardAsset key={requested.id} asset={requested} />
            )}
        </Canvas>
    );
}

/** Draws the pictures of a card once, or live while it changes. */
function CardAsset({ asset }: { readonly asset: Asset }): ReactElement {
    const { id } = asset;
    const look: AssetLook = useThumbnailStore((state) => getLook(state, asset));
    const { isWireframe, options } = look;
    /** Contains the finished picture while the one with dark lamps is drawn. */
    const [lit, setLit] = useState<Omit<AssetPicture, 'unlitImage'> | null>(
        null,
    );
    const isUnlit: boolean = lit?.look === look;
    const shownOptions: AssetPreviewOptions = useMemo(
        () => (isUnlit ? switchOffBlinkingLamps(options) : options),
        [isUnlit, options],
    );
    const model = useRef<Group>(null);
    const progress = useRef<PictureProgress>({
        bounds: null,
        frames: 0,
        isDone: false,
        look,
        seconds: 0,
        triangleCount: 0,
    });
    const wireframes: WireframeMaterials = useMemo(
        () => createWireframeMaterials(),
        [],
    );
    useResourceDisposal(wireframes, disposeResource);

    useFrame(({ camera, gl, scene }, deltaSeconds) => {
        const { current } = progress;
        const {
            complete,
            countTriangles: setTriangleCount,
            live,
        } = useThumbnailStore.getState();
        const livePicture: LivePicture | null =
            live?.assetId === id ? live : null;
        followLook(current, look);
        const root: Group | null = model.current;
        if (
            (current.isDone && !isUnlit) ||
            root === null ||
            !(camera instanceof PerspectiveCamera)
        ) {
            return;
        }
        if (current.seconds === 0) {
            current.seconds = Math.max(deltaSeconds, Number.EPSILON);
            moveToStart(camera);
            if (!hasFixedGeometry(asset)) return;
        }
        current.seconds += deltaSeconds;
        const isReady: boolean = updateProgress(current, asset, root);
        if (current.bounds !== null) {
            placeCamera(camera, current.bounds, asset, look);
        }
        const render = (): void => gl.render(scene, camera);
        if (isWireframe) wireframes.render(root, render);
        else render();
        if (!isReady) return;

        // The canvas keeps its picture only until the end of this frame.
        const takePicture = (): string =>
            gl.domElement.toDataURL('image/webp', PICTURE_QUALITY);
        if (lit !== null && isUnlit) {
            setLit(null);
            void storePicture(
                asset,
                { ...lit, unlitImage: takePicture() },
                complete,
            );

            return;
        }
        const triangleCount: number = countTriangles(root);
        if (triangleCount !== current.triangleCount) {
            current.triangleCount = triangleCount;
            setTriangleCount(id, triangleCount);
        }
        if (livePicture !== null) {
            copyPicture(gl.domElement, livePicture.canvas);
            if (livePicture.isHeld) return;
        }
        current.isDone = true;
        const picture = { image: takePicture(), look };
        if (isBlinking(look)) setLit(picture);
        else
            void storePicture(
                asset,
                { ...picture, unlitImage: null },
                complete,
            );
    }, 1);

    return <ModelGroup asset={asset} modelRef={model} options={shownOptions} />;
}

/** Stores pictures after they are decoded, so they appear without a flash. */
async function storePicture(
    asset: Asset,
    picture: AssetPicture,
    complete: (asset: Asset, picture: AssetPicture) => void,
): Promise<void> {
    await Promise.allSettled(
        [picture.image, picture.unlitImage].map((source) => {
            const image: HTMLImageElement = new Image();
            image.src = source ?? picture.image;

            return image.decode();
        }),
    );
    complete(asset, picture);
}

function switchOffBlinkingLamps(
    options: AssetPreviewOptions,
): AssetPreviewOptions {
    const { beaconLeft, brake } = options.lamps;

    return {
        ...options,
        lamps: {
            ...VEHICLE_LAMPS_OFF,
            // The two sides of the beacons flash in turn.
            beaconRight: beaconLeft,
            beaconWhite: beaconLeft,
            brake,
        },
    };
}

/** Contains the state of one card picture. */
interface PictureProgress {
    bounds: Box3 | null;
    /** Frames since the model has all its parts. */
    frames: number;
    isDone: boolean;
    look: AssetLook;
    seconds: number;
    triangleCount: number;
}

/** Starts another picture when the user has changed the card. */
function followLook(progress: PictureProgress, look: AssetLook): void {
    const { look: previous } = progress;
    if (previous === look) return;

    progress.isDone = false;
    progress.look = look;
    if (hasSameModel(previous, look)) return;

    // The model has changed, so its bounds and parts have to settle again.
    progress.frames = 0;
    progress.seconds = Number.EPSILON;
    progress.triangleCount = 0;
}

/**
 * Follows the bounds of a model until all its parts are visible. The bounds
 * then stay the same, so a rotation is smooth.
 */
function updateProgress(
    progress: PictureProgress,
    asset: Asset,
    root: Group,
): boolean {
    const frameCount: number = hasFixedGeometry(asset)
        ? PICTURE_FRAMES.fixed
        : PICTURE_FRAMES.instanced;
    if (progress.frames >= frameCount) return true;

    progress.bounds = getAssetBounds(asset, root);
    progress.frames =
        progress.bounds === null || isModelFading(root) || !isModelLoaded(root)
            ? 0
            : progress.frames + 1;

    return (
        progress.frames >= frameCount ||
        progress.seconds > PICTURE_TIMEOUT_SECONDS
    );
}

function copyPicture(
    source: HTMLCanvasElement,
    target: HTMLCanvasElement | null,
): void {
    if (target === null) return;

    if (target.width !== source.width || target.height !== source.height) {
        target.width = source.width;
        target.height = source.height;
    }
    target.getContext('2d')?.drawImage(source, 0, 0);
}

/** A rotation changes only the camera, so the model does not render again. */
const ModelGroup = memo(function ModelGroup({
    asset,
    modelRef,
    options,
}: {
    readonly asset: Asset;
    readonly modelRef: RefObject<Group | null>;
    readonly options: AssetPreviewOptions;
}): ReactElement {
    return (
        <group ref={modelRef} name={`asset:${asset.id}`}>
            <SceneErrorBoundary label={asset.name} resetKey={asset.id}>
                <AssetPreview asset={asset} options={options} />
            </SceneErrorBoundary>
        </group>
    );
});

/** Returns whether the preview itself selects the geometry of the model. */
function hasFixedGeometry({ model: { kind } }: Asset): boolean {
    return kind === 'lod' || kind === 'vehicle';
}

/** Returns null while the model has no visible parts. */
function getAssetBounds({ focus }: Asset, root: Group): Box3 | null {
    const bounds: Box3 =
        focus === undefined ? getVisibleBounds(root) : getFocusBounds(focus);

    return bounds.isEmpty() || root.children.length === 0 ? null : bounds;
}

function placeCamera(
    camera: PerspectiveCamera,
    bounds: Box3,
    asset: Asset,
    look: AssetLook,
): void {
    const { distance, position, target } = frameBounds(
        bounds,
        getCameraDirection(asset, look),
        camera,
    );
    camera.near = distance * look.zoom * NEAR_CLIP_SHARE;
    camera.updateProjectionMatrix();
    camera.position.lerpVectors(target, position, look.zoom);
    camera.lookAt(target);
    camera.updateMatrixWorld();
}

/** Shows the whole model before its bounds are known. */
function moveToStart(camera: PerspectiveCamera): void {
    camera.position.set(...FIRST_CAMERA_POSITION);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
}

function getFocusBounds({ radius, x, z }: AssetFocus): Box3 {
    return new Box3(
        new Vector3(x - radius, 0, z - radius),
        new Vector3(x + radius, 0.1, z + radius),
    );
}
