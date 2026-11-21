/**
 * Limits road preview validation while the pointer moves.
 */
export const ROAD_PREVIEW_VALIDATION_INTERVAL_MS: number = 100;

/**
 * Allows one preview validation per interval.
 * Requests inside the interval schedule one trailing run, so the latest pointer
 * position is still validated after the pointer stops.
 */
export class PreviewValidationThrottle {
    private lastValidationTime: number = Number.NEGATIVE_INFINITY;
    private trailingTimer: ReturnType<typeof setTimeout> | null = null;
    private trailingValidation: (() => void) | null = null;

    constructor(
        private readonly intervalMs: number = ROAD_PREVIEW_VALIDATION_INTERVAL_MS,
        private readonly now: () => number = () => performance.now(),
    ) {}

    /**
     * Returns true when the caller should validate immediately.
     * Otherwise stores the callback as the trailing validation and returns
     * false.
     */
    request(trailingValidation: () => void): boolean {
        const currentTime: number = this.now();
        const elapsedTime: number = currentTime - this.lastValidationTime;

        if (elapsedTime >= this.intervalMs) {
            this.cancel();
            this.lastValidationTime = currentTime;
            return true;
        }

        this.trailingValidation = trailingValidation;

        if (this.trailingTimer === null) {
            this.trailingTimer = setTimeout(() => {
                const validation: (() => void) | null = this.trailingValidation;
                this.trailingTimer = null;
                this.trailingValidation = null;
                this.lastValidationTime = this.now();
                validation?.();
            }, this.intervalMs - elapsedTime);
        }

        return false;
    }

    /**
     * Drops a scheduled trailing validation.
     */
    cancel(): void {
        if (this.trailingTimer !== null) {
            clearTimeout(this.trailingTimer);
        }

        this.trailingTimer = null;
        this.trailingValidation = null;
    }
}
