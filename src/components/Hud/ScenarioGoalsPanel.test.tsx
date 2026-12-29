import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MobileHud } from '#/components/Hud/MobileHud';
import { ScenarioGoalsPanel } from '#/components/Hud/ScenarioGoalsPanel';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import {
    useScenarioGoalStore,
    type ScenarioGoalState,
} from '#/gameplay/scenarioGoalStore';
import { useHudStore } from '#/state/hudStore';
import { useHudWindowStore } from '#/state/hudWindowStore';
import { useInterfaceLayoutStore } from '#/state/interfaceLayoutStore';

describe('ScenarioGoalsPanel', () => {
    beforeEach(() => {
        useInterfaceLayoutStore.setState({ preference: 'desktop' });
        useHudWindowStore.setState({ layouts: {} });
        useHudStore.setState({ activeCategory: null, selectedObject: null });
        setGoals({ scenario: null });
    });

    afterEach(() => setGoals({ scenario: null }));

    it('is absent without goals', () => {
        render(<ScenarioGoalsPanel />);

        expect(screen.queryByRole('region')).not.toBeInTheDocument();
    });

    it('shows progress and simulation time without a countdown', () => {
        setGoals({
            progress: {
                completedTrips: 130,
                efficiency: 0.72,
                simulationSeconds: 615,
            },
        });
        render(<ScenarioGoalsPanel />);

        expect(screen.getByText('72% / 80%')).toBeInTheDocument();
        expect(screen.getByText('Simulation time')).toBeInTheDocument();
        expect(screen.getByText('10:15')).toBeInTheDocument();
        expect(screen.queryByText('Time left')).not.toBeInTheDocument();
        expect(screen.getAllByRole('img', { name: 'reached' })).toHaveLength(1);
        expect(screen.getByRole('status')).toHaveTextContent(
            'Improve the network at your own pace.',
        );
    });

    it('invites the player to continue after the goals were reached', () => {
        setGoals({ areReached: true });
        render(<ScenarioGoalsPanel />);

        expect(screen.getByRole('status')).toHaveTextContent(
            'Goals reached. Keep improving the network as long as you like.',
        );
    });

    it('opens on a small screen by button and when goals are reached', () => {
        useInterfaceLayoutStore.setState({ preference: 'mobile' });
        setGoals({});
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Open goals' }));
        fireEvent.click(screen.getByRole('button', { name: 'Close Goals' }));
        expect(
            screen.queryByRole('region', { name: 'Goals' }),
        ).not.toBeInTheDocument();

        act(() => setGoals({ areReached: true }));
        expect(
            screen.getByRole('region', { name: 'Goals' }),
        ).toBeInTheDocument();
    });
});

function setGoals(changes: Partial<ScenarioGoalState>): void {
    useScenarioGoalStore.setState({
        areReached: false,
        progress: {
            completedTrips: 0,
            efficiency: null,
            simulationSeconds: 0,
        },
        scenario: NORTH_VILLAGE,
        ...changes,
    });
}
