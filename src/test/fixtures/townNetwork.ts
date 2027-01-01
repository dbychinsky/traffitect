import townNetworkFile from '#/test/fixtures/town-network.json';
import { parseRoadNetworkJson } from '#/persistence/roadNetworkFile';
import type { RoadNetwork } from '#/roads/network';

/** A large road network with a highway, a street grid, and turning circles. */
export const TOWN_NETWORK: RoadNetwork = parseRoadNetworkJson(
    JSON.stringify(townNetworkFile),
);
