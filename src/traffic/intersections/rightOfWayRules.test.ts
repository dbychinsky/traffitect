import { describe, expect, it } from 'vitest';
import type { RoadProfile, RoadProfileDefinition } from '#/roads/model';
import type { Lane, LaneConnection } from '#/traffic/lanes/laneGraph';
import type { IntersectionConflict } from '#/traffic/intersections/intersectionConflicts';
import {
    RIGHT_OF_WAY_RULES,
    resolveRightOfWay,
    type RightOfWayContext,
    type RightOfWayRule,
} from '#/traffic/intersections/rightOfWayRules';
import {
    getRoadPriorityWeight,
    ROAD_PRIORITY_WEIGHTS,
} from '#/traffic/intersections/roadPriorityWeight';

describe('road priority weights', () => {
    it('weighs the smallest road 1, a two-lane road 2, and a four-lane road 4', () => {
        expect(getRoadPriorityWeight('one-way-one-lane')).toBe(1);
        expect(getRoadPriorityWeight('two-lane')).toBe(2);
        expect(getRoadPriorityWeight('four-lane')).toBe(4);
    });

    it('gives a one-way road the weight of the same number of lanes', () => {
        expect(getRoadPriorityWeight('one-way-two-lane')).toBe(2);
        expect(getRoadPriorityWeight('one-way-four-lane')).toBe(4);
    });

    it('weighs an asymmetric road by its total lane count', () => {
        expect(getRoadPriorityWeight('asymmetric-1-forward-2-backward')).toBe(
            3,
        );
        expect(getRoadPriorityWeight('asymmetric-2-forward-1-backward')).toBe(
            3,
        );
        expect(getRoadPriorityWeight('asymmetric-2-forward-3-backward')).toBe(
            5,
        );
        expect(getRoadPriorityWeight('asymmetric-3-forward-2-backward')).toBe(
            5,
        );
    });

    it('is immutable and covers every road profile definition', () => {
        const profiles: readonly RoadProfileDefinition[] = [
            'asymmetric-1-forward-2-backward',
            'asymmetric-2-forward-1-backward',
            'asymmetric-2-forward-3-backward',
            'asymmetric-3-forward-2-backward',
            'four-lane',
            'highway',
            'one-way-four-lane',
            'one-way-one-lane',
            'one-way-two-lane',
            'two-lane',
        ];

        expect(Object.isFrozen(ROAD_PRIORITY_WEIGHTS)).toBe(true);
        expect(Object.keys(ROAD_PRIORITY_WEIGHTS).sort()).toEqual(
            [...profiles].sort(),
        );
    });
});

describe('right-of-way rule order', () => {
    it('applies road weight, then left turns, then priority to the right', () => {
        expect(RIGHT_OF_WAY_RULES.map((rule) => rule.id)).toEqual([
            'traffic-sign-control',
            'road-weight',
            'left-turn-yields',
            'priority-to-right',
        ]);
    });

    it('lets a rule placed in front override the road weight', () => {
        const context: RightOfWayContext = createContext(
            'four-lane',
            'two-lane',
        );
        const frontRule: RightOfWayRule = {
            evaluate: () => ({
                decision: 'first-yields',
                reason: 'priority-to-right',
            }),
            id: 'front-rule',
        };

        expect(resolveRightOfWay(context).decision).toBe('second-yields');
        expect(
            resolveRightOfWay(context, [frontRule, ...RIGHT_OF_WAY_RULES])
                .decision,
        ).toBe('first-yields');
    });

    it('makes STOP yield to an uncontrolled conflicting approach', () => {
        const context: RightOfWayContext = createContext(
            'two-lane',
            'two-lane',
            'stop',
            null,
        );

        expect(resolveRightOfWay(context)).toMatchObject({
            decision: 'first-yields',
            reason: 'traffic-sign-control',
        });
    });

    it('makes YIELD wait for an uncontrolled conflicting approach', () => {
        const context: RightOfWayContext = createContext(
            'two-lane',
            'two-lane',
            'yield',
            null,
        );

        expect(resolveRightOfWay(context)).toMatchObject({
            decision: 'first-yields',
            reason: 'traffic-sign-control',
        });
    });

    it('does not give YIELD priority over STOP', () => {
        const context: RightOfWayContext = createContext(
            'four-lane',
            'two-lane',
            'stop',
            'yield',
        );

        expect(resolveRightOfWay(context)).toMatchObject({
            decision: 'second-yields',
            reason: 'priority-to-heavier-road',
        });
    });
});

function createContext(
    firstProfile: RoadProfile,
    secondProfile: RoadProfile,
    firstApproachControl: RightOfWayContext['firstApproachControl'] = null,
    secondApproachControl: RightOfWayContext['secondApproachControl'] = null,
): RightOfWayContext {
    const conflict: IntersectionConflict = {
        firstConnectionId: 'first',
        firstPathInterval: { end: 1, start: 0 },
        nodeId: 'center',
        secondConnectionId: 'second',
        secondPathInterval: { end: 1, start: 0 },
        type: 'crossing',
    };

    return {
        approachDirections: {
            first: { x: 1, z: 0 },
            second: { x: 0, z: -1 },
        },
        conflict,
        firstConnection: createConnection('first'),
        firstApproachControl,
        firstSourceLane: createLane('first', firstProfile),
        secondConnection: createConnection('second'),
        secondApproachControl,
        secondSourceLane: createLane('second', secondProfile),
    };
}

function createConnection(id: string): LaneConnection {
    return {
        id,
        movement: 'straight',
        nodeId: 'center',
        sourceLaneId: `${id}:source`,
        targetLaneId: `${id}:target`,
    };
}

function createLane(id: string, roadProfile: RoadProfile): Lane {
    return {
        centerline: [
            { x: 0, z: 0 },
            { x: 1, z: 0 },
        ],
        connectivity: { incomingLaneIds: [], outgoingLaneIds: [] },
        direction: 'forward',
        endNodeId: 'center',
        id: `${id}:source`,
        index: 0,
        roadProfile,
        segmentId: `${id}:segment`,
        speedLimit: 2,
        startNodeId: `${id}:start`,
        width: 0.625,
    };
}
