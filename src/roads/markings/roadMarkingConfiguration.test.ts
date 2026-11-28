import { describe, expect, it } from 'vitest';
import {
    CURVED_MAIN_DOUBLE_YELLOW_JUNCTION_NETWORK,
    MIXED_WIDTH_T_JUNCTION_NETWORK,
    PERPENDICULAR_T_JUNCTION_NETWORK,
    SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK,
} from '#/roads/junctionRounding.fixture';
import {
    insertRoadSegment,
    removeRoadSection,
    type RoadNetwork,
} from '#/roads/network';
import {
    getCrosswalkMarkingOverride,
    getLaneMovementConfiguration,
    setCrosswalkMarkingOverride,
    setCustomLaneMovementConfiguration,
} from '#/roads/markings/roadMarkingConfiguration';
import { resolveRoadCrosswalks } from '#/roads/markings/roadMarkingResolution';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

describe('road marking configuration', () => {
    it('keeps automatic crosswalk generation when the configuration is absent', () => {
        const network: RoadNetwork = PERPENDICULAR_T_JUNCTION_NETWORK;
        const crosswalks = resolveCrosswalks(network);

        expect(crosswalks).not.toHaveLength(0);
    });

    it('suppresses one automatic crosswalk through a persistent disabled override', () => {
        const network: RoadNetwork = PERPENDICULAR_T_JUNCTION_NETWORK;
        const crosswalk = requireCrosswalk(network);
        const disabled: RoadNetwork = requireConfiguredNetwork(
            network,
            crosswalk.approach,
            'disabled',
        );

        expect(
            resolveCrosswalks(disabled).some(
                (candidate) => candidate.id === crosswalk.id,
            ),
        ).toBe(false);
        expect(
            resolveCrosswalks(disabled).some(
                (candidate) => candidate.id === crosswalk.id,
            ),
        ).toBe(false);
    });

    it('restores an eligible crosswalk when its override changes to custom', () => {
        const network: RoadNetwork = PERPENDICULAR_T_JUNCTION_NETWORK;
        const crosswalk = requireCrosswalk(network);
        const disabled: RoadNetwork = requireConfiguredNetwork(
            network,
            crosswalk.approach,
            'disabled',
        );
        const custom: RoadNetwork = requireConfiguredNetwork(
            disabled,
            crosswalk.approach,
            'custom',
        );

        expect(
            resolveCrosswalks(custom).some(
                (candidate) => candidate.id === crosswalk.id,
            ),
        ).toBe(true);
        expect(
            getCrosswalkMarkingOverride(custom, crosswalk.approach)?.mode,
        ).toBe('custom');
    });

    it('manages crosswalk overrides independently by road mouth', () => {
        const network: RoadNetwork = PERPENDICULAR_T_JUNCTION_NETWORK;
        const [first, second] = resolveCrosswalks(network);
        const configured: RoadNetwork = requireConfiguredNetwork(
            requireConfiguredNetwork(network, first.approach, 'disabled'),
            second.approach,
            'custom',
        );

        expect(
            getCrosswalkMarkingOverride(configured, first.approach)?.mode,
        ).toBe('disabled');
        expect(
            getCrosswalkMarkingOverride(configured, second.approach)?.mode,
        ).toBe('custom');
        expect(
            resolveCrosswalks(configured).some(
                (crosswalk) => crosswalk.id === first.id,
            ),
        ).toBe(false);
        expect(
            resolveCrosswalks(configured).some(
                (crosswalk) => crosswalk.id === second.id,
            ),
        ).toBe(true);
    });

    it('preserves segment placements when a junction override changes', () => {
        const crosswalk = requireCrosswalk(PERPENDICULAR_T_JUNCTION_NETWORK);
        const network: RoadNetwork = {
            ...PERPENDICULAR_T_JUNCTION_NETWORK,
            markingConfiguration: {
                crosswalks: [],
                segmentCrosswalks: [
                    {
                        distanceAlongSegment: 1,
                        id: 'crosswalk:segment:main:1',
                        segmentId: crosswalk.approach.segmentId,
                    },
                ],
            },
        };
        const configured = requireConfiguredNetwork(
            network,
            crosswalk.approach,
            'disabled',
        );

        expect(configured.markingConfiguration?.segmentCrosswalks).toHaveLength(
            1,
        );
        expect(configured.markingConfiguration?.crosswalks).toHaveLength(1);
    });

    it('suppresses an outgoing one-way road mouth without affecting others', () => {
        const network: RoadNetwork = MIXED_WIDTH_T_JUNCTION_NETWORK;
        const crosswalk = resolveCrosswalks(network).find(
            (candidate) => candidate.approach.segmentId === 'one-way-side',
        );

        if (crosswalk === undefined) {
            throw new Error('Expected an outgoing one-way crosswalk.');
        }

        const disabled: RoadNetwork = requireConfiguredNetwork(
            network,
            crosswalk.approach,
            'disabled',
        );

        expect(resolveCrosswalks(disabled)).not.toContainEqual(crosswalk);
        expect(resolveCrosswalks(disabled)).not.toHaveLength(0);
    });

    it.each([
        ['curved', CURVED_MAIN_DOUBLE_YELLOW_JUNCTION_NETWORK],
        ['short', SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK],
    ] as const)(
        'keeps eligible %s approaches under effective resolution',
        (_, network) => {
            expect(resolveCrosswalks(network)).not.toHaveLength(0);
        },
    );

    it('rejects an override without an existing road-mouth owner', () => {
        expect(
            setCrosswalkMarkingOverride(
                PERPENDICULAR_T_JUNCTION_NETWORK,
                { nodeId: 'missing', segmentId: 'missing' },
                'custom',
            ),
        ).toBeNull();
    });

    it('migrates an override to the split segment retaining its junction mouth', () => {
        const network: RoadNetwork = createSplitNetwork();
        const configured: RoadNetwork = requireConfiguredNetwork(
            network,
            { nodeId: 'junction', segmentId: 'approach' },
            'disabled',
        );
        const result = insertRoadSegment(
            configured,
            null,
            { x: -5, z: -5 },
            null,
            { x: -5, z: 5 },
        );

        if (!result.success) {
            throw new Error(result.error);
        }

        const junctionSegment = result.network.segments.find(
            (segment) =>
                segment.id !== 'north' &&
                segment.id !== 'south' &&
                (segment.startNodeId === 'junction' ||
                    segment.endNodeId === 'junction'),
        );
        if (junctionSegment === undefined) {
            throw new Error('Missing replacement junction segment.');
        }

        expect(
            getCrosswalkMarkingOverride(result.network, {
                nodeId: 'junction',
                segmentId: junctionSegment.id,
            })?.mode,
        ).toBe('disabled');
        expect(result.network.markingConfiguration?.crosswalks).toHaveLength(1);
    });

    it('migrates lane-use configuration to the split segment retaining its junction mouth', () => {
        const configured: RoadNetwork =
            requireLaneMovementNetwork(createSplitNetwork());
        const result = insertRoadSegment(
            configured,
            null,
            { x: -5, z: -5 },
            null,
            { x: -5, z: 5 },
        );

        if (!result.success) {
            throw new Error(result.error);
        }

        const junctionSegment = result.network.segments.find(
            (segment) =>
                segment.id !== 'north' &&
                segment.id !== 'south' &&
                (segment.startNodeId === 'junction' ||
                    segment.endNodeId === 'junction'),
        );
        if (junctionSegment === undefined) {
            throw new Error('Missing replacement junction segment.');
        }

        expect(
            getLaneMovementConfiguration(result.network, {
                direction: 'forward',
                laneIndex: 0,
                nodeId: 'junction',
                segmentId: junctionSegment.id,
            }),
        ).toMatchObject({
            allowedMovements: ['left'],
            arrowVisibility: 'visible',
            mode: 'custom',
        });
    });

    it('removes orphaned overrides when their owning segment is deleted', () => {
        const network: RoadNetwork = requireConfiguredNetwork(
            {
                nodes: [
                    { id: 'outer', point: { x: -1, z: 0 } },
                    { id: 'junction', point: { x: 0, z: 0 } },
                ],
                segments: [
                    {
                        endNodeId: 'junction',
                        id: 'approach',
                        profile: 'two-lane',
                        startNodeId: 'outer',
                    },
                ],
            },
            { nodeId: 'junction', segmentId: 'approach' },
            'disabled',
        );
        const result = removeRoadSection(network, 'approach', {
            x: -0.5,
            z: 0,
        });

        if (!result.success) {
            throw new Error(result.error);
        }

        expect(result.network.markingConfiguration).toBeUndefined();
    });
});

function resolveCrosswalks(network: RoadNetwork) {
    return resolveRoadCrosswalks(
        network,
        createRoadRenderLayout(network),
        buildLaneGraph(network),
        {
            roadsideTreatment: 'sidewalk',
            standard: DEFAULT_ROAD_MARKING_STANDARD,
        },
    );
}

function requireCrosswalk(network: RoadNetwork) {
    const crosswalk = resolveCrosswalks(network)[0];

    if (crosswalk === undefined) {
        throw new Error('Expected an automatic crosswalk.');
    }

    return crosswalk;
}

function requireConfiguredNetwork(
    network: RoadNetwork,
    approach: { readonly nodeId: string; readonly segmentId: string },
    mode: 'custom' | 'disabled',
): RoadNetwork {
    const configured = setCrosswalkMarkingOverride(network, approach, mode);

    if (configured === null) {
        throw new Error('Expected a valid crosswalk owner.');
    }

    return configured;
}

function requireLaneMovementNetwork(network: RoadNetwork): RoadNetwork {
    const configured: RoadNetwork | null = setCustomLaneMovementConfiguration(
        network,
        {
            allowedMovements: ['left'],
            owner: {
                direction: 'forward',
                laneIndex: 0,
                nodeId: 'junction',
                segmentId: 'approach',
            },
        },
    );

    if (configured === null) {
        throw new Error('Expected a valid lane movement owner.');
    }

    return configured;
}

function createSplitNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'outer', point: { x: -10, z: 0 } },
            { id: 'junction', point: { x: 0, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
            { id: 'south', point: { x: 0, z: -10 } },
        ],
        segments: [
            {
                endNodeId: 'junction',
                id: 'approach',
                profile: 'two-lane',
                startNodeId: 'outer',
            },
            {
                endNodeId: 'north',
                id: 'north',
                profile: 'two-lane',
                startNodeId: 'junction',
            },
            {
                endNodeId: 'south',
                id: 'south',
                profile: 'two-lane',
                startNodeId: 'junction',
            },
        ],
    };
}
