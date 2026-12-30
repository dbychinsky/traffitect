import type { RoadProfile } from '#/roads/model';
import type { RoadNetwork, RoadSegment } from '#/roads/network';

/** Names one of the two equally long ways around the block. */
export type BlockSide = 'north' | 'south';

/** Returns the roads of one way around the block. */
export function getBlockSideSegmentIds(
    side: BlockSide,
): readonly [string, string, string] {
    return [`${side}-1`, side, `${side}-2`];
}

/**
 * Creates two roads in a row that lead to a block with one way around it in the
 * north and one in the south.
 */
export function createBlockNetwork(
    northProfile: RoadProfile,
    southProfile: RoadProfile,
): RoadNetwork {
    return {
        nodes: [
            { id: 'start', point: { x: -30, z: 0 } },
            { id: 'approach', point: { x: -15, z: 0 } },
            { id: 'west', point: { x: 0, z: 0 } },
            { id: 'north-west', point: { x: 0, z: -15 } },
            { id: 'north-east', point: { x: 40, z: -15 } },
            { id: 'south-west', point: { x: 0, z: 15 } },
            { id: 'south-east', point: { x: 40, z: 15 } },
            { id: 'east', point: { x: 40, z: 0 } },
            { id: 'end', point: { x: 55, z: 0 } },
        ],
        segments: [
            createSegment('start', 'start', 'approach'),
            createSegment('approach', 'approach', 'west'),
            ...createSide('north', northProfile),
            ...createSide('south', southProfile),
            createSegment('end', 'east', 'end'),
        ],
    };
}

/** Returns the way around the block that a route takes. */
export function getBlockSide(
    steps: readonly { readonly id: string }[],
): BlockSide | null {
    if (steps.some(({ id }) => id.startsWith('north:'))) return 'north';

    return steps.some(({ id }) => id.startsWith('south:')) ? 'south' : null;
}

function createSide(
    side: BlockSide,
    profile: RoadProfile,
): readonly RoadSegment[] {
    const [west, long, east] = getBlockSideSegmentIds(side);

    return [
        createSegment(west, 'west', `${side}-west`, profile),
        createSegment(long, `${side}-west`, `${side}-east`, profile),
        createSegment(east, `${side}-east`, 'east', profile),
    ];
}

function createSegment(
    id: string,
    startNodeId: string,
    endNodeId: string,
    profile: RoadProfile = 'two-lane',
): RoadSegment {
    return { endNodeId, id, profile, startNodeId };
}
