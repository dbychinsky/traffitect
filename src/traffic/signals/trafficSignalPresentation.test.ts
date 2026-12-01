import { describe, expect, it } from 'vitest';
import { getDisplayedSignalIndication } from '#/traffic/signals/trafficSignalPresentation';
import type { JunctionTrafficSignalController } from '#/traffic/signals/trafficSignalProgram';

describe('traffic signal presentation', () => {
    it('uses the current snapshot when the controller is replaced', () => {
        const controller: JunctionTrafficSignalController = {
            enabled: true,
            nodeId: 'junction',
            yellowSeconds: 1,
            allRedSeconds: 1,
            phases: [
                {
                    id: 'phase',
                    greenSeconds: 10,
                    movementConnectionIds: ['turn'],
                },
            ],
        };
        const snapshot = {
            interval: 'green' as const,
            phaseId: 'phase',
            phaseIndex: 0,
            remainingSeconds: 5,
        };

        expect(getDisplayedSignalIndication(controller, snapshot, 'turn')).toBe(
            'green',
        );
        expect(
            getDisplayedSignalIndication(controller, snapshot, 'other'),
        ).toBe('red');
        expect(
            getDisplayedSignalIndication(
                controller,
                { ...snapshot, interval: 'yellow' },
                'turn',
            ),
        ).toBe('yellow');
        expect(
            getDisplayedSignalIndication(
                controller,
                { ...snapshot, interval: 'all-red' },
                'turn',
            ),
        ).toBe('red');
        expect(getDisplayedSignalIndication(controller, null, 'turn')).toBe(
            'red',
        );
    });
});
