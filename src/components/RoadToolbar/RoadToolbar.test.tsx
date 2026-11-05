import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { RoadToolbar } from './RoadToolbar';

describe('RoadToolbar', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            roads: [],
            draft: null,
            isRoadToolActive: false,
            isAngleSnapEnabled: true,
            selectedRoadShape: 'straight',
            selectedRoadDirection: 'two-way',
        });
    });

    it('shows only the supported road choices and placeholders', () => {
        render(<RoadToolbar />);

        expect(
            screen.getByRole('button', { name: 'Straight road' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(
            screen.getByRole('button', { name: 'Two-way road' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(
            screen.getByRole('button', { name: 'Curved road (coming soon)' }),
        ).toBeDisabled();
        expect(
            screen.getByRole('button', { name: 'One-way road (coming soon)' }),
        ).toBeDisabled();
        expect(screen.queryByRole('button', { name: 'Build road' })).not.toBeInTheDocument();
        expect(screen.queryByText('90° angle snap')).not.toBeInTheDocument();
    });
});
