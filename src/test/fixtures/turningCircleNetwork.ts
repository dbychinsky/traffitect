import type { RoadNetwork, RoadNode, RoadSegment } from '#/roads/network';

const RADIUS: number = 1.7;
const SEGMENT_COUNT: number = 5;

/** A street from x = -12 that ends in a turning circle around the origin. */
export function createTurningCircleNetwork(): RoadNetwork {
    const angle = (index: number): number =>
        Math.PI - (index * 2 * Math.PI) / SEGMENT_COUNT;
    const nodes: readonly RoadNode[] = Array.from(
        { length: SEGMENT_COUNT },
        (_, index) => ({
            id: `circle-${index}`,
            point: {
                x: Math.cos(angle(index)) * RADIUS,
                z: Math.sin(angle(index)) * RADIUS,
            },
        }),
    );
    const controlRadius: number = RADIUS / Math.cos(Math.PI / SEGMENT_COUNT);
    const ring: readonly RoadSegment[] = nodes.map(({ id }, index) => ({
        controlPoint: {
            x: Math.cos(angle(index + 0.5)) * controlRadius,
            z: Math.sin(angle(index + 0.5)) * controlRadius,
        },
        endNodeId: nodes[(index + 1) % SEGMENT_COUNT].id,
        id: `ring-${index}`,
        isTurningCircle: true,
        profile: 'one-way-one-lane',
        startNodeId: id,
    }));

    return {
        nodes: [...nodes, { id: 'start', point: { x: -12, z: 0 } }],
        segments: [
            {
                endNodeId: 'circle-0',
                id: 'street',
                profile: 'two-lane',
                startNodeId: 'start',
            },
            ...ring,
        ],
    };
}
