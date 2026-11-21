import { describe, expect, it } from 'vitest';
import {
    DEFAULT_ROAD_MARKING_STANDARD,
    ROAD_MARKING_STANDARDS,
} from '#/roads/markings/roadMarkingStandards';

describe('road marking standards', () => {
    it('registers US as the immutable default standard', () => {
        expect(DEFAULT_ROAD_MARKING_STANDARD).toBe(ROAD_MARKING_STANDARDS.US);
        expect(DEFAULT_ROAD_MARKING_STANDARD).toEqual({
            dashGap: 1.5,
            dashLength: 0.5,
            doubleSolidLineGap: 0.11,
            edgeInset: 0.07,
            id: 'US',
            lineWidth: 0.02,
            white: '#F4F4F0',
            yellow: '#F7C84B',
        });
        expect(Object.isFrozen(ROAD_MARKING_STANDARDS)).toBe(true);
        expect(Object.isFrozen(DEFAULT_ROAD_MARKING_STANDARD)).toBe(true);
    });
});
