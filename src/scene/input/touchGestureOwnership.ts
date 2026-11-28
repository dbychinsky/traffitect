/**
 * Owns the single pointer that adjusts an offset construction point.
 *
 * A second pointer only ends the physical adjustment gesture.
 * It never confirms, cancels, or otherwise changes the logical road draft.
 */
export class TouchGestureOwnership {
    private pointerId: number | null = null;

    /**
     * Claims an idle gesture for one pointer.
     */
    claim(pointerId: number): boolean {
        if (this.pointerId !== null) {
            return false;
        }

        this.pointerId = pointerId;
        return true;
    }

    /**
     * Returns whether a pointer owns the active adjustment gesture.
     */
    isOwner(pointerId: number): boolean {
        return this.pointerId === pointerId;
    }

    /**
     * Ends the active physical gesture when another pointer is introduced.
     */
    interrupt(pointerId: number): number | null {
        if (this.pointerId === null || this.pointerId === pointerId) {
            return null;
        }

        const interruptedPointerId: number = this.pointerId;
        this.pointerId = null;
        return interruptedPointerId;
    }

    /**
     * Releases the active gesture when its owning pointer ends.
     */
    release(pointerId: number): void {
        if (this.pointerId === pointerId) {
            this.pointerId = null;
        }
    }

    /**
     * Releases ownership on interruption, blur, or component unmount.
     */
    reset(): void {
        this.pointerId = null;
    }
}
