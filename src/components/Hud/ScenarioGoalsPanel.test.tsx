import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MobileHud } from '#/components/Hud/MobileHud';
import { ScenarioGoalsPanel } from '#/components/Hud/ScenarioGoalsPanel';
import { NORTH_VILLAGE } from '#/gameplay/northVillage';
import {
    useScenarioGoalStore,
    type ScenarioGoalState,
} from '#/gameplay/scenarioGoalStore';
import { useHudStore } from '#/state/hudStore';
import { useHudWindowStore } from '#/state/hudWindowStore';
import { useInterfaceLayoutStore } from '#/state/interfaceLayoutStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';

describe('ScenarioGoalsPanel', () => {
    beforeEach(() => {
        useInterfaceLayoutStore.setState({ preference: 'desktop' });
        useHudWindowStore.setState({ layouts: {} });
        useHudStore.setState({ activeCategory: null, selectedObject: null });
        setAttempt({ scenario: null });
    });

    afterEach(() => setAttempt({ scenario: null }));

    it('is absent without goals', () => {
        render(<ScenarioGoalsPanel />);

        expect(screen.queryByRole('region')).not.toBeInTheDocument();
    });

    it('shows the progress of a running attempt', () => {
        setAttempt({
            progress: {
                completedTrips: 130,
                efficiency: 0.72,
                simulationSeconds: 215,
            },
        });
        render(<ScenarioGoalsPanel />);

        expect(screen.getByText('72% / 80%')).toBeInTheDocument();
        expect(screen.getByText('1:25')).toBeInTheDocument();
        expect(screen.getAllByRole('img', { name: 'reached' })).toHaveLength(1);
        expect(
            screen.queryByRole('button', { name: /Try again/ }),
        ).not.toBeInTheDocument();
    });

    it.each([
        ['completed', 'Goals reached in 3:35.'],
        ['failed', 'Time is up. Improve the roads and try again.'],
        ['invalid', /does not count.*normal intensity/],
    ] as const)('explains a %s attempt and restarts it', (outcome, message) => {
        setAttempt({
            outcome,
            progress: {
                completedTrips: 120,
                efficiency: 0.8,
                simulationSeconds: 215,
            },
        });
        render(<ScenarioGoalsPanel />);
        const commandId: number = useVehicleDemoStore.getState().command.id;

        expect(screen.getByRole('status')).toHaveTextContent(message);
        fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
        expect(useVehicleDemoStore.getState().command.id).toBe(commandId + 1);
    });

    it('opens on a small screen by button and by result', () => {
        useInterfaceLayoutStore.setState({ preference: 'mobile' });
        setAttempt({});
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Open goals' }));
        fireEvent.click(screen.getByRole('button', { name: 'Close Goals' }));
        expect(
            screen.queryByRole('region', { name: 'Goals' }),
        ).not.toBeInTheDocument();

        act(() => setAttempt({ outcome: 'failed' }));
        expect(
            screen.getByRole('region', { name: 'Goals' }),
        ).toBeInTheDocument();
    });
});

function setAttempt(attempt: Partial<ScenarioGoalState>): void {
    useScenarioGoalStore.setState({
        outcome: 'active',
        progress: {
            completedTrips: 0,
            efficiency: null,
            simulationSeconds: 0,
        },
        scenario: NORTH_VILLAGE,
        ...attempt,
    });
}
