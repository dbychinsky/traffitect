import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HudWindowPosition } from '#/components/Hud/hudWindowLayout';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import { useHudWindowStore } from '#/state/hudWindowStore';
import { useInterfaceLayoutStore } from '#/state/interfaceLayoutStore';

const INITIAL_POSITION: HudWindowPosition = { x: 8, y: 8 };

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
        renderPanel(INITIAL_POSITION);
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
        renderPanel(INITIAL_POSITION);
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

    it('stays docked until its header is dragged', () => {
        renderPanel(undefined);
        const panel: HTMLElement = screen.getByRole('region', {
            name: 'Test',
        });
        const heading: HTMLElement = screen.getByRole('heading', {
            name: 'Test',
        });

        fireEvent.pointerDown(heading, {
            button: 0,
            clientX: 10,
            clientY: 10,
            pointerId: 1,
        });
        fireEvent.pointerUp(panel, { clientX: 11, clientY: 10, pointerId: 1 });
        expect(useHudWindowStore.getState().layouts).toEqual({});
        expect(panel.style.getPropertyValue('--managed-window-x')).toBe('');

        fireEvent.pointerDown(heading, {
            button: 0,
            clientX: 10,
            clientY: 10,
            pointerId: 2,
        });
        fireEvent.pointerMove(panel, {
            clientX: 60,
            clientY: 80,
            pointerId: 2,
        });
        fireEvent.pointerUp(panel, { clientX: 60, clientY: 80, pointerId: 2 });
        expect(
            useHudWindowStore.getState().layouts.desktop?.positions.camera,
        ).toEqual({ x: 50, y: 70 });
    });

    it('does not start a drag from another header button', () => {
        renderPanel(undefined);
        const panel: HTMLElement = screen.getByRole('region', {
            name: 'Test',
        });

        fireEvent.pointerDown(
            screen.getByRole('button', { name: 'Collapse Test' }),
            { button: 0, clientX: 10, clientY: 10, pointerId: 1 },
        );
        fireEvent.pointerUp(panel, { clientX: 90, clientY: 90, pointerId: 1 });

        expect(useHudWindowStore.getState().layouts).toEqual({});
    });
});

function renderPanel(defaultPosition: HudWindowPosition | undefined): void {
    render(
        <ManagedHudPanel
            defaultPosition={defaultPosition}
            title="Test"
            windowId="camera"
        >
            <span>Panel content</span>
        </ManagedHudPanel>,
    );
}
