import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { TrafficSignalSettings } from '#/components/Hud/TrafficSignalSettings';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useHudStore } from '#/state/hudStore';
import { useTrafficSignalPreviewStore } from '#/state/trafficSignalPreviewStore';

describe('TrafficSignalSettings', () => {
    beforeEach(() => {
        useTrafficSignalPreviewStore.getState().setPreview(null);
        useHudStore.setState({
            activeCategory: 'junctions',
            lastToolByCategory: { junctions: 'traffic-lights' },
            selectedObject: {
                category: 'junctions',
                id: 'junction',
                kind: 'junction',
            },
        });
        useRoadEditorStore.setState({
            network: PERPENDICULAR_T_JUNCTION_NETWORK,
            redoStack: [],
            undoStack: [],
        });
    });

    it('previews the selected draft phase without changing the committed program', () => {
        const view = render(
            <TrafficSignalSettings layout="desktop" nodeId="junction" />,
        );
        fireEvent.click(
            screen.getByRole('button', {
                name: 'Generate and enable automatic program',
            }),
        );
        const controller =
            useRoadEditorStore.getState().network.trafficSignalControllers?.[0];
        fireEvent.click(
            screen.getByRole('button', {
                name: 'Edit phases and green movements',
            }),
        );
        expect(useTrafficSignalPreviewStore.getState().preview?.phase.id).toBe(
            controller?.phases[0].id,
        );
        if ((controller?.phases.length ?? 0) > 1) {
            fireEvent.click(screen.getByRole('button', { name: 'Phase 2' }));
            expect(
                useTrafficSignalPreviewStore.getState().preview?.phase.id,
            ).toBe(controller?.phases[1].id);
        }
        fireEvent.change(
            screen.getByRole('spinbutton', {
                name: 'Green duration in seconds',
            }),
            { target: { value: '24' } },
        );
        expect(
            useRoadEditorStore.getState().network.trafficSignalControllers?.[0],
        ).toBe(controller);
        expect(
            useTrafficSignalPreviewStore.getState().preview?.phase.greenSeconds,
        ).toBe(24);
        view.unmount();
        expect(useTrafficSignalPreviewStore.getState().preview).toBeNull();
    });

    it.each(['desktop', 'mobile'] as const)(
        'supports automatic and manual phase editing in the %s HUD',
        (layout) => {
            render(<TrafficSignalSettings layout={layout} nodeId="junction" />);

            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Generate and enable automatic program',
                }),
            );

            const controller =
                useRoadEditorStore.getState().network
                    .trafficSignalControllers?.[0];
            expect(controller?.enabled).toBe(true);
            expect(controller?.phases.length).toBeGreaterThan(0);
            expect(useRoadEditorStore.getState().undoStack).toHaveLength(1);

            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Edit phases and green movements',
                }),
            );
            expect(
                screen.getByText(
                    'Choose the movements that get a green light in this phase.',
                ),
            ).toBeInTheDocument();
            expect(
                screen.getAllByText(/approach · Lane/).length,
            ).toBeGreaterThan(0);

            const greenDuration = screen.getByRole('spinbutton', {
                name: 'Green duration in seconds',
            });
            fireEvent.change(greenDuration, { target: { value: '24' } });
            expect(
                useRoadEditorStore.getState().network
                    .trafficSignalControllers?.[0].phases[0].greenSeconds,
            ).toBe(18);
            fireEvent.click(
                screen.getByRole('button', { name: 'Save changes' }),
            );
            expect(
                useRoadEditorStore.getState().network
                    .trafficSignalControllers?.[0].phases[0].greenSeconds,
            ).toBe(24);

            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Edit phases and green movements',
                }),
            );
            fireEvent.click(screen.getByRole('button', { name: 'Phase 1' }));
            const phaseOneMovement = screen.getAllByRole('checkbox')[0];
            fireEvent.click(phaseOneMovement);
            fireEvent.click(
                screen.getByRole('button', { name: 'Save changes' }),
            );
            expect(
                screen.getByText(
                    'Every permitted movement needs a green phase.',
                ),
            ).toBeInTheDocument();
            expect(
                useRoadEditorStore.getState().network
                    .trafficSignalControllers?.[0].phases[0]
                    .movementConnectionIds,
            ).toEqual(controller?.phases[0].movementConnectionIds);
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

            fireEvent.click(
                screen.getByRole('button', { name: 'Disable signals' }),
            );
            expect(
                useRoadEditorStore.getState().network
                    .trafficSignalControllers?.[0].enabled,
            ).toBe(false);
            expect(
                screen.getByText(/Approach priority remains in effect/),
            ).toBeInTheDocument();
            useRoadEditorStore.getState().undo();
            expect(
                useRoadEditorStore.getState().network
                    .trafficSignalControllers?.[0].enabled,
            ).toBe(true);
            useRoadEditorStore.getState().redo();
            expect(
                useRoadEditorStore.getState().network
                    .trafficSignalControllers?.[0].enabled,
            ).toBe(false);
        },
    );
});
