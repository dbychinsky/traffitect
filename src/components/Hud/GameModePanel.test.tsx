import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GameModePanel } from '#/components/Hud/GameModePanel';
import { useGameModeStore } from '#/gameplay/gameModeStore';

const EMPTY_PROPS = {
    isTrafficLocationsVisible: true,
    onToggleTrafficLocations: () => undefined,
};

afterEach(() => {
    useGameModeStore.setState({
        isAutonomousLaneChangingEnabled: false,
        mode: 'sandbox',
    });
});

describe('GameModePanel autonomous lane change control', () => {
    it('is off by default and can be toggled in Sandbox', () => {
        render(<GameModePanel {...EMPTY_PROPS} />);
        const toggle = screen.getByRole('checkbox', {
            name: 'Autonomous lane changes (experimental)',
        });

        expect(toggle).not.toBeChecked();
        fireEvent.click(toggle);

        expect(toggle).toBeChecked();
        expect(
            useGameModeStore.getState().isAutonomousLaneChangingEnabled,
        ).toBe(true);
    });

    it('remains available in Morning Rush and can be disabled', () => {
        useGameModeStore.setState({
            isAutonomousLaneChangingEnabled: true,
            mode: 'morning-rush',
        });
        render(<GameModePanel {...EMPTY_PROPS} />);
        const toggle = screen.getByRole('checkbox', {
            name: 'Autonomous lane changes (experimental)',
        });

        expect(toggle).toBeChecked();
        fireEvent.click(toggle);

        expect(toggle).not.toBeChecked();
        expect(
            useGameModeStore.getState().isAutonomousLaneChangingEnabled,
        ).toBe(false);
    });
});
