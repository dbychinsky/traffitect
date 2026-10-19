import { useEffect, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { isRoadEditorEditableTarget } from '#/editor/roadEditorKeyboard';
import type { RegionBounds } from '#/region/regionDefinition';

/** Describes one camera-relative ground movement direction. */
export type RoadEditorCameraPanDirection =
    'left' | 'right' | 'forward' | 'backward';

/** Represents a normalized or zero camera-plane movement vector. */
export interface RoadEditorCameraPanVector {
    readonly x: number;
    readonly z: number;
}

/** Represents camera-plane movement speed in world units per second. */
export interface RoadEditorCameraVelocity {
    readonly x: number;
    readonly z: number;
}

/** Defines the OrbitControls surface required by the camera pan hook. */
export interface RoadEditorCameraControls {
    readonly target: THREE.Vector3;
    update: () => boolean;
}

/** Calculates a ground-plane translation relative to the camera's screen axes. */
export function getRoadEditorCameraPanDelta(
    camera: THREE.Camera,
    panVector: RoadEditorCameraPanVector,
    distance: number,
): RoadEditorCameraPanVector {
    const right = new THREE.Vector3().setFromMatrixColumn(
        camera.matrixWorld,
        0,
    );
    const forward = camera.getWorldDirection(new THREE.Vector3());
    right.y = 0;
    forward.y = 0;
    if (right.lengthSq() === 0 || forward.lengthSq() === 0) {
        return { x: 0, z: 0 };
    }
    right.normalize();
    forward.normalize();
    return {
        x: (right.x * panVector.x + forward.x * panVector.z) * distance,
        z: (right.z * panVector.x + forward.z * panVector.z) * distance,
    };
}

const CAMERA_PAN_SPEED = 8;
const CAMERA_PAN_RESPONSE = 14;
const MAX_CAMERA_PAN_DELTA_SECONDS = 0.05;

/** Returns a camera direction for an unmodified scene navigation key. */
export function getRoadEditorCameraPanDirection(
    event: KeyboardEvent,
): RoadEditorCameraPanDirection | undefined {
    if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isIgnoredCameraTarget(event.target)
    ) {
        return undefined;
    }
    return getDirectionFromKey(event.code, event.key);
}

/** Returns a stable key identifier for camera held-key tracking. */
export function getRoadEditorCameraKeyIdentifier(
    event: KeyboardEvent,
): string | undefined {
    return getDirectionFromKey(event.code, event.key) === undefined
        ? undefined
        : event.code === ''
          ? event.key.toLowerCase()
          : event.code;
}

/** Converts held arrow/WASD aliases into one normalized camera-plane vector. */
export function getRoadEditorCameraPanVector(
    pressedKeys: ReadonlySet<string>,
): RoadEditorCameraPanVector {
    const left = hasAnyKey(pressedKeys, ['ArrowLeft', 'KeyA', 'a', 'ф']);
    const right = hasAnyKey(pressedKeys, ['ArrowRight', 'KeyD', 'd', 'в']);
    const forward = hasAnyKey(pressedKeys, ['ArrowUp', 'KeyW', 'w', 'ц']);
    const backward = hasAnyKey(pressedKeys, ['ArrowDown', 'KeyS', 's', 'ы']);
    const x = Number(right) - Number(left);
    const z = Number(forward) - Number(backward);
    const length = Math.hypot(x, z);
    return length === 0 ? { x: 0, z: 0 } : { x: x / length, z: z / length };
}

/** Returns a frame-rate independent movement distance with a bounded frame delta. */
export function getRoadEditorCameraPanDistance(
    deltaSeconds: number,
    speed: number = CAMERA_PAN_SPEED,
): number {
    return getRoadEditorCameraFrameSeconds(deltaSeconds) * speed;
}

/** Smoothly approaches the target camera velocity and softly damps on release. */
export function getRoadEditorCameraVelocity(
    current: RoadEditorCameraVelocity,
    targetDirection: RoadEditorCameraPanVector,
    deltaSeconds: number,
    speed: number = CAMERA_PAN_SPEED,
    response: number = CAMERA_PAN_RESPONSE,
): RoadEditorCameraVelocity {
    const frameSeconds = getRoadEditorCameraFrameSeconds(deltaSeconds);
    const blend = 1 - Math.exp(-response * frameSeconds);
    const targetX = targetDirection.x * speed;
    const targetZ = targetDirection.z * speed;
    return {
        x: current.x + (targetX - current.x) * blend,
        z: current.z + (targetZ - current.z) * blend,
    };
}

/** Clamps a camera translation so the orbit target stays inside authored bounds. */
export function clampRoadEditorCameraPanDelta(
    target: { readonly x: number; readonly z: number },
    delta: RoadEditorCameraPanVector,
    bounds: RegionBounds,
): RoadEditorCameraPanVector {
    const nextX = Math.min(
        bounds.maxX,
        Math.max(bounds.minX, target.x + delta.x),
    );
    const nextZ = Math.min(
        bounds.maxZ,
        Math.max(bounds.minZ, target.z + delta.z),
    );
    return { x: nextX - target.x, z: nextZ - target.z };
}

/** Registers held-key camera navigation and clears state at browser focus boundaries. */
export function registerRoadEditorCameraKeyboard(
    target: Window,
    pressedKeys: Set<string>,
    onClear?: () => void,
): () => void {
    const clearPressedKeys = (): void => {
        pressedKeys.clear();
        onClear?.();
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
        const direction = getRoadEditorCameraPanDirection(event);
        if (direction === undefined) {
            if (isIgnoredCameraTarget(event.target)) {
                clearPressedKeys();
            }
            return;
        }
        event.preventDefault();
        const keyIdentifier = getRoadEditorCameraKeyIdentifier(event);
        if (keyIdentifier !== undefined) {
            pressedKeys.add(keyIdentifier);
        }
    };
    const handleKeyUp = (event: KeyboardEvent): void => {
        const keyIdentifier = getRoadEditorCameraKeyIdentifier(event);
        if (keyIdentifier !== undefined) {
            pressedKeys.delete(keyIdentifier);
        }
        pressedKeys.delete(event.code);
        pressedKeys.delete(event.key.toLowerCase());
    };
    const handleFocusIn = (event: FocusEvent): void => {
        if (isIgnoredCameraTarget(event.target)) {
            clearPressedKeys();
        }
    };

    target.addEventListener('keydown', handleKeyDown);
    target.addEventListener('keyup', handleKeyUp);
    target.addEventListener('blur', clearPressedKeys);
    target.addEventListener('focusin', handleFocusIn);
    target.document.addEventListener('visibilitychange', clearPressedKeys);
    return () => {
        target.removeEventListener('keydown', handleKeyDown);
        target.removeEventListener('keyup', handleKeyUp);
        target.removeEventListener('blur', clearPressedKeys);
        target.removeEventListener('focusin', handleFocusIn);
        target.document.removeEventListener(
            'visibilitychange',
            clearPressedKeys,
        );
        clearPressedKeys();
    };
}

/** Moves camera position and OrbitControls target together while keys are held. */
export function useRoadEditorCameraKeyboard(
    controlsRef: RefObject<RoadEditorCameraControls | null>,
    bounds: RegionBounds,
): void {
    const camera = useThree((state) => state.camera);
    const pressedKeys = useRef(new Set<string>());
    const velocity = useRef<RoadEditorCameraVelocity>({ x: 0, z: 0 });

    useEffect(() => {
        return registerRoadEditorCameraKeyboard(
            window,
            pressedKeys.current,
            () => {
                velocity.current = { x: 0, z: 0 };
            },
        );
    }, []);

    useFrame((_state, deltaSeconds) => {
        const controls = controlsRef.current;
        if (controls === null) {
            return;
        }
        const panVector = getRoadEditorCameraPanVector(pressedKeys.current);
        velocity.current = getRoadEditorCameraVelocity(
            velocity.current,
            panVector,
            deltaSeconds,
        );
        const currentSpeed = Math.hypot(velocity.current.x, velocity.current.z);
        if (currentSpeed < 0.001) {
            velocity.current = { x: 0, z: 0 };
            return;
        }
        const direction = {
            x: velocity.current.x / currentSpeed,
            z: velocity.current.z / currentSpeed,
        };
        const distance =
            currentSpeed * getRoadEditorCameraFrameSeconds(deltaSeconds);
        const displacement = getRoadEditorCameraPanDelta(
            camera,
            direction,
            distance,
        );
        const bounded = clampRoadEditorCameraPanDelta(
            controls.target,
            displacement,
            bounds,
        );
        applyRoadEditorCameraPan(camera, controls, bounded);
    });
}

function getRoadEditorCameraFrameSeconds(deltaSeconds: number): number {
    return Math.min(Math.max(deltaSeconds, 0), MAX_CAMERA_PAN_DELTA_SECONDS);
}

function getDirectionFromKey(
    code: string,
    key: string,
): RoadEditorCameraPanDirection | undefined {
    switch (code) {
        case 'ArrowLeft':
        case 'KeyA':
            return 'left';
        case 'ArrowRight':
        case 'KeyD':
            return 'right';
        case 'ArrowUp':
        case 'KeyW':
            return 'forward';
        case 'ArrowDown':
        case 'KeyS':
            return 'backward';
    }
    switch (key.toLowerCase()) {
        case 'a':
        case 'ф':
            return 'left';
        case 'd':
        case 'в':
            return 'right';
        case 'w':
        case 'ц':
            return 'forward';
        case 's':
        case 'ы':
            return 'backward';
        case 'arrowleft':
            return 'left';
        case 'arrowright':
            return 'right';
        case 'arrowup':
            return 'forward';
        case 'arrowdown':
            return 'backward';
        default:
            return undefined;
    }
}

function hasAnyKey(pressedKeys: ReadonlySet<string>, keys: string[]): boolean {
    return keys.some((key) => pressedKeys.has(key));
}

function isIgnoredCameraTarget(target: EventTarget | null): boolean {
    if (isRoadEditorEditableTarget(target)) {
        return true;
    }
    return (
        target instanceof HTMLButtonElement ||
        (target instanceof HTMLElement &&
            target.closest('[role="dialog"], button') !== null)
    );
}

function applyRoadEditorCameraPan(
    camera: THREE.Camera,
    controls: RoadEditorCameraControls,
    delta: RoadEditorCameraPanVector,
): void {
    camera.position.x += delta.x;
    camera.position.z += delta.z;
    controls.target.x += delta.x;
    controls.target.z += delta.z;
    controls.update();
}
