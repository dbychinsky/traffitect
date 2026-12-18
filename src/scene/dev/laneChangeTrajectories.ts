import type { RoadPoint } from '#/roads/model';
import type { LaneChangeFixture } from '#/scene/dev/laneChangeFixture';

/** Trajectories currently displayed or retained for individual vehicles. */
export type LaneChangeTrajectories = Readonly<
    Record<string, readonly RoadPoint[]>
>;

/** Synchronizes displayed geometry with active maneuvers and their rejections. */
export function synchronizeLaneChangeTrajectories(
    current: LaneChangeTrajectories,
    fixture: LaneChangeFixture,
): LaneChangeTrajectories {
    let next: LaneChangeTrajectories = current;
    for (const id of fixture.vehicleIds) {
        const points = fixture.simulation.getLaneChange(id)?.metrics.points;
        if (points !== undefined && !sameGeometry(next[id], points)) {
            next = { ...next, [id]: points };
        } else if (
            points === undefined &&
            fixture.simulation.getLaneChangeRejection(id) !== null
        ) {
            next = removeLaneChangeTrajectory(next, id);
        }
    }
    return next;
}

/** Removes one vehicle's trajectory without affecting other vehicles. */
export function removeLaneChangeTrajectory(
    current: LaneChangeTrajectories,
    id: string,
): LaneChangeTrajectories {
    if (current[id] === undefined) return current;
    const next = { ...current };
    delete next[id];
    return next;
}

function sameGeometry(
    first: readonly RoadPoint[] | undefined,
    second: readonly RoadPoint[],
): boolean {
    return (
        first === second ||
        (first !== undefined &&
            first.length === second.length &&
            first.every(
                (point, index) =>
                    point.x === second[index].x && point.z === second[index].z,
            ))
    );
}
