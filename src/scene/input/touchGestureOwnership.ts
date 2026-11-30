/**
 * Identifies the subsystem that owns the active physical touch sequence.
 */
export type TouchGestureOwner =
    | 'idle'
    | 'single-camera'
    | 'editor-targeting'
    | 'multi-camera'
    | 'waiting-for-release';

/**
 * Owns each physical touch sequence so editor targeting and camera navigation
 * never handle the same pointer.
 */
export class TouchGestureOwnership {
    private readonly pointerIds: Set<number> = new Set();

    private owner: TouchGestureOwner = 'idle';

    /**
     * Registers a pointer and returns the active physical gesture owner.
     */
    begin(pointerId: number, canTargetEditor: boolean): TouchGestureOwner {
        this.pointerIds.add(pointerId);

        if (this.owner === 'idle') {
            this.owner = canTargetEditor ? 'editor-targeting' : 'single-camera';
            return this.owner;
        }

        if (
            this.owner === 'editor-targeting' ||
            this.owner === 'single-camera'
        ) {
            this.owner = 'multi-camera';
        }

        return this.owner;
    }

    /**
     * Transfers a single editor-targeting pointer to camera navigation.
     */
    promoteEditorTargetingToCamera(pointerId: number): TouchGestureOwner {
        if (
            this.owner === 'editor-targeting' &&
            this.pointerIds.size === 1 &&
            this.pointerIds.has(pointerId)
        ) {
            this.owner = 'single-camera';
        }

        return this.owner;
    }

    /**
     * Releases a pointer and returns the remaining physical gesture owner.
     */
    end(pointerId: number): TouchGestureOwner {
        this.pointerIds.delete(pointerId);

        if (this.pointerIds.size === 0) {
            this.owner = 'idle';
            return this.owner;
        }

        if (this.owner === 'multi-camera') {
            this.owner = 'waiting-for-release';
        }

        return this.owner;
    }

    /**
     * Reports whether the pointer may adjust an editor target.
     */
    isEditorOwner(pointerId: number): boolean {
        return (
            this.owner === 'editor-targeting' && this.pointerIds.has(pointerId)
        );
    }

    /**
     * Reports whether camera navigation owns the current sequence.
     */
    isCameraOwner(): boolean {
        return this.owner === 'single-camera' || this.owner === 'multi-camera';
    }

    /**
     * Reports whether every remaining pointer must be released before a new
     * physical gesture can begin.
     */
    isWaitingForRelease(): boolean {
        return this.owner === 'waiting-for-release';
    }

    /**
     * Returns the active physical gesture owner.
     */
    getOwner(): TouchGestureOwner {
        return this.owner;
    }

    /**
     * Reports whether a physical pointer belongs to the current gesture.
     */
    hasPointer(pointerId: number): boolean {
        return this.pointerIds.has(pointerId);
    }

    /**
     * Clears ownership after cancellation, focus loss, or canvas disposal.
     */
    reset(): void {
        this.pointerIds.clear();
        this.owner = 'idle';
    }
}
