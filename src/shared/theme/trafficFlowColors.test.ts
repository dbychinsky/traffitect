import { describe, expect, it } from 'vitest';
import { sceneColors } from '#/shared/theme/colors';
import { getTrafficFlowColor } from '#/shared/theme/trafficFlowColors';

describe('getTrafficFlowColor', () => {
    it.each([
        [0, sceneColors.trafficFlowCongested],
        [0.199, sceneColors.trafficFlowCongested],
        [0.2, sceneColors.trafficFlowSlow],
        [0.4, sceneColors.trafficFlowModerate],
        [0.6, sceneColors.trafficFlowGood],
        [0.799, sceneColors.trafficFlowGood],
        [0.8, sceneColors.trafficFlowFree],
        [1, sceneColors.trafficFlowFree],
        [undefined, sceneColors.trafficFlowUnknown],
    ])('maps efficiency %s to %s', (efficiency, color) => {
        expect(getTrafficFlowColor(efficiency)).toBe(color);
    });
});
