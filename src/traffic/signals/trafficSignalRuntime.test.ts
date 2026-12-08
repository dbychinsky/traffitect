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

    it('exposes movement permission independently from the phase indication', () => {
        const runtime = new TrafficSignalRuntime({
            ...CONTROLLER,
            movementPermissions: [
                { connectionId: 'a', kind: 'permissive' },
                { connectionId: 'b', kind: 'prohibited' },
            ],
        });

        expect(runtime.getIndication('a')).toBe('green');
        expect(runtime.getMovementPermission('a')).toBe('permissive');
        expect(runtime.getIndication('b')).toBe('red');
        expect(runtime.getMovementPermission('b')).toBe('prohibited');
        expect(runtime.getMovementPermission('unknown')).toBe('prohibited');
    });

    it('treats a legacy phase movement as protected', () => {
        const runtime = new TrafficSignalRuntime(CONTROLLER);

        expect(runtime.getMovementPermission('a')).toBe('protected');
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

    it('preserves elapsed time across multiple complete cycles', () => {
        const oneAdvance = new TrafficSignalRuntime(CONTROLLER);
        const fixedSteps = new TrafficSignalRuntime(CONTROLLER);

        oneAdvance.advance(42);
        for (let index = 0; index < 420; index += 1) {
            fixedSteps.advance(0.1);
        }

        expect(oneAdvance.getSnapshot()).toEqual(fixedSteps.getSnapshot());
    });

    it('handles a large elapsed interval without losing the cycle remainder', () => {
        const runtime = new TrafficSignalRuntime(CONTROLLER);
        const expected = new TrafficSignalRuntime(CONTROLLER);

        runtime.advance(9_000_004);
        expected.advance(4);

        expect(runtime.getSnapshot()).toEqual(expected.getSnapshot());
    });

    it('preserves the remainder from a partially elapsed yellow interval', () => {
        const oneAdvance = new TrafficSignalRuntime(CONTROLLER);
        const fixedSteps = new TrafficSignalRuntime(CONTROLLER);
        oneAdvance.advance(2.4);
        fixedSteps.advance(2.4);

        oneAdvance.advance(42.3);
        for (let index = 0; index < 423; index += 1) {
            fixedSteps.advance(0.1);
        }

        expect(oneAdvance.getSnapshot()).toEqual(fixedSteps.getSnapshot());
    });

    it('preserves fractional durations across many cycles', () => {
        const controller: JunctionTrafficSignalController = {
            ...CONTROLLER,
            yellowSeconds: 0.2,
            allRedSeconds: 0.3,
            phases: [
                { ...CONTROLLER.phases[0], greenSeconds: 0.1 },
                { ...CONTROLLER.phases[1], greenSeconds: 0.4 },
            ],
        };
        const oneAdvance = new TrafficSignalRuntime(controller);
        const fixedSteps = new TrafficSignalRuntime(controller);
        oneAdvance.advance(150.9);
        for (let index = 0; index < 1509; index += 1) {
            fixedSteps.advance(0.1);
        }

        expect(oneAdvance.getSnapshot()).toEqual(fixedSteps.getSnapshot());
    });

    it('terminates when a malformed program has no positive interval', () => {
        const runtime = new TrafficSignalRuntime({
            ...CONTROLLER,
            allRedSeconds: 0,
            yellowSeconds: 0,
            phases: [{ ...CONTROLLER.phases[0], greenSeconds: 0 }],
        });

        runtime.advance(10);

        expect(runtime.getSnapshot()?.remainingSeconds).toBe(0);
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
