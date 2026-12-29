import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import { resolveParkingPlaces } from '#/scenery/parking';
import {
    TRAFFIC_INTENSITY_INTERVAL_SECONDS,
    type TrafficIntensity,
} from '#/state/vehicleDemoStore';
import { MAXIMUM_AUTOMATIC_VEHICLE_COUNT } from '#/traffic/vehicles/automaticTrafficGenerator';

/** Every town stays within the number of vehicles that was measured. */
export const MAXIMUM_TOWN_VEHICLE_COUNT: number = 200;
/** A town requests trips more often than a small map. */
const TOWN_INTERVAL_SHARE: number = 0.5;

/**
 * Limits how many vehicles drive at the same time and how often they start.
 */
export interface TrafficVolume {
    readonly intervalSeconds: Readonly<Record<TrafficIntensity, number>>;
    readonly maximumVehicleCount: number;
}

const DEFAULT_TRAFFIC_VOLUME: TrafficVolume = {
    intervalSeconds: TRAFFIC_INTENSITY_INTERVAL_SECONDS,
    maximumVehicleCount: MAXIMUM_AUTOMATIC_VEHICLE_COUNT,
};

/**
 * Returns the traffic volume of a scenario, or of Sandbox for null.
 *
 * All cars of a town may drive at the same time.
 */
export function resolveTrafficVolume(
    scenario: ScenarioDefinition | null,
): TrafficVolume {
    const residentialIds: ReadonlySet<string> = new Set(
        scenario?.trafficLocations
            .filter(({ type }) => type === 'residential')
            .flatMap(({ parkingIds = [] }) => parkingIds),
    );
    if (scenario === null || residentialIds.size === 0) {
        return DEFAULT_TRAFFIC_VOLUME;
    }

    const carCount: number = [
        ...resolveParkingPlaces(scenario.initialScenery).values(),
    ]
        .filter(({ id }) => residentialIds.has(id))
        .reduce((total, { spaces }) => total + spaces.length, 0);
    const { high, low, normal } = TRAFFIC_INTENSITY_INTERVAL_SECONDS;

    return {
        intervalSeconds: {
            high: high * TOWN_INTERVAL_SHARE,
            low: low * TOWN_INTERVAL_SHARE,
            normal: normal * TOWN_INTERVAL_SHARE,
        },
        maximumVehicleCount: Math.min(
            MAXIMUM_TOWN_VEHICLE_COUNT,
            Math.max(MAXIMUM_AUTOMATIC_VEHICLE_COUNT, carCount),
        ),
    };
}
