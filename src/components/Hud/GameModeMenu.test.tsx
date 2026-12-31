import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameModeMenu } from '#/components/Hud/GameModeMenu';
import { ScenarioButtons } from '#/components/Hud/ScenarioButtons';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { useLoadingStore } from '#/state/loadingStore';

function TestMenu(): ReactElement {
    const [isOpen, setOpen] = useState(false);
    return (
        <>
            <GameModeMenu isOpen={isOpen} onOpenChange={setOpen} />
            <ScenarioButtons />
        </>
    );
}

describe('GameModeMenu', () => {
    afterEach(() => {
        useGameModeStore.getState().returnToSandbox();
        useLoadingStore.setState({ message: null });
        vi.restoreAllMocks();
    });

    it('loads bundled scenarios directly without confirmation', async () => {
        const confirm = vi.spyOn(window, 'confirm');
        render(<TestMenu />);
        expect(screen.getByRole('button', { name: 'New Town' })).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Pine Creek' }));
        expect(useLoadingStore.getState().message).toBe('Loading Pine Creek…');
        await waitFor(() =>
            expect(
                screen.getByRole('button', { name: 'Game mode: Pine Creek' }),
            ).toBeInTheDocument(),
        );
        expect(confirm).not.toHaveBeenCalled();
        await waitFor(() =>
            expect(useLoadingStore.getState().message).toBeNull(),
        );
    });

    it('closes the menu on outside press and Escape', () => {
        render(<TestMenu />);
        const toggle = screen.getByRole('button', {
            name: 'Game mode: Sandbox',
        });
        fireEvent.click(toggle);
        expect(screen.getByRole('region', { name: 'Game mode' })).toBeVisible();
        fireEvent.pointerDown(document.body);
        expect(screen.queryByRole('region', { name: 'Game mode' })).toBeNull();
        fireEvent.click(toggle);
        fireEvent.keyDown(toggle, { key: 'Escape' });
        expect(screen.queryByRole('region', { name: 'Game mode' })).toBeNull();
    });
});
