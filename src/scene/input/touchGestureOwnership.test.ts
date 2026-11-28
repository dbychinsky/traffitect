import { describe, expect, it } from 'vitest';
import { TouchGestureOwnership } from '#/scene/input/touchGestureOwnership';

describe('TouchGestureOwnership', () => {
    it('keeps a single touch owner until it ends', () => {
        const ownership: TouchGestureOwnership = new TouchGestureOwnership();

        expect(ownership.claim(1)).toBe(true);
        expect(ownership.claim(2)).toBe(false);
        expect(ownership.isOwner(1)).toBe(true);

        ownership.release(1);

        expect(ownership.claim(2)).toBe(true);
        expect(ownership.isOwner(2)).toBe(true);
    });

    it('releases only the physical gesture when a second touch interrupts it', () => {
        const ownership: TouchGestureOwnership = new TouchGestureOwnership();

        ownership.claim(1);

        expect(ownership.interrupt(2)).toBe(1);
        expect(ownership.isOwner(1)).toBe(false);
        expect(ownership.isOwner(2)).toBe(false);
    });

    it('does not interrupt the pointer that already owns the gesture', () => {
        const ownership: TouchGestureOwnership = new TouchGestureOwnership();

        ownership.claim(1);

        expect(ownership.interrupt(1)).toBeNull();
        expect(ownership.isOwner(1)).toBe(true);
    });

    it('releases ownership on a viewport interruption', () => {
        const ownership: TouchGestureOwnership = new TouchGestureOwnership();

        ownership.claim(1);
        ownership.reset();

        expect(ownership.isOwner(1)).toBe(false);
    });
});
