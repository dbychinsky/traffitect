import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { TrafficFlowLegend } from '#/components/Hud/TrafficFlowLegend';
import { TrafficFlowToggle } from '#/components/Hud/TrafficFlowToggle';
import { useHudStore } from '#/state/hudStore';

describe('traffic flow overlay controls', () => {
    beforeEach(() => {
        useHudStore.setState(useHudStore.getInitialState());
    });

    it('is off by default and shows the legend while it is on', () => {
        render(
            <>
                <TrafficFlowToggle className="" />
                <TrafficFlowLegend />
            </>,
        );
        const toggle = screen.getByRole('button', {
            name: 'Traffic flow overlay',
        });
        expect(toggle).toHaveAttribute('aria-pressed', 'false');
        expect(screen.queryByRole('figure')).not.toBeInTheDocument();

        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-pressed', 'true');
        expect(
            screen.getAllByRole('listitem').map((item) => item.textContent),
        ).toEqual([
            '0–20%',
            '20–40%',
            '40–60%',
            '60–80%',
            '80–100%',
            'No data',
        ]);

        fireEvent.click(toggle);
        expect(screen.queryByRole('figure')).not.toBeInTheDocument();
    });
});
