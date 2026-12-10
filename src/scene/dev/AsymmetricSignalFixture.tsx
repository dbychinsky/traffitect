import { useMemo, type ReactElement } from 'react';
import type { RoadNode, RoadNetwork, RoadSegment } from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import type { AsymmetricGeometryFixture } from '#/roads/asymmetricGeometryFixtures';
import { TrafficSignalMeshes } from '#/scene/roads/TrafficSignalMeshes';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { generateAutomaticSignalProgram } from '#/traffic/signals/trafficSignalProgram';
import type { JunctionCrossingStop } from '#/traffic/vehicles/vehicleSimulationTypes';

const NO_CROSSING_STOPS: readonly JunctionCrossingStop[] = [];
const NO_SIGN_POSITIONS: readonly RoadPoint[] = [];

/**
 * Displays production signal geometry on the development T-junction fixture.
 */
export function AsymmetricSignalFixture({
    fixture,
}: {
    readonly fixture: AsymmetricGeometryFixture;
}): ReactElement | null {
    const data = useMemo(() => {
        const junction = fixture.junctions[0];
        if (junction === undefined) return null;
        const nodes = new Map<string, RoadNode>();
        const segments: RoadSegment[] = fixture.sections.map((section) => {
            const points = section.referencePathPoints;
            const start = points[0];
            const end = points[points.length - 1];
            const startNodeId =
                section.junctionEndpoint === 'start'
                    ? junction.id
                    : `${section.id}:start`;
            const endNodeId =
                section.junctionEndpoint === 'end'
                    ? junction.id
                    : `${section.id}:end`;
            nodes.set(startNodeId, { id: startNodeId, point: start });
            nodes.set(endNodeId, { id: endNodeId, point: end });
            const midpoint = points[Math.floor(points.length / 2)];
            return {
                id: section.id,
                startNodeId,
                endNodeId,
                profile: section.profile,
                ...(points.length > 2
                    ? {
                          controlPoint: {
                              x: 2 * midpoint.x - (start.x + end.x) / 2,
                              z: 2 * midpoint.z - (start.z + end.z) / 2,
                          },
                      }
                    : {}),
            };
        });
        const network: RoadNetwork = { nodes: [...nodes.values()], segments };
        const graph = buildLaneGraph(network);
        const generated = generateAutomaticSignalProgram(graph, junction.id);
        return generated.success
            ? {
                  graph,
                  network: {
                      ...network,
                      trafficSignalControllers: [generated.controller],
                  },
              }
            : null;
    }, [fixture]);
    return data === null ? null : (
        <TrafficSignalMeshes
            graph={data.graph}
            network={data.network}
            crossingStops={NO_CROSSING_STOPS}
            signPositions={NO_SIGN_POSITIONS}
        />
    );
}
