/**
 * Describes a canvas coordinate in CSS viewport pixels.
 */
export interface TouchCameraPoint {
    readonly x: number;
    readonly y: number;
}

/**
 * Contains one incremental two-finger camera transformation.
 */
export interface TouchCameraTransform {
    readonly anchor: TouchCameraPoint;
    readonly midpoint: TouchCameraPoint;
    readonly previousAnchor: TouchCameraPoint;
    readonly previousMidpoint: TouchCameraPoint;
    readonly rotation: number;
    readonly zoomRatio: number;
}

/**
 * Converts a screen-space twist to an azimuth change that follows the fingers.
 */
export function getTouchCameraAzimuthDelta(rotation: number): number {
    return rotation;
}

interface GestureBaseline {
    readonly firstPointerId: number;
    readonly firstPoint: TouchCameraPoint;
    readonly secondPointerId: number;
    readonly secondPoint: TouchCameraPoint;
}

const MINIMUM_GESTURE_DISTANCE: number = 4;
const STATIONARY_ANCHOR_ROTATION: number = 0.01;
const STATIONARY_POINTER_DISTANCE: number = 2;

/**
 * Calculates stable incremental translation, zoom, and rotation data for the
 * first two active touch pointers.
 */
export class TouchCameraGesture {
    private readonly pointers: Map<number, TouchCameraPoint> = new Map();

    private baseline: GestureBaseline | null = null;

    /**
     * Adds a pointer and initializes a new transform baseline when needed.
     */
    addPointer(pointerId: number, point: TouchCameraPoint): void {
        this.pointers.set(pointerId, point);
        this.resetBaseline();
    }

    /**
     * Updates a pointer and returns the incremental two-finger transform.
     */
    updatePointer(
        pointerId: number,
        point: TouchCameraPoint,
    ): TouchCameraTransform | null {
        if (!this.pointers.has(pointerId)) {
            return null;
        }

        this.pointers.set(pointerId, point);
        const nextBaseline: GestureBaseline | null = this.getBaseline();

        if (
            nextBaseline === null ||
            this.baseline === null ||
            !hasSamePointerPair(this.baseline, nextBaseline)
        ) {
            this.baseline = nextBaseline;
            return null;
        }
        if (!isPairPointer(nextBaseline, pointerId)) {
            return null;
        }

        const transform: TouchCameraTransform = getTransform(
            this.baseline,
            nextBaseline,
        );
        this.baseline = nextBaseline;
        return transform;
    }

    /**
     * Removes a pointer and discards the current transform baseline.
     */
    removePointer(pointerId: number): void {
        this.pointers.delete(pointerId);
        this.resetBaseline();
    }

    /**
     * Clears every pointer after an interrupted camera gesture.
     */
    reset(): void {
        this.pointers.clear();
        this.baseline = null;
    }

    private resetBaseline(): void {
        this.baseline = this.getBaseline();
    }

    private getBaseline(): GestureBaseline | null {
        const activePointers: readonly [number, TouchCameraPoint][] = [
            ...this.pointers.entries(),
        ];

        if (activePointers.length < 2) {
            return null;
        }

        const [firstPointerId, firstPoint]: [number, TouchCameraPoint] =
            activePointers[0];
        const [secondPointerId, secondPoint]: [number, TouchCameraPoint] =
            activePointers[1];
        return { firstPointerId, firstPoint, secondPointerId, secondPoint };
    }
}

function getTransform(
    previous: GestureBaseline,
    next: GestureBaseline,
): TouchCameraTransform {
    const previousMidpoint: TouchCameraPoint = getMidpoint(
        previous.firstPoint,
        previous.secondPoint,
    );
    const midpoint: TouchCameraPoint = getMidpoint(
        next.firstPoint,
        next.secondPoint,
    );
    const rotation: number = getRotation(previous, next);
    const anchors: readonly [TouchCameraPoint, TouchCameraPoint] =
        getGestureAnchors(previous, next, previousMidpoint, midpoint, rotation);

    return {
        anchor: anchors[1],
        midpoint,
        previousAnchor: anchors[0],
        previousMidpoint,
        rotation,
        zoomRatio: getZoomRatio(previous, next),
    };
}

function getGestureAnchors(
    previous: GestureBaseline,
    next: GestureBaseline,
    previousMidpoint: TouchCameraPoint,
    midpoint: TouchCameraPoint,
    rotation: number,
): readonly [TouchCameraPoint, TouchCameraPoint] {
    const firstMoved: boolean = hasMoved(previous.firstPoint, next.firstPoint);
    const secondMoved: boolean = hasMoved(
        previous.secondPoint,
        next.secondPoint,
    );

    if (
        Math.abs(rotation) >= STATIONARY_ANCHOR_ROTATION &&
        !firstMoved &&
        secondMoved
    ) {
        return [previous.firstPoint, next.firstPoint];
    }

    if (
        Math.abs(rotation) >= STATIONARY_ANCHOR_ROTATION &&
        firstMoved &&
        !secondMoved
    ) {
        return [previous.secondPoint, next.secondPoint];
    }

    return [previousMidpoint, midpoint];
}

function getMidpoint(
    first: TouchCameraPoint,
    second: TouchCameraPoint,
): TouchCameraPoint {
    return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
}

function getRotation(previous: GestureBaseline, next: GestureBaseline): number {
    if (
        getDistance(previous.firstPoint, previous.secondPoint) <
            MINIMUM_GESTURE_DISTANCE ||
        getDistance(next.firstPoint, next.secondPoint) <
            MINIMUM_GESTURE_DISTANCE
    ) {
        return 0;
    }

    return getShortestAngleDelta(
        getAngle(previous.firstPoint, previous.secondPoint),
        getAngle(next.firstPoint, next.secondPoint),
    );
}

function getZoomRatio(
    previous: GestureBaseline,
    next: GestureBaseline,
): number {
    const previousDistance: number = getDistance(
        previous.firstPoint,
        previous.secondPoint,
    );
    const nextDistance: number = getDistance(next.firstPoint, next.secondPoint);

    if (
        previousDistance < MINIMUM_GESTURE_DISTANCE ||
        nextDistance < MINIMUM_GESTURE_DISTANCE
    ) {
        return 1;
    }

    return previousDistance / nextDistance;
}

function hasSamePointerPair(
    first: GestureBaseline,
    second: GestureBaseline,
): boolean {
    return (
        first.firstPointerId === second.firstPointerId &&
        first.secondPointerId === second.secondPointerId
    );
}

function isPairPointer(baseline: GestureBaseline, pointerId: number): boolean {
    return (
        baseline.firstPointerId === pointerId ||
        baseline.secondPointerId === pointerId
    );
}

function hasMoved(first: TouchCameraPoint, second: TouchCameraPoint): boolean {
    return getDistance(first, second) > STATIONARY_POINTER_DISTANCE;
}

function getDistance(
    first: TouchCameraPoint,
    second: TouchCameraPoint,
): number {
    return Math.hypot(second.x - first.x, second.y - first.y);
}

function getAngle(first: TouchCameraPoint, second: TouchCameraPoint): number {
    return Math.atan2(second.y - first.y, second.x - first.x);
}

function getShortestAngleDelta(previous: number, next: number): number {
    let delta: number = next - previous;

    if (delta > Math.PI) {
        delta -= 2 * Math.PI;
    } else if (delta < -Math.PI) {
        delta += 2 * Math.PI;
    }

    return delta;
}
