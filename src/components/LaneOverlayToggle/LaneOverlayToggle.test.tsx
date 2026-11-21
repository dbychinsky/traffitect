import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi, type Mock } from 'vitest';
import { LaneOverlayToggle } from '#/components/LaneOverlayToggle/LaneOverlayToggle';

describe('LaneOverlayToggle', () => {
    it('reports its enabled state and invokes the toggle action', () => {
        const onToggle: Mock = vi.fn();

        render(<LaneOverlayToggle isEnabled={false} onToggle={onToggle} />);

        const toggle: HTMLButtonElement = screen.getByRole('button', {
            name: 'Toggle lane overlay',
        });

        expect(toggle).toHaveAttribute('aria-pressed', 'false');

        fireEvent.click(toggle);

        expect(onToggle).toHaveBeenCalledTimes(1);
    });
});
