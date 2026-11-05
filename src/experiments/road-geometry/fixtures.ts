import type { RoadPoint } from '#/roads/model';

export type RoadGeometryLengthMode = 'long' | 'short';

export interface RoadGeometryFixture {
    readonly id: string;
    readonly label: string;
    readonly turnAnglesDegrees: readonly number[];
}

export const ROAD_GEOMETRY_FIXTURES: readonly RoadGeometryFixture[] = [
    { id: 'straight', label: '0° continuation', turnAnglesDegrees: [0] },
    { id: 'turn-45', label: '45° right turn', turnAnglesDegrees: [45] },
    { id: 'turn-90', label: '90° right turn', turnAnglesDegrees: [90] },
    { id: 'turn-133', label: '133° right turn', turnAnglesDegrees: [133] },
    { id: 'turn-140', label: '140° right turn', turnAnglesDegrees: [140] },
    { id: 'turn-left-90', label: '90° left turn', turnAnglesDegrees: [-90] },
    { id: 'turn-left-140', label: '140° left turn', turnAnglesDegrees: [-140] },
    {
        id: 'consecutive',
        label: 'Two consecutive turns',
        turnAnglesDegrees: [90, -45],
    },
];

const FIXTURE_SEGMENT_LENGTHS: Readonly<
    Record<RoadGeometryLengthMode, number>
> = {
    long: 12,
    short: 4,
};

/**
 * Creates deterministic world points for a named geometry fixture.
 */
export function createRoadGeometryFixturePoints(
    fixture: RoadGeometryFixture,
    lengthMode: RoadGeometryLengthMode,
): readonly RoadPoint[] {
    const segmentLength: number = FIXTURE_SEGMENT_LENGTHS[lengthMode];
    const points: RoadPoint[] = [{ x: 0, z: 0 }];
    let heading: number = 0;

    for (const turnAngleDegrees of fixture.turnAnglesDegrees) {
        const previousPoint: RoadPoint = points.at(-1)!;
        const nextPoint: RoadPoint = {
            x: previousPoint.x + Math.cos(heading) * segmentLength,
            z: previousPoint.z + Math.sin(heading) * segmentLength,
        };

        points.push(nextPoint);
        heading += (turnAngleDegrees * Math.PI) / 180;
    }

    const lastPoint: RoadPoint = points.at(-1)!;
    points.push({
        x: lastPoint.x + Math.cos(heading) * segmentLength,
        z: lastPoint.z + Math.sin(heading) * segmentLength,
    });

    return points;
}
