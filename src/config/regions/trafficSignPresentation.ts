import type { TrafficSignType } from '#/roads/trafficSigns';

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
