import { describe, expect, it } from 'vitest';
import {
    createEfficiencyLines,
    EFFICIENCY_CHART_SECONDS,
    EFFICIENCY_PLOT,
} from '#/components/Hud/efficiencyHistoryGeometry';

describe('createEfficiencyLines', () => {
    it('covers the last ten minutes from the left to the right edge', () => {
        const currentSeconds: number = 1000;
        const [line] = createEfficiencyLines(
            [
                { efficiency: 1, endSeconds: currentSeconds - 601 },
                {
                    efficiency: 1,
                    endSeconds: currentSeconds - EFFICIENCY_CHART_SECONDS,
                },
                { efficiency: 0, endSeconds: currentSeconds },
            ],
            currentSeconds,
        );

        expect(EFFICIENCY_CHART_SECONDS).toBe(600);
        expect(line).toHaveLength(2);
        expect(line[0]).toMatchObject({
            x: EFFICIENCY_PLOT.left,
            y: EFFICIENCY_PLOT.top,
        });
        expect(line[1]).toMatchObject({
            x: EFFICIENCY_PLOT.right,
            y: EFFICIENCY_PLOT.bottom,
        });
    });

    it('returns no line without defined values', () => {
        expect(createEfficiencyLines([], 0)).toEqual([]);
        expect(
            createEfficiencyLines([{ efficiency: null, endSeconds: 5 }], 5),
        ).toEqual([]);
    });
});
