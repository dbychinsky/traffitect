import { useEffect, useState } from 'react';

const SAMPLE_INTERVAL_MS = 500;

/**
 * Measures the browser display frame rate with `requestAnimationFrame`.
 *
 * The value is a display indicator only. It is not a simulation timing metric.
 * State updates happen twice per second, never per frame.
 */
export function useFrameRate(): number | null {
    const [frameRate, setFrameRate] = useState<number | null>(null);

    useEffect(() => {
        let frameCount = 0;
        let windowStart: number | null = null;
        let frameId: number = requestAnimationFrame(onFrame);

        function onFrame(timestamp: number): void {
            windowStart ??= timestamp;
            frameCount += 1;

            const elapsed: number = timestamp - windowStart;

            if (elapsed >= SAMPLE_INTERVAL_MS) {
                setFrameRate(Math.round((frameCount * 1000) / elapsed));
                frameCount = 0;
                windowStart = timestamp;
            }
            frameId = requestAnimationFrame(onFrame);
        }

        return () => cancelAnimationFrame(frameId);
    }, []);

    return frameRate;
}
