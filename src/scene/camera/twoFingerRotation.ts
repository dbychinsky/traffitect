interface TouchPoint {
    readonly x: number;
    readonly y: number;
}

/**
 * Calculates the signed twist angle between two active touch pointers.
 *
 * The accumulator forgets its reference whenever the pointer count changes
 * so returning from a camera gesture cannot produce a discontinuous rotation.
 */
export class TwoFingerRotation {
    private readonly pointers: Map<number, TouchPoint> = new Map();

    private previousAngle: number | null = null;

    /**
     * Registers a touch pointer without producing a camera rotation.
     */
    addPointer(pointerId: number, point: TouchPoint): void {
        this.pointers.set(pointerId, point);
        this.previousAngle = null;
    }

    /**
     * Updates a tracked pointer and returns its incremental rotation.
     */
    updatePointer(pointerId: number, point: TouchPoint): number {
        if (!this.pointers.has(pointerId)) {
            return 0;
        }

        this.pointers.set(pointerId, point);
        if (this.pointers.size !== 2) {
            this.previousAngle = null;
            return 0;
        }

        const angle: number = getPointerAngle([...this.pointers.values()]);
        if (this.previousAngle === null) {
            this.previousAngle = angle;
            return 0;
        }

        const rotation: number = getShortestAngleDelta(
            this.previousAngle,
            angle,
        );
        this.previousAngle = angle;
        return rotation;
    }

    /**
     * Removes a completed or cancelled pointer from the active gesture.
     */
    removePointer(pointerId: number): void {
        this.pointers.delete(pointerId);
        this.previousAngle = null;
    }

    /**
     * Clears an interrupted gesture.
     */
    reset(): void {
        this.pointers.clear();
        this.previousAngle = null;
    }
}

function getPointerAngle([first, second]: readonly TouchPoint[]): number {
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
