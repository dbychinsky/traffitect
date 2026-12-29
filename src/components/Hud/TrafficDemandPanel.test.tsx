import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TrafficDemandPanel } from '#/components/Hud/TrafficDemandPanel';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { useHudWindowStore } from '#/state/hudWindowStore';

describe('TrafficDemandPanel', () => {
    beforeEach(() => {
        useHudWindowStore.setState({ layouts: {} });
        useGameModeStore.getState().loadScenario(NORTH_VILLAGE);
    });

    afterEach(() => {
        useGameModeStore.getState().returnToSandbox();
    });

    it('edits each relationship weight and calculates its effective percentage', () => {
        render(<TrafficDemandPanel />);
        fireEvent.click(
            screen.getByRole('button', { name: 'Restore Traffic demand' }),
        );
        expect(screen.getAllByRole('slider', { name: /weight$/ })).toHaveLength(
            8,
        );
        expect(
            screen.getByLabelText(
                'Residential area to Employment area effective demand',
            ),
        ).toHaveTextContent('50 · 50.0%');

        fireEvent.change(
            screen.getByRole('slider', {
                name: 'Residential area to Employment area weight',
            }),
            { target: { value: '100' } },
        );
        expect(
            screen.getByLabelText(
                'Residential area to Employment area effective demand',
            ),
        ).toHaveTextContent('100 · 66.7%');
        expect(
            screen.getByLabelText(
                'Western external connection to Employment area effective demand',
            ),
        ).toHaveTextContent('20 · 13.3%');

        fireEvent.click(screen.getByRole('button', { name: 'Reset defaults' }));
        expect(
            screen.getByRole('slider', {
                name: 'Residential area to Employment area weight',
            }),
        ).toHaveValue('50');
        expect(useGameModeStore.getState().trafficDemandWeights).toEqual(
            Object.fromEntries(
                NORTH_VILLAGE.trafficRelationships.map((relationship) => [
                    relationship.id,
                    relationship.weight,
                ]),
            ),
        );
    });

    it('does not render in Sandbox', () => {
        useGameModeStore.getState().returnToSandbox();
        render(<TrafficDemandPanel />);
        expect(screen.queryByText('Traffic demand')).not.toBeInTheDocument();
    });
});
