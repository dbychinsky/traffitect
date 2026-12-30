import { describe, expect, it } from 'vitest';
import {
    getTurnSignalLeadDistance,
    planTurnSignal,
    TURN_SIGNAL_MINIMUM_LEAD_DISTANCE,
} from '#/traffic/vehicles/signals/turnSignalPlanner';
import {
    isBeaconLit,
    isFlashingLampLit,
    isHeadlightFlashLit,
    isLeftTurnLampLit,
    isRightTurnLampLit,
    SIGNALS_OFF,
    type VehicleSignalState,
} from '#/traffic/vehicles/signals/vehicleSignals';

describe('planTurnSignal', () => {
    it('never signals for a straight movement', () => {
        for (const phase of ['approaching', 'inside', 'exiting'] as const) {
            expect(
                planTurnSignal({
                    distanceToConnection: 0,
                    movement: 'straight',
                    phase,
                    speed: 2,
                }),
            ).toBeNull();
        }
    });

    it('starts the signal ahead of the turn and not earlier', () => {
        const leadDistance: number = getTurnSignalLeadDistance(2);

        expect(
            planTurnSignal({
                distanceToConnection: leadDistance + 0.1,
                movement: 'left',
                phase: 'approaching',
                speed: 2,
            }),
        ).toBeNull();
        expect(
            planTurnSignal({
                distanceToConnection: leadDistance - 0.1,
                movement: 'left',
                phase: 'approaching',
                speed: 2,
            }),
        ).toBe('left');
    });

    it('signals the side of the turn', () => {
        const input: {
            distanceToConnection: number;
            phase: 'approaching';
            speed: number;
        } = {
            distanceToConnection: 0.5,
            phase: 'approaching' as const,
            speed: 2,
        };

        expect(planTurnSignal({ ...input, movement: 'left' })).toBe('left');
        expect(planTurnSignal({ ...input, movement: 'right' })).toBe('right');
    });

    it('keeps signaling inside the junction and while the tail leaves it', () => {
        for (const phase of ['inside', 'exiting'] as const) {
            expect(
                planTurnSignal({
                    distanceToConnection: 0,
                    movement: 'right',
                    phase,
                    speed: 0,
                }),
            ).toBe('right');
        }
    });

    it('starts earlier for faster vehicles and has a minimum for slow ones', () => {
        expect(getTurnSignalLeadDistance(4)).toBeGreaterThan(
            getTurnSignalLeadDistance(2),
        );
        expect(getTurnSignalLeadDistance(0)).toBe(
            TURN_SIGNAL_MINIMUM_LEAD_DISTANCE,
        );
    });
});

describe('flashing lamps', () => {
    it('alternates between lit and dark in every period', () => {
        expect(isFlashingLampLit(0)).toBe(true);
        expect(isFlashingLampLit(0.2)).toBe(true);
        expect(isFlashingLampLit(0.4)).toBe(false);
        expect(isFlashingLampLit(0.7)).toBe(true);
    });

    it('lights only the side that is signaled', () => {
        const left: VehicleSignalState = { ...SIGNALS_OFF, turnSignal: 'left' };

        expect(isLeftTurnLampLit(left, 0)).toBe(true);
        expect(isRightTurnLampLit(left, 0)).toBe(false);
        expect(isLeftTurnLampLit(left, 0.4)).toBe(false);
        expect(isLeftTurnLampLit(SIGNALS_OFF, 0)).toBe(false);
    });

    it('lights both sides for hazard lights', () => {
        const hazard: VehicleSignalState = {
            ...SIGNALS_OFF,
            hazardLights: true,
        };

        expect(isLeftTurnLampLit(hazard, 0)).toBe(true);
        expect(isRightTurnLampLit(hazard, 0)).toBe(true);
    });

    it('uses two short headlights flashes for a courtesy offer', () => {
        const flash: VehicleSignalState = {
            ...SIGNALS_OFF,
            headlightFlash: true,
        };

        expect(isHeadlightFlashLit(flash, 0)).toBe(true);
        expect(isHeadlightFlashLit(flash, 0.2)).toBe(false);
        expect(isHeadlightFlashLit(flash, 0.35)).toBe(false);
        expect(isHeadlightFlashLit(flash, 0.5)).toBe(true);
        expect(isHeadlightFlashLit(flash, 0.7)).toBe(false);
        expect(isHeadlightFlashLit(SIGNALS_OFF, 0)).toBe(false);
    });

    it('alternates the two sides of the beacons', () => {
        const active: VehicleSignalState = { ...SIGNALS_OFF, beacons: true };
        const seen: Set<string> = new Set();
        for (let time: number = 0; time < 5; time += 0.02) {
            const left: boolean = isBeaconLit(active, 'left', time);
            const right: boolean = isBeaconLit(active, 'right', time);
            expect(left && right).toBe(false);
            if (left) seen.add('left');
            if (right) seen.add('right');
            if (isBeaconLit(active, 'white', time)) seen.add('white');
        }

        expect(seen.size).toBe(3);
        expect(isBeaconLit(SIGNALS_OFF, 'left', 0)).toBe(false);
    });
});
