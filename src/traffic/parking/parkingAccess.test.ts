import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/roads/network';
import type { ParkingPlace } from '#/scenery/parking';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    resolveParkingAccess,
    type ParkingAccess,
} from '#/traffic/parking/parkingAccess';
import {
    createArrivalPath,
    createDeparturePath,
    createLotExitPath,
    sampleParkingPath,
} from '#/traffic/parking/parkingPath';
import {
    SMALL_TOWN_NETWORK,
    SMALL_TOWN_PLACES,
} from '#/traffic/parking/smallTown.fixture';

describe('resolveParkingAccess', () => {
    it('prefers the lane on the side of the driveway', () => {
        const { arrivals, departures } = getAccess(SMALL_TOWN_NETWORK);

        expect(arrivals.map(({ isNearSide }) => isNearSide)).toEqual([
            true,
            false,
        ]);
        // Vehicles keep to the right, so the southern lane leads east.
        expect(Math.cos(arrivals[0].pose.headingRadians)).toBeCloseTo(1);
        expect(arrivals[0].pose.position.z).toBeGreaterThan(0);
        expect(departures[0].laneId).toBe(arrivals[0].laneId);
        expect(departures[1].laneId).toBe(arrivals[1].laneId);
    });

    it('turns off before the entrance and backs out beyond it', () => {
        const { arrivals, departures } = getAccess(SMALL_TOWN_NETWORK);
        const entranceX = getPlace('home').entrance.position.x;

        expect(arrivals[0].pose.position.x).toBeLessThan(entranceX);
        expect(arrivals[1].pose.position.x).toBeGreaterThan(entranceX);
        expect(departures[0].distance).toBeCloseTo(arrivals[0].distance);
    });

    it('follows the current road and not a removed one', () => {
        const divided: RoadNetwork = {
            nodes: [
                ...SMALL_TOWN_NETWORK.nodes,
                { id: 'middle', point: { x: 0, z: 0 } },
            ],
            segments: [
                {
                    endNodeId: 'middle',
                    id: 'first',
                    profile: 'two-lane',
                    startNodeId: 'west',
                },
                {
                    endNodeId: 'east',
                    id: 'second',
                    profile: 'two-lane',
                    startNodeId: 'middle',
                },
            ],
        };

        expect(getAccess(divided).arrivals[0].laneId).toContain('first');
        expect(getAccess({ nodes: [], segments: [] })).toEqual({
            arrivals: [],
            departures: [],
        });
        expect(
            getAccess({ ...divided, segments: divided.segments.slice(1) })
                .arrivals,
        ).toEqual([]);
    });
});

describe('parking paths', () => {
    const place = getPlace('home');
    const [space] = place.spaces;
    const { arrivals, departures } = getAccess(SMALL_TOWN_NETWORK);

    it('connects the lane with the space in both directions', () => {
        const arrival = createArrivalPath(arrivals[0].pose, place, space);
        const departure = createDeparturePath(departures[0].pose, place, space);

        expect(sampleParkingPath(arrival, 0)).toEqual(arrivals[0].pose);
        expect(sampleParkingPath(arrival, 1)).toEqual(space.pose);
        expect(sampleParkingPath(departure, 0)).toEqual(space.pose);
        expect(sampleParkingPath(departure, 1)).toEqual(departures[0].pose);
    });

    it('moves without jumps', () => {
        const path = createArrivalPath(arrivals[1].pose, place, space);
        const step: number = path.length / 100;
        let previous = sampleParkingPath(path, 0);

        for (let index: number = 1; index <= 100; index += 1) {
            const pose = sampleParkingPath(path, index / 100);
            const turn: number = pose.headingRadians - previous.headingRadians;

            expect(
                Math.hypot(
                    pose.position.x - previous.position.x,
                    pose.position.z - previous.position.z,
                ),
            ).toBeLessThanOrEqual(step * 1.01);
            expect(
                Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))),
            ).toBeLessThan(0.3);
            previous = pose;
        }
    });

    it('needs no way through a lot beside the road', () => {
        expect(createLotExitPath(place, space)).toBeNull();
    });
});

function getPlace(id: string): ParkingPlace {
    const place = SMALL_TOWN_PLACES.get(id);
    if (place === undefined) throw new Error(`Missing parking place ${id}.`);

    return place;
}

function getAccess(network: RoadNetwork): ParkingAccess {
    return resolveParkingAccess(
        network,
        buildLaneGraph(network),
        getPlace('home'),
    );
}
