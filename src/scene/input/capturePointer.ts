/**
 * Captures a pointer and ignores one that the browser already released.
 */
export function capturePointer(
    canvas: HTMLCanvasElement,
    pointerId: number,
): void {
    try {
        canvas.setPointerCapture(pointerId);
    } catch (error) {
        if (
            !(error instanceof DOMException) ||
            error.name !== 'NotFoundError'
        ) {
            throw error;
        }
    }
}
