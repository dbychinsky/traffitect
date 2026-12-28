import { fireEvent, render, screen } from '@testing-library/react';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameModeMenu } from '#/components/Hud/GameModeMenu';
import { useGameModeStore } from '#/gameplay/gameModeStore';

function TestMenu(): ReactElement {
    const [isOpen, setOpen] = useState(false);

    return <GameModeMenu isOpen={isOpen} onOpenChange={setOpen} />;
}

describe('GameModeMenu', () => {
    afterEach(() => {
        useGameModeStore.getState().returnToSandbox();
        vi.restoreAllMocks();
    });

    it('names the map and closes after the map changes', () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        render(<TestMenu />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Game mode: Sandbox' }),
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Load North Village' }),
        );

        expect(
            screen.getByRole('button', { name: 'Game mode: North Village' }),
        ).toHaveAttribute('aria-expanded', 'false');
        expect(
            screen.queryByRole('region', { name: 'Game mode' }),
        ).not.toBeInTheDocument();
    });

    it('offers Pine Creek and North Village as separate maps', () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        render(<TestMenu />);
        fireEvent.click(
            screen.getByRole('button', { name: 'Game mode: Sandbox' }),
        );

        expect(
            screen
                .getAllByRole('button', { name: /^Load / })
                .map((button) => button.textContent),
        ).toEqual(['Load Pine Creek', 'Load North Village']);
        fireEvent.click(
            screen.getByRole('button', { name: 'Load Pine Creek' }),
        );
        expect(
            screen.getByRole('button', { name: 'Game mode: Pine Creek' }),
        ).toBeInTheDocument();
    });

    it('closes when the player presses outside it', () => {
        render(<TestMenu />);
        fireEvent.click(
            screen.getByRole('button', { name: 'Game mode: Sandbox' }),
        );
        fireEvent.pointerDown(
            screen.getByRole('button', { name: 'Load North Village' }),
        );
        expect(
            screen.getByRole('region', { name: 'Game mode' }),
        ).toBeInTheDocument();

        fireEvent.pointerDown(document.body);
        expect(
            screen.queryByRole('region', { name: 'Game mode' }),
        ).not.toBeInTheDocument();
    });

    it('stays open after a declined confirmation and closes with Escape', () => {
        vi.spyOn(window, 'confirm').mockReturnValue(false);
        render(<TestMenu />);
        fireEvent.click(
            screen.getByRole('button', { name: 'Game mode: Sandbox' }),
        );
        const loadButton = screen.getByRole('button', {
            name: 'Load North Village',
        });
        fireEvent.click(loadButton);
        expect(loadButton).toBeInTheDocument();

        fireEvent.keyDown(loadButton, { key: 'Escape' });
        expect(loadButton).not.toBeInTheDocument();
    });
});
