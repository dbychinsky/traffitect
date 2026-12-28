import type { ScenarioGoals } from '#/gameplay/scenarioGoals';
import type {
    ScenarioTrafficLocation,
    ScenarioTrafficRelationship,
} from '#/gameplay/scenarioTraffic';
import type { RoadServiceDepot } from '#/roadService/depot';
import type { RoadNetwork } from '#/roads/network';
import type { SceneryObject } from '#/scenery/scenery';

/**
 * Describes the initial state of a playable scenario.
 */
export interface ScenarioDefinition {
    readonly id: string;
    readonly name: string;
    readonly description: string;
    /** A scenario without goals is played freely. */
    readonly goals?: ScenarioGoals;
    readonly initialDepots: readonly RoadServiceDepot[];
    readonly initialNetwork: RoadNetwork;
    /** Buildings and surroundings; they have no effect on traffic. */
    readonly initialScenery: readonly SceneryObject[];
    readonly initialCamera: {
        readonly position: readonly [number, number, number];
        readonly target: readonly [number, number, number];
    };
    readonly trafficLocations: readonly ScenarioTrafficLocation[];
    readonly trafficRelationships: readonly ScenarioTrafficRelationship[];
    readonly trafficDemand: {
        readonly maximumPendingTrips: number;
        readonly seed: number;
    };
}
