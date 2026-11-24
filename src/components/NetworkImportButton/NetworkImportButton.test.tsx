import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { NetworkImportButton } from '#/components/NetworkImportButton/NetworkImportButton';
import { createRoadNetwork } from '#/roads/network';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('NetworkImportButton', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            network: createRoadNetwork(),
            undoStack: [],
            redoStack: [],
        });
    });

    it('loads pasted network JSON into the editor', () => {
        render(<NetworkImportButton />);
        fireEvent.click(
            screen.getByRole('button', { name: 'Paste network JSON' }),
        );
        fireEvent.change(screen.getByLabelText('Network JSON'), {
            target: {
                value: JSON.stringify({
                    nodes: [
                        { id: 'west', point: { x: -5, z: 0 } },
                        { id: 'east', point: { x: 5, z: 0 } },
                    ],
                    segments: [
                        {
                            endNodeId: 'east',
                            id: 'road',
                            profile: 'two-lane',
                            startNodeId: 'west',
                        },
                    ],
                }),
            },
        });

        fireEvent.click(screen.getByRole('button', { name: 'Load network' }));

        expect(useRoadEditorStore.getState().network.segments).toHaveLength(1);
        expect(useRoadEditorStore.getState().network.segments[0]?.id).toBe(
            'road',
        );
        expect(
            screen.queryByRole('button', { name: 'Load network' }),
        ).not.toBeInTheDocument();
    });

    it('shows a validation error without replacing the network', () => {
        render(<NetworkImportButton />);
        fireEvent.click(
            screen.getByRole('button', { name: 'Paste network JSON' }),
        );
        fireEvent.change(screen.getByLabelText('Network JSON'), {
            target: { value: '{not-json' },
        });

        fireEvent.click(screen.getByRole('button', { name: 'Load network' }));

        expect(screen.getByText('The value is not valid JSON.')).toBeVisible();
        expect(useRoadEditorStore.getState().network.segments).toHaveLength(0);
    });
});
