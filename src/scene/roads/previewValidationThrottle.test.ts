import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
    type Mock,
} from 'vitest';
import { PreviewValidationThrottle } from '#/scene/roads/previewValidationThrottle';

describe('PreviewValidationThrottle', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('validates the first request immediately', () => {
        const throttle = new PreviewValidationThrottle(100, () => Date.now());
        const trailing: Mock = vi.fn();

        expect(throttle.request(trailing)).toBe(true);
        vi.advanceTimersByTime(200);
        expect(trailing).not.toHaveBeenCalled();
    });

    it('runs only the latest trailing validation once per interval', () => {
        const throttle = new PreviewValidationThrottle(100, () => Date.now());
        const first: Mock = vi.fn();
        const second: Mock = vi.fn();
        const latest: Mock = vi.fn();

        expect(throttle.request(first)).toBe(true);
        vi.advanceTimersByTime(30);
        expect(throttle.request(second)).toBe(false);
        vi.advanceTimersByTime(30);
        expect(throttle.request(latest)).toBe(false);
        vi.advanceTimersByTime(39);
        expect(latest).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);

        expect(first).not.toHaveBeenCalled();
        expect(second).not.toHaveBeenCalled();
        expect(latest).toHaveBeenCalledTimes(1);
    });

    it('starts a new interval after a trailing validation', () => {
        const throttle = new PreviewValidationThrottle(100, () => Date.now());
        const trailing: Mock = vi.fn();

        throttle.request(vi.fn());
        vi.advanceTimersByTime(50);
        throttle.request(trailing);
        vi.advanceTimersByTime(50);
        expect(trailing).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(50);
        expect(throttle.request(vi.fn())).toBe(false);
        vi.advanceTimersByTime(50);
        expect(throttle.request(vi.fn())).toBe(false);
    });

    it('drops a pending trailing validation on cancel', () => {
        const throttle = new PreviewValidationThrottle(100, () => Date.now());
        const trailing: Mock = vi.fn();

        throttle.request(vi.fn());
        vi.advanceTimersByTime(10);
        throttle.request(trailing);
        throttle.cancel();
        vi.advanceTimersByTime(200);

        expect(trailing).not.toHaveBeenCalled();
    });
});
