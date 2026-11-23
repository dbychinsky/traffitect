import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NetworkExportButton } from '#/components/NetworkExportButton/NetworkExportButton';
import { exportRoadNetworkJson } from '#/state/devNetworkExport';

describe('NetworkExportButton', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('copies the network JSON to the clipboard', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);

        vi.stubGlobal('navigator', { clipboard: { writeText } });
        render(<NetworkExportButton />);
        fireEvent.click(
            screen.getByRole('button', { name: 'Copy road network as JSON' }),
        );

        await waitFor(() =>
            expect(screen.getByText('Network copied')).toBeInTheDocument(),
        );
        expect(writeText).toHaveBeenCalledWith(exportRoadNetworkJson());
    });

    it('reports a failed copy', async () => {
        const writeText = vi.fn().mockRejectedValue(new Error('denied'));

        vi.stubGlobal('navigator', { clipboard: { writeText } });
        render(<NetworkExportButton />);
        fireEvent.click(
            screen.getByRole('button', { name: 'Copy road network as JSON' }),
        );

        await waitFor(() =>
            expect(screen.getByText('Copy failed')).toBeInTheDocument(),
        );
    });
});
