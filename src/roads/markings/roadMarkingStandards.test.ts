import { describe, expect, it } from 'vitest';
import {
    DEFAULT_ROAD_MARKING_STANDARD,
    ROAD_MARKING_STANDARDS,
} from '#/roads/markings/roadMarkingStandards';

describe('road marking standards', () => {
    it('registers US as the immutable default standard', () => {
        expect(DEFAULT_ROAD_MARKING_STANDARD).toBe(ROAD_MARKING_STANDARDS.US);
        expect(DEFAULT_ROAD_MARKING_STANDARD).toMatchObject({
            dashGap: 1.5,
            dashLength: 0.5,
            doubleSolidLineGap: 0.11,
            edgeInset: 0.07,
            id: 'US',
            lineWidth: 0.02,
            white: '#F4F4F0',
            yellow: '#F7C84B',
        });
        expect(
            DEFAULT_ROAD_MARKING_STANDARD.profileMarkings['two-lane']
                .dividerPresentations,
        ).toEqual([
            {
                color: 'yellow',
                offsetFactor: 0,
                pattern: 'dashed',
                role: 'opposing-direction-divider',
            },
        ]);
        expect(
            DEFAULT_ROAD_MARKING_STANDARD.profileMarkings['four-lane']
                .dividerPresentations,
        ).toContainEqual({
            color: 'yellow',
            offsetFactor: 0,
            pattern: 'double-solid',
            role: 'opposing-direction-divider',
        });
        expect(
            DEFAULT_ROAD_MARKING_STANDARD.profileMarkings['one-way-two-lane']
                .edgeColors,
        ).toEqual(['white', 'yellow']);
        expect(DEFAULT_ROAD_MARKING_STANDARD.profileTransition).toEqual({
            dividerColor: 'white',
            narrowCentrePattern: 'solid',
            transitionCentreColor: 'yellow',
            wideCentrePattern: 'double-solid',
        });
        expect(
            DEFAULT_ROAD_MARKING_STANDARD.shouldSuppressShortJunctionDash,
        ).toBe(true);
        expect(Object.isFrozen(ROAD_MARKING_STANDARDS)).toBe(true);
        expect(Object.isFrozen(DEFAULT_ROAD_MARKING_STANDARD)).toBe(true);
    });
});
