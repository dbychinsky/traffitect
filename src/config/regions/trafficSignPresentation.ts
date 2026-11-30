import type { TrafficSignType } from '#/roads/trafficSigns';
import type { LaneUseControlSignType } from '#/roads/laneUseControlSigns';

/**
 * Identifies the regional traffic-sign visual standard.
 */
export type TrafficSignStandardId = 'US';

/**
 * Describes the regional visual shape and label of a semantic sign.
 */
export interface TrafficSignPresentation {
    readonly faceColor: string;
    readonly label: string;
    readonly labelColor: string;
    readonly shape: 'octagon' | 'yield-triangle';
}

export interface LaneUseControlSignPresentation {
    readonly borderColor: string;
    readonly faceColor: string;
    readonly legendColor: string;
}

const US_LANE_USE_SIGN_PRESENTATIONS: Readonly<
    Record<LaneUseControlSignType, LaneUseControlSignPresentation>
> = Object.freeze({
    'r3-7-left': Object.freeze({
        borderColor: '#111111',
        faceColor: '#ffffff',
        legendColor: '#111111',
    }),
    'r3-7-right': Object.freeze({
        borderColor: '#111111',
        faceColor: '#ffffff',
        legendColor: '#111111',
    }),
    'r3-8': Object.freeze({
        borderColor: '#111111',
        faceColor: '#ffffff',
        legendColor: '#111111',
    }),
});

const US_SIGN_PRESENTATIONS: Readonly<
    Record<TrafficSignType, TrafficSignPresentation>
> = Object.freeze({
    stop: Object.freeze({
        faceColor: '#d62828',
        label: 'STOP',
        labelColor: '#ffffff',
        shape: 'octagon',
    }),
    yield: Object.freeze({
        faceColor: '#d62828',
        label: 'YIELD',
        labelColor: '#d62828',
        shape: 'yield-triangle',
    }),
});

/**
 * Resolves the US visual presentation without changing semantic sign meaning.
 */
export function resolveTrafficSignPresentation(
    standardId: TrafficSignStandardId,
    type: TrafficSignType,
): TrafficSignPresentation {
    if (standardId === 'US') {
        return US_SIGN_PRESENTATIONS[type];
    }

    return US_SIGN_PRESENTATIONS[type];
}

/**
 * Resolves the regional color treatment for lane-use control signs.
 */
export function resolveLaneUseControlSignPresentation(
    standardId: TrafficSignStandardId,
    type: LaneUseControlSignType,
): LaneUseControlSignPresentation {
    if (standardId === 'US') {
        return US_LANE_USE_SIGN_PRESENTATIONS[type];
    }

    return US_LANE_USE_SIGN_PRESENTATIONS[type];
}
