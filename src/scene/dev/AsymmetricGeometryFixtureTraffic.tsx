import { useFrame } from '@react-three/fiber';
import { useMemo, type ReactElement } from 'react';
import {
    createVehicleModelPool,
    type VehicleModelPool,
    type VehicleModelSlot,
} from '#/scene/vehicles/models/vehicleModelFactory';
import { updateVehicleMeshes } from '#/scene/vehicles/vehicleMeshUpdates';
import { ASYMMETRIC_FIXTURE_MAXIMUM_VEHICLE_COUNT } from '#/traffic/vehicles/asymmetricFixtureTraffic';
import type { RoutePlanTrafficSession } from '#/traffic/vehicles/routePlanTrafficSession';

const MAX_RENDER_FRAME_DELTA_SECONDS: number = 0.05;

interface AsymmetricGeometryFixtureTrafficProps {
    readonly session: RoutePlanTrafficSession;
}

/**
 * Advances the fixture traffic session and renders its vehicles with the
 * production vehicle models, without React state per frame.
 */
export function AsymmetricGeometryFixtureTraffic({
    session,
}: AsymmetricGeometryFixtureTrafficProps): ReactElement {
    const vehicleModelPool: VehicleModelPool = useMemo(
        () => createVehicleModelPool(ASYMMETRIC_FIXTURE_MAXIMUM_VEHICLE_COUNT),
        [],
    );

    useFrame((state, delta) => {
        session.advance(Math.min(delta, MAX_RENDER_FRAME_DELTA_SECONDS));
        updateVehicleMeshes(
            vehicleModelPool.slots,
            session.getInterpolatedVehicles(),
            session.getVehicleSignals(),
            state.clock.elapsedTime,
        );
    });

    return (
        <group>
            {vehicleModelPool.slots.map((slot: VehicleModelSlot) => (
                <primitive
                    key={slot.group.uuid}
                    object={slot.group}
                    dispose={null}
                />
            ))}
        </group>
    );
}
