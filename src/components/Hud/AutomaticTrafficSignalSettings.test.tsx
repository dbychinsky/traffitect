import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { AutomaticTrafficSignalSettings } from '#/components/Hud/AutomaticTrafficSignalSettings';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('automatic traffic signal settings', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            network: PERPENDICULAR_T_JUNCTION_NETWORK,
            redoStack: [],
            undoStack: [],
        });
    });

    it.each(['desktop', 'mobile'] as const)(
        'installs and controls signals without exposing manual editing on %s',
        (layout) => {
            render(
                <AutomaticTrafficSignalSettings
                    layout={layout}
                    nodeId="junction"
                />,
            );
            fireEvent.click(
                screen.getByRole('button', { name: 'Install traffic lights' }),
            );
            expect(
                useRoadEditorStore.getState().network
                    .trafficSignalControllers?.[0].enabled,
            ).toBe(true);
            expect(
                screen.queryByRole('button', { name: /edit phases/i }),
            ).not.toBeInTheDocument();
            expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
            expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
            fireEvent.click(
                screen.getByRole('button', { name: 'Disable signals' }),
            );
            expect(
                useRoadEditorStore.getState().network
                    .trafficSignalControllers?.[0].enabled,
            ).toBe(false);
            fireEvent.click(
                screen.getByRole('button', { name: 'Enable signals' }),
            );
            fireEvent.click(
                screen.getByRole('button', { name: 'Remove controller' }),
            );
            expect(
                useRoadEditorStore.getState().network.trafficSignalControllers,
            ).toEqual([]);
        },
    );
});
