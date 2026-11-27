import { useRoadEditorStore } from '#/state/roadEditorStore';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadNetwork, RoadNode, RoadSegment } from '#/roads/network';
import type { TrafficSign } from '#/roads/trafficSigns';
import type {
    CrosswalkMarkingOverride,
    RoadMarkingConfiguration,
    SegmentCrosswalkMarking,
} from '#/roads/markings/roadMarkingConfiguration';

/**
 * Development helpers exposed on `window.traffitect` for bug reports.
 */
export interface TraffitectDevTools {
    /**
     * Returns the current road network, including traffic signs, as JSON.
     */
    readonly exportNetwork: () => string;
}

declare global {
    interface Window {
        traffitect?: TraffitectDevTools;
    }
}

/**
 * Serializes the current road network so a scene can be reproduced in tests.
 */
export function exportRoadNetworkJson(): string {
    return JSON.stringify(useRoadEditorStore.getState().network, null, 2);
}

/**
 * Parses and validates a network copied from the development export.
 */
export function parseRoadNetworkJson(json: string): RoadNetwork {
    let value: unknown;

    try {
        value = JSON.parse(json) as unknown;
    } catch {
        throw new Error('The value is not valid JSON.');
    }

    if (!isRecord(value)) {
        throw new Error('The JSON root must be an object.');
    }

    const nodes: readonly RoadNode[] = parseNodes(value.nodes);
    const nodeIds: ReadonlySet<string> = new Set(nodes.map((node) => node.id));
    const segments: readonly RoadSegment[] = parseSegments(
        value.segments,
        nodeIds,
    );
    const segmentIds: ReadonlySet<string> = new Set(
        segments.map((segment) => segment.id),
    );
    const segmentsById: ReadonlyMap<string, RoadSegment> = new Map(
        segments.map((segment) => [segment.id, segment]),
    );

    const markingConfiguration: RoadMarkingConfiguration | undefined =
        parseRoadMarkingConfiguration(
            value.markingConfiguration,
            nodeIds,
            segmentIds,
            segmentsById,
        );

    return {
        nodes,
        segments,
        trafficSigns: parseTrafficSigns(
            value.trafficSigns,
            nodeIds,
            segmentIds,
        ),
        ...(markingConfiguration === undefined ? {} : { markingConfiguration }),
    };
}

function parseRoadMarkingConfiguration(
    value: unknown,
    nodeIds: ReadonlySet<string>,
    segmentIds: ReadonlySet<string>,
    segmentsById: ReadonlyMap<string, RoadSegment>,
): RoadMarkingConfiguration | undefined {
    if (value === undefined) {
        return undefined;
    }

    const configuration = requireRecord(value, 'markingConfiguration');

    if (
        configuration.crosswalks !== undefined &&
        !Array.isArray(configuration.crosswalks)
    ) {
        throw new Error('markingConfiguration.crosswalks must be an array.');
    }

    const seenApproaches: Set<string> = new Set();
    const crosswalks: readonly CrosswalkMarkingOverride[] = (
        configuration.crosswalks ?? []
    ).map((entry, index) => {
        const override = requireRecord(
            entry,
            `markingConfiguration.crosswalks[${index}]`,
        );
        const nodeId = requireString(
            override.nodeId,
            `markingConfiguration.crosswalks[${index}].nodeId`,
        );
        const segmentId = requireString(
            override.segmentId,
            `markingConfiguration.crosswalks[${index}].segmentId`,
        );

        if (!nodeIds.has(nodeId) || !segmentIds.has(segmentId)) {
            throw new Error(
                `Crosswalk override '${nodeId}:${segmentId}' references unknown geometry.`,
            );
        }
        const segment: RoadSegment | undefined = segmentsById.get(segmentId);
        if (
            segment === undefined ||
            (segment.startNodeId !== nodeId && segment.endNodeId !== nodeId)
        ) {
            throw new Error(
                `Crosswalk override '${nodeId}:${segmentId}' does not own a road mouth.`,
            );
        }
        if (override.mode !== 'custom' && override.mode !== 'disabled') {
            throw new Error(
                `markingConfiguration.crosswalks[${index}].mode must be custom or disabled.`,
            );
        }

        const key: string = `${nodeId}:${segmentId}`;
        if (seenApproaches.has(key)) {
            throw new Error(`Duplicate crosswalk override '${key}'.`);
        }
        seenApproaches.add(key);

        return { mode: override.mode, nodeId, segmentId };
    });

    const segmentCrosswalks: readonly SegmentCrosswalkMarking[] =
        parseSegmentCrosswalks(configuration.segmentCrosswalks, segmentIds);

    return {
        crosswalks,
        ...(segmentCrosswalks.length === 0 ? {} : { segmentCrosswalks }),
    };
}

function parseSegmentCrosswalks(
    value: unknown,
    segmentIds: ReadonlySet<string>,
): readonly SegmentCrosswalkMarking[] {
    if (value === undefined) {
        return [];
    }
    if (!Array.isArray(value)) {
        throw new Error(
            'markingConfiguration.segmentCrosswalks must be an array.',
        );
    }

    const seenIds: Set<string> = new Set();
    return value.map((entry, index) => {
        const crosswalk = requireRecord(
            entry,
            `markingConfiguration.segmentCrosswalks[${index}]`,
        );
        const id = requireString(
            crosswalk.id,
            `markingConfiguration.segmentCrosswalks[${index}].id`,
        );
        const segmentId = requireString(
            crosswalk.segmentId,
            `markingConfiguration.segmentCrosswalks[${index}].segmentId`,
        );
        const distanceAlongSegment = requireFiniteNumber(
            crosswalk.distanceAlongSegment,
            `markingConfiguration.segmentCrosswalks[${index}].distanceAlongSegment`,
        );

        if (!segmentIds.has(segmentId)) {
            throw new Error(
                `Segment crosswalk '${id}' references unknown geometry.`,
            );
        }
        if (distanceAlongSegment < 0) {
            throw new Error(
                `markingConfiguration.segmentCrosswalks[${index}].distanceAlongSegment must not be negative.`,
            );
        }
        if (!seenIds.add(id)) {
            throw new Error(`Duplicate segment crosswalk '${id}'.`);
        }

        return { distanceAlongSegment, id, segmentId };
    });
}

function parseNodes(value: unknown): readonly RoadNode[] {
    if (!Array.isArray(value)) {
        throw new Error('The network must contain a nodes array.');
    }

    const ids: Set<string> = new Set();

    return value.map((entry, index) => {
        const node = requireRecord(entry, `nodes[${index}]`);
        const id = requireString(node.id, `nodes[${index}].id`);

        if (!ids.add(id)) {
            throw new Error(`Duplicate node id '${id}'.`);
        }

        return {
            id,
            point: parsePoint(node.point, `nodes[${index}].point`),
        };
    });
}

function parseSegments(
    value: unknown,
    nodeIds: ReadonlySet<string>,
): readonly RoadSegment[] {
    if (!Array.isArray(value)) {
        throw new Error('The network must contain a segments array.');
    }

    const ids: Set<string> = new Set();

    return value.map((entry, index) => {
        const segment = requireRecord(entry, `segments[${index}]`);
        const id = requireString(segment.id, `segments[${index}].id`);
        const startNodeId = requireString(
            segment.startNodeId,
            `segments[${index}].startNodeId`,
        );
        const endNodeId = requireString(
            segment.endNodeId,
            `segments[${index}].endNodeId`,
        );
        const profile = parseRoadProfile(
            segment.profile,
            `segments[${index}].profile`,
        );

        if (!ids.add(id)) {
            throw new Error(`Duplicate segment id '${id}'.`);
        }
        if (!nodeIds.has(startNodeId) || !nodeIds.has(endNodeId)) {
            throw new Error(`Segment '${id}' references an unknown node.`);
        }
        if (startNodeId === endNodeId) {
            throw new Error(`Segment '${id}' cannot connect a node to itself.`);
        }

        const controlPoint: RoadPoint | undefined =
            segment.controlPoint === undefined
                ? undefined
                : parsePoint(
                      segment.controlPoint,
                      `segments[${index}].controlPoint`,
                  );

        return controlPoint === undefined
            ? { endNodeId, id, profile, startNodeId }
            : { controlPoint, endNodeId, id, profile, startNodeId };
    });
}

function parseTrafficSigns(
    value: unknown,
    nodeIds: ReadonlySet<string>,
    segmentIds: ReadonlySet<string>,
): readonly TrafficSign[] {
    if (value === undefined) {
        return [];
    }
    if (!Array.isArray(value)) {
        throw new Error('The trafficSigns field must be an array.');
    }

    return value.map((entry, index) => {
        const sign = requireRecord(entry, `trafficSigns[${index}]`);
        const id = requireString(sign.id, `trafficSigns[${index}].id`);
        const nodeId = requireString(
            sign.nodeId,
            `trafficSigns[${index}].nodeId`,
        );
        const segmentId = requireString(
            sign.segmentId,
            `trafficSigns[${index}].segmentId`,
        );

        if (!nodeIds.has(nodeId) || !segmentIds.has(segmentId)) {
            throw new Error(
                `Traffic sign '${id}' references unknown geometry.`,
            );
        }
        if (sign.type !== 'stop' && sign.type !== 'yield') {
            throw new Error(`Traffic sign '${id}' has an unknown type.`);
        }

        return {
            headingRadians: requireFiniteNumber(
                sign.headingRadians,
                `trafficSigns[${index}].headingRadians`,
            ),
            id,
            nodeId,
            position: parsePoint(
                sign.position,
                `trafficSigns[${index}].position`,
            ),
            segmentId,
            type: sign.type,
        };
    });
}

function parsePoint(value: unknown, fieldName: string): RoadPoint {
    const point = requireRecord(value, fieldName);

    return {
        x: requireFiniteNumber(point.x, `${fieldName}.x`),
        z: requireFiniteNumber(point.z, `${fieldName}.z`),
    };
}

function parseRoadProfile(value: unknown, fieldName: string): RoadProfile {
    if (
        value === 'two-lane' ||
        value === 'four-lane' ||
        value === 'one-way-one-lane' ||
        value === 'one-way-two-lane' ||
        value === 'one-way-four-lane'
    ) {
        return value;
    }

    throw new Error(`${fieldName} has an unknown road profile.`);
}

function requireRecord(
    value: unknown,
    fieldName: string,
): Record<string, unknown> {
    if (isRecord(value)) {
        return value;
    }

    throw new Error(`${fieldName} must be an object.`);
}

function requireString(value: unknown, fieldName: string): string {
    if (typeof value === 'string' && value.length > 0) {
        return value;
    }

    throw new Error(`${fieldName} must be a non-empty string.`);
}

function requireFiniteNumber(value: unknown, fieldName: string): number {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }

    throw new Error(`${fieldName} must be a finite number.`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Exposes `window.traffitect.exportNetwork()` in development builds only.
 *
 * Usage in the browser console: `copy(traffitect.exportNetwork())`.
 */
export function registerDevNetworkExport(): void {
    if (!import.meta.env.DEV) {
        return;
    }

    window.traffitect = { exportNetwork: exportRoadNetworkJson };
}
