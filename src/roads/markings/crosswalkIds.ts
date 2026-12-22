/**
 * Identifies the road approach crossed by one automatic crosswalk.
 */
export interface CrosswalkApproach {
    readonly nodeId: string;
    readonly segmentId: string;
}

/**
 * Creates the stable semantic identity for one junction road-mouth crosswalk.
 */
export function createRoadCrosswalkId(approach: CrosswalkApproach): string {
    return `crosswalk:${approach.nodeId}:${approach.segmentId}`;
}
