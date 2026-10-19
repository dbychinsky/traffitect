import { describe, expect, it } from 'vitest';
import {
    createEmptyRouteNodeSelection,
    extendRouteNodeSelection,
    routeControlPointCount,
} from './routeSelection';

describe('route selection', () => {
    it('extends the user control-point sequence without adding automatic graph nodes', () => {
        const start = extendRouteNodeSelection(
            createEmptyRouteNodeSelection(),
            'node-1',
        );
        const destination = extendRouteNodeSelection(start, 'node-3');
        const nextPoint = extendRouteNodeSelection(destination, 'node-2');

        expect(nextPoint).toEqual({
            originNodeId: 'node-1',
            waypointNodeIds: ['node-3'],
            destinationNodeId: 'node-2',
        });
        expect(routeControlPointCount(nextPoint)).toBe(3);
    });
});
