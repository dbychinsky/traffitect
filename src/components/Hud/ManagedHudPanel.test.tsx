import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import { useHudWindowStore } from '#/state/hudWindowStore';
import { useInterfaceLayoutStore } from '#/state/interfaceLayoutStore';

describe('ManagedHudPanel', () => {
    beforeEach(() => {
        useHudWindowStore.setState({ layouts: {} });
        useInterfaceLayoutStore.setState({ preference: 'desktop' });
        Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', {
            configurable: true,
            value: vi.fn(),
        });
    });

    afterEach(() => {
        Reflect.deleteProperty(HTMLElement.prototype, 'setPointerCapture');
    });

    it('persists the final pointer position when a drag completes', () => {
        renderPanel();
        const panel: HTMLElement = screen.getByRole('region', {
            name: 'Test',
        });
        const dragHandle: HTMLButtonElement = screen.getByRole('button', {
            name: 'Drag Test window',
        });

        fireEvent.pointerDown(dragHandle, {
            button: 0,
            clientX: 10,
            clientY: 10,
            pointerId: 1,
        });
        fireEvent.pointerUp(panel, {
            clientX: 200,
            clientY: 120,
            pointerId: 1,
        });

        expect(
            useHudWindowStore.getState().layouts.desktop?.positions.camera,
        ).toEqual({
            x: 190,
            y: 110,
        });
    });

    it('does not persist a position after a cancelled drag', () => {
        renderPanel();
        const panel: HTMLElement = screen.getByRole('region', {
            name: 'Test',
        });
        const dragHandle: HTMLButtonElement = screen.getByRole('button', {
            name: 'Drag Test window',
        });

        fireEvent.pointerDown(dragHandle, {
            button: 0,
            clientX: 10,
            clientY: 10,
            pointerId: 1,
        });
        fireEvent.pointerMove(panel, {
            clientX: 200,
            clientY: 120,
            pointerId: 1,
        });
        fireEvent.pointerCancel(panel, { pointerId: 1 });

        expect(useHudWindowStore.getState().layouts).toEqual({});
    });
});

function renderPanel(): void {
    render(
        <ManagedHudPanel
            defaultPosition={{ x: 8, y: 8 }}
            title="Test"
            windowId="camera"
        >
            <span>Panel content</span>
        </ManagedHudPanel>,
    );
}
