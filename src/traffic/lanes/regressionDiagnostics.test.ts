import { it } from 'vitest';
import { createAsymmetricGeometryFixtures } from '#/roads/asymmetricGeometryFixtures';
import { resolveAsymmetricFixtureLaneConnectivity } from '#/traffic/lanes/asymmetricFixtureLanes';
import { resolvePhysicalLaneConnections } from '#/traffic/lanes/laneConnectivity';
import { NARROWING_JUNCTION_NETWORK } from '#/traffic/lanes/narrowingJunction.fixture';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

it('prints asymmetric fixture connectivity diagnostics', () => {
    for (const fixture of createAsymmetricGeometryFixtures()) {
        const connectivity = resolveAsymmetricFixtureLaneConnectivity(fixture);
        const trajectoryIds = new Set(
            connectivity.trajectories.map(
                (trajectory) => trajectory.connectionId,
            ),
        );
        const rawConnections = resolvePhysicalLaneConnections(
            connectivity.lanes,
        ).connections;
        console.log(fixture.id, {
            removed: rawConnections
                .filter(
                    (item) =>
                        !connectivity.automaticConnections.some(
                            (active) => active.id === item.id,
                        ),
                )
                .map((item) => {
                    const source = connectivity.lanes.find(
                        (lane) => lane.id === item.sourceLaneId,
                    )!;
                    const target = connectivity.lanes.find(
                        (lane) => lane.id === item.targetLaneId,
                    )!;
                    return {
                        id: item.id,
                        sourceLaneCount: connectivity.lanes.filter(
                            (lane) =>
                                lane.segmentId === source.segmentId &&
                                lane.endNodeId === item.nodeId,
                        ).length,
                        targetLaneCount: connectivity.lanes.filter(
                            (lane) =>
                                lane.segmentId === target.segmentId &&
                                lane.startNodeId === item.nodeId,
                        ).length,
                    };
                }),
            added: connectivity.automaticConnections
                .filter(
                    (item) => !rawConnections.some((raw) => raw.id === item.id),
                )
                .map((item) => item.id),
            automatic: connectivity.automaticConnections.map((item) => item.id),
            candidates: connectivity.candidateConnections.map(
                (item) => item.id,
            ),
            issues: connectivity.trajectoryIssues,
            missing: connectivity.automaticConnections
                .filter((item) => !trajectoryIds.has(item.id))
                .map((item) => item.id),
        });
    }

    console.log(
        'narrowing junction',
        buildLaneGraph(NARROWING_JUNCTION_NETWORK).connections.filter(
            (connection) => connection.nodeId === 'employment-junction',
        ),
    );
});
