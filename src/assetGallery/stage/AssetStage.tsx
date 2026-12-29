import { CameraControls, type CameraControlsImpl } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import {
    useEffect,
    useMemo,
    useRef,
    type ReactElement,
    type RefObject,
} from 'react';
import {
    Box3,
    NoToneMapping,
    Object3D,
    PCFShadowMap,
    PerspectiveCamera,
    Vector3,
    type Group,
} from 'three';
import type { Asset, AssetFocus } from '#/assetGallery/registry/assetTypes';
import { ASSETS } from '#/assetGallery/registry/assetRegistry';
import { AssetPreview } from '#/assetGallery/stage/AssetPreview';
import {
    getDefaultPreviewOptions,
    type AssetPreviewOptions,
} from '#/assetGallery/stage/assetPreviewOptions';
import {
    countTriangles,
    frameBounds,
    getVisibleBounds,
    isModelFading,
    isModelLoaded,
    type CameraFrame,
} from '#/assetGallery/stage/modelInspection';
import {
    useThumbnailStore,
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
import { sceneColors } from '#/shared/theme/colors';

/** The same output as in the game, see `CityScene`. */
const RENDERER_OPTIONS = { toneMapping: NoToneMapping } as const;
const SHADOW_OPTIONS = { type: PCFShadowMap } as const;

const DEFAULT_VIEW: readonly [number, number, number] = [1, 0.75, 1];
const CAMERA_DISTANCE_LIMITS = { maximum: 2.2, minimum: 0.3 } as const;
/** The camera stays above the ground. */
const MAXIMUM_POLAR_ANGLE: number = Math.PI / 2 - 0.03;
/** Shares of the camera distance that keep thin road layers apart. */
const NEAR_CLIP_SHARE: number = 0.03;

/** Position from which every model is inside the view. */
const FIRST_CAMERA_POSITION: readonly [number, number, number] = [2, 2, 5];
/**
 * Frames that place the camera again. Signs and road objects choose their
 * instances from the camera of the previous frame.
 */
const FRAMING_FRAMES: number = 5;
/** Frames that place the camera, the light, and the instances of a model. */
const THUMBNAIL_FRAMES: number = 6;
/** Longest time that a card waits for a font or a texture. */
const THUMBNAIL_TIMEOUT_SECONDS: number = 4;
const THUMBNAIL_PIXEL_RATIO: number = 1.5;
const THUMBNAIL_QUALITY: number = 0.85;

/** Lets the buttons of the viewer move the camera. */
export interface AssetCamera {
    readonly reset: () => void;
    readonly rotate: (radians: number) => void;
    /** A factor below one brings the camera closer. */
    readonly zoom: (factor: number) => void;
}

/** Describes the model in the viewer. */
export interface AssetView {
    readonly asset: Asset;
    readonly isWireframe: boolean;
    readonly options: AssetPreviewOptions;
}

interface AssetStageProps {
    readonly cameraRef: RefObject<AssetCamera | null>;
    readonly onTriangleCount: (count: number) => void;
    /** Without a view, the stage draws the pictures of the cards. */
    readonly view: AssetView | null;
}

/**
 * Owns the only WebGL context of the gallery.
 *
 * It shows the model of the viewer. While the viewer is closed, it draws the
 * card that the user rotates, then the requested card pictures one after another,
 * and then stops.
 */
export function AssetStage({
    cameraRef,
    onTriangleCount,
    view,
}: AssetStageProps): ReactElement {
    const requestedId: string | undefined = useThumbnailStore(
        (state) => state.live?.assetId ?? state.queue[0],
    );
    const requested: Asset | undefined = ASSETS.find(
        ({ id }) => id === requestedId,
    );

    return (
        <Canvas
            camera={{ far: CAMERA_FAR_CLIP, fov: CAMERA_FIELD_OF_VIEW }}
            dpr={view === null ? THUMBNAIL_PIXEL_RATIO : [1, 2]}
            frameloop={
                view === null && requested === undefined ? 'never' : 'always'
            }
            gl={RENDERER_OPTIONS}
            shadows={SHADOW_OPTIONS}
        >
            <color attach="background" args={[sceneColors.ground]} />
            <SceneLighting />
            <GalleryGround />
            {view !== null ? (
                <ViewedAsset
                    key={view.asset.id}
                    cameraRef={cameraRef}
                    view={view}
                    onTriangleCount={onTriangleCount}
                />
            ) : requested !== undefined ? (
                <CardAsset key={requested.id} asset={requested} />
            ) : null}
        </Canvas>
    );
}

function ViewedAsset({
    cameraRef,
    onTriangleCount,
    view: { asset, isWireframe, options },
}: AssetStageProps & { readonly view: AssetView }): ReactElement {
    const model = useRef<Group>(null);
    const controls = useRef<CameraControlsImpl>(null);
    const frame = useRef<CameraFrame | null>(null);
    const framing = useRef({ frames: 0, size: '' });
    const shownCount = useRef<number>(0);
    const wireframes: WireframeMaterials = useMemo(
        () => createWireframeMaterials(),
        [],
    );
    useResourceDisposal(wireframes, disposeResource);

    useEffect(() => {
        const moveToFrame = (isSmooth: boolean): void => {
            if (frame.current === null) return;
            const { position, target } = frame.current;
            void controls.current?.setLookAt(
                ...position.toArray(),
                ...target.toArray(),
                isSmooth,
            );
        };
        cameraRef.current = {
            reset: () => moveToFrame(true),
            rotate: (radians) =>
                void controls.current?.rotate(radians, 0, true),
            zoom: (factor) => {
                const { current } = controls;
                if (current !== null) {
                    void current.dollyTo(current.distance * factor, true);
                }
            },
        };

        return () => {
            cameraRef.current = null;
        };
    }, [cameraRef]);

    // The count belongs to one look. Flashing lamps must not change it.
    useEffect(() => {
        shownCount.current = 0;
    }, [asset, options]);

    useFrame(({ camera, size }) => {
        const sizeKey: string = `${size.width}x${size.height}`;
        if (
            model.current === null ||
            controls.current === null ||
            !(camera instanceof PerspectiveCamera)
        ) {
            return;
        }
        const { current } = framing;
        if (current.size !== sizeKey) {
            if (current.size === '') moveToStart(camera);
            framing.current = { frames: 0, size: sizeKey };

            return;
        }
        if (current.frames >= FRAMING_FRAMES) return;

        const bounds: Box3 | null = getAssetBounds(asset, model.current);
        if (bounds === null) return;

        frame.current = frameBounds(bounds, getViewDirection(asset), camera);

        if (!isModelFading(model.current)) current.frames += 1;
        const { distance, position, target } = frame.current;
        setNearClip(camera, distance);
        controls.current.minDistance =
            distance * CAMERA_DISTANCE_LIMITS.minimum;
        controls.current.maxDistance =
            distance * CAMERA_DISTANCE_LIMITS.maximum;
        void controls.current.setLookAt(
            ...position.toArray(),
            ...target.toArray(),
            false,
        );
    });

    // The first frames can contain another detail level.
    const isFramed = (root: Group): boolean =>
        framing.current.frames >= FRAMING_FRAMES && !isModelFading(root);

    useFrame(({ camera, gl, scene }) => {
        const root: Group | null = model.current;
        const render = (): void => gl.render(scene, camera);
        if (root === null || !isWireframe) {
            render();
        } else {
            wireframes.render(root, render);
        }
        if (root === null || !isFramed(root)) return;

        const count: number = countTriangles(root);
        if (count > shownCount.current) {
            shownCount.current = count;
            onTriangleCount(count);
        }
    }, 1);

    return (
        <>
            <CameraControls
                ref={controls}
                maxPolarAngle={MAXIMUM_POLAR_ANGLE}
            />
            <ModelGroup asset={asset} modelRef={model} options={options} />
        </>
    );
}

/** Draws the picture of a card once, or live while the user rotates it. */
function CardAsset({ asset }: { readonly asset: Asset }): ReactElement {
    const model = useRef<Group>(null);
    const progress = useRef<PictureProgress>({
        bounds: null,
        frames: 0,
        isDone: false,
        seconds: 0,
    });
    const options: AssetPreviewOptions = useMemo(
        () => getDefaultPreviewOptions(asset),
        [asset],
    );

    useFrame(({ camera, gl, scene }, deltaSeconds) => {
        const { current } = progress;
        const { angles, complete, live } = useThumbnailStore.getState();
        const livePicture: LivePicture | null =
            live?.assetId === asset.id ? live : null;
        if (livePicture?.isHeld) current.isDone = false;
        if (
            current.isDone ||
            model.current === null ||
            !(camera instanceof PerspectiveCamera)
        ) {
            return;
        }
        if (current.seconds === 0) {
            current.seconds = Math.max(deltaSeconds, Number.EPSILON);
            moveToStart(camera);

            return;
        }
        current.seconds += deltaSeconds;
        const isReady: boolean = updateProgress(current, asset, model.current);
        if (current.bounds !== null) {
            const frame: CameraFrame = frameBounds(
                current.bounds,
                getViewDirection(asset, angles.get(asset.id)),
                camera,
            );
            setNearClip(camera, frame.distance);
            camera.position.copy(frame.position);
            camera.lookAt(frame.target);
            camera.updateMatrixWorld();
        }
        gl.render(scene, camera);
        if (!isReady) return;

        // The canvas keeps its picture only until the end of this frame.
        if (livePicture !== null) {
            copyPicture(gl.domElement, livePicture.canvas);
            if (livePicture.isHeld) return;
        }
        current.isDone = true;
        const picture: HTMLImageElement = new Image();
        picture.src = gl.domElement.toDataURL('image/webp', THUMBNAIL_QUALITY);
        const finish = (): void => complete(asset.id, picture.src);
        // A decoded picture replaces the live one without a flash.
        void picture.decode().then(finish, finish);
    }, 1);

    return <ModelGroup asset={asset} modelRef={model} options={options} />;
}

/** Contains the state of one card picture. */
interface PictureProgress {
    bounds: Box3 | null;
    /** Frames since the model has all its parts. */
    frames: number;
    isDone: boolean;
    seconds: number;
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
    if (progress.frames >= THUMBNAIL_FRAMES) return true;

    progress.bounds = getAssetBounds(asset, root);
    progress.frames =
        progress.bounds === null || isModelFading(root) || !isModelLoaded(root)
            ? 0
            : progress.frames + 1;

    return (
        progress.frames >= THUMBNAIL_FRAMES ||
        progress.seconds > THUMBNAIL_TIMEOUT_SECONDS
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

function ModelGroup({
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
}

/** Returns null while the model has no visible parts. */
function getAssetBounds({ focus }: Asset, root: Group): Box3 | null {
    const bounds: Box3 =
        focus === undefined ? getVisibleBounds(root) : getFocusBounds(focus);

    return bounds.isEmpty() || root.children.length === 0 ? null : bounds;
}

/**
 * Returns the direction to the camera. The camera moves against the angle, so
 * the model follows the pointer.
 */
function getViewDirection(
    { viewDirection = DEFAULT_VIEW }: Asset,
    angle: number = 0,
): Vector3 {
    return new Vector3(...viewDirection).applyAxisAngle(
        Object3D.DEFAULT_UP,
        -angle,
    );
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

function setNearClip(camera: PerspectiveCamera, distance: number): void {
    camera.near = distance * NEAR_CLIP_SHARE;
    camera.updateProjectionMatrix();
}
