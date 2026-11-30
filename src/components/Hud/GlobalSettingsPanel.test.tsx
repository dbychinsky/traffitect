import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { GlobalSettingsPanel } from '#/components/Hud/GlobalSettingsPanel';
import { useHudStore } from '#/state/hudStore';

describe('GlobalSettingsPanel', () => {
    beforeEach(() => {
        useHudStore.setState({ isGlobalPanelCollapsed: true });
    });

    it('shows the region and keeps diagnostics hidden until requested', () => {
        render(
            <GlobalSettingsPanel
                isDiagnosticsAvailable
                isLaneOverlayVisible={false}
                onToggleLaneOverlay={() => undefined}
            />,
        );

        expect(screen.getByText('US')).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Toggle lane overlay' }),
        ).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Diagnostics' }));
        expect(
            screen.getByRole('button', { name: 'Toggle lane overlay' }),
        ).toBeInTheDocument();
    });

    it('omits the diagnostics button when diagnostics are unavailable', () => {
        render(
            <GlobalSettingsPanel
                isDiagnosticsAvailable={false}
                isLaneOverlayVisible={false}
                onToggleLaneOverlay={() => undefined}
            />,
        );

        expect(
            screen.queryByRole('button', { name: 'Diagnostics' }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Network JSON tools' }),
        ).toBeInTheDocument();
    });

    it('opens network JSON import and export controls in production mode', () => {
        render(
            <GlobalSettingsPanel
                isDiagnosticsAvailable={false}
                isLaneOverlayVisible={false}
                onToggleLaneOverlay={() => undefined}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Network JSON tools' }),
        );

        expect(
            screen.getByRole('button', { name: 'Copy road network as JSON' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Paste network JSON' }),
        ).toBeInTheDocument();
    });
});
