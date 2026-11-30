import { describe, expect, it } from 'vitest';
import { TrafficSignalRuntime } from '#/traffic/signals/trafficSignalRuntime';
import type { JunctionTrafficSignalController } from '#/traffic/signals/trafficSignalProgram';

const CONTROLLER: JunctionTrafficSignalController = {
    allRedSeconds: 1,
    enabled: true,
    nodeId: 'junction',
    phases: [
        { greenSeconds: 2, id: 'phase-a', movementConnectionIds: ['a'] },
        { greenSeconds: 3, id: 'phase-b', movementConnectionIds: ['b'] },
    ],
    yellowSeconds: 1,
};

describe('TrafficSignalRuntime', () => {
    it('advances through green, yellow, all-red, and the next green', () => {
        const runtime = new TrafficSignalRuntime(CONTROLLER);

        expect(runtime.getIndication('a')).toBe('green');
        expect(runtime.getIndication('b')).toBe('red');
        runtime.advance(2);
        expect(runtime.getSnapshot()?.interval).toBe('yellow');
        expect(runtime.getIndication('a')).toBe('yellow');
        runtime.advance(1);
        expect(runtime.getSnapshot()?.interval).toBe('all-red');
        expect(runtime.getIndication('a')).toBe('red');
        runtime.advance(1);
        expect(runtime.getSnapshot()).toMatchObject({
            interval: 'green',
            phaseId: 'phase-b',
        });
        expect(runtime.getIndication('b')).toBe('green');
    });

    it('uses deterministic fixed-step elapsed time and carries interval remainder', () => {
        const first = new TrafficSignalRuntime(CONTROLLER);
        const second = new TrafficSignalRuntime(CONTROLLER);

        for (let index = 0; index < 30; index += 1) {
            first.advance(0.1);
        }
        second.advance(3);

        expect(first.getSnapshot()).toEqual(second.getSnapshot());
        expect(first.getSnapshot()).toMatchObject({
            interval: 'all-red',
            phaseId: 'phase-a',
            remainingSeconds: 1,
        });
    });

    it('starts a safe all-red interval when an active program is edited', () => {
        const runtime = new TrafficSignalRuntime(CONTROLLER);
        runtime.advance(0.5);
        runtime.replaceController({
            ...CONTROLLER,
            phases: [...CONTROLLER.phases].reverse(),
        });

        expect(runtime.getSnapshot()?.interval).toBe('all-red');
        expect(runtime.getIndication('a')).toBe('red');
        runtime.advance(1);
        expect(runtime.getSnapshot()?.interval).toBe('green');
    });
});
