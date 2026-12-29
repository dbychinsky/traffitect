import { useMemo, type ReactElement } from 'react';
import { Html } from '@react-three/drei';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import {
    resolveScenarioTrafficLocationPresentations,
    type ScenarioTrafficLocationPresentation,
} from '#/gameplay/scenarioTrafficPresentation';
import type { RoadNetwork } from '#/roads/network';
import { resolveParkingPlaces } from '#/scenery/parking';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import styles from './ScenarioTrafficLocations.module.css';

interface ScenarioTrafficLocationsProps {
    readonly graph: LaneGraph;
    readonly isVisible: boolean;
    readonly network: RoadNetwork;
}

const LABEL_ELEVATION: number = 4.5;
const MARKER_ELEVATION: number = 0.18;

/**
 * Renders scenario locations and current road access without intercepting input.
 */
export function ScenarioTrafficLocations({
    graph,
    isVisible,
    network,
}: ScenarioTrafficLocationsProps): ReactElement | null {
    const scenario = useGameModeStore((state) => state.scenario);
    const parkingPlaces = useMemo(
        () => resolveParkingPlaces(scenario.initialScenery),
        [scenario],
    );

    if (!isVisible) {
        return null;
    }

    const presentations = resolveScenarioTrafficLocationPresentations(
        network,
        graph,
        scenario.trafficLocations,
        scenario.initialNetwork,
        parkingPlaces,
    );

    return (
        <group raycast={ignoreRaycast}>
            {presentations.map((presentation) => (
                <LocationPresentation
                    key={presentation.location.id}
                    presentation={presentation}
                />
            ))}
        </group>
    );
}

interface LocationPresentationProps {
    readonly presentation: ScenarioTrafficLocationPresentation;
}

function LocationPresentation({
    presentation,
}: LocationPresentationProps): ReactElement {
    const locationStyle: string = getLocationStyle(presentation.location.type);
    const labelPosition = presentation.labelPosition;

    return (
        <>
            {labelPosition === null ? null : (
                <Html
                    center
                    className={styles.labelAnchor}
                    pointerEvents="none"
                    position={[
                        labelPosition.x,
                        LABEL_ELEVATION,
                        labelPosition.z,
                    ]}
                >
                    <div className={`${styles.label} ${locationStyle}`}>
                        <span>{presentation.location.displayName}</span>
                        {presentation.isAvailable ? null : (
                            <span className={styles.unavailableLabel}>
                                Access unavailable
                            </span>
                        )}
                    </div>
                </Html>
            )}
            {presentation.accessMarkers.map((marker) => (
                <Html
                    key={`${marker.segmentId}:${marker.nodeId}`}
                    center
                    className={styles.markerAnchor}
                    pointerEvents="none"
                    position={[
                        marker.position.x,
                        MARKER_ELEVATION,
                        marker.position.z,
                    ]}
                >
                    <div
                        aria-label={`${presentation.location.displayName} road access`}
                        className={`${styles.accessMarkers} ${locationStyle}`}
                    >
                        <AccessMarker
                            direction="arrival"
                            isAvailable={marker.arrivalAvailable}
                        />
                        <AccessMarker
                            direction="departure"
                            isAvailable={marker.departureAvailable}
                        />
                    </div>
                </Html>
            ))}
        </>
    );
}

interface AccessMarkerProps {
    readonly direction: 'arrival' | 'departure';
    readonly isAvailable: boolean;
}

function AccessMarker({
    direction,
    isAvailable,
}: AccessMarkerProps): ReactElement {
    const markerStyle: string = isAvailable
        ? styles.availableMarker
        : styles.unavailableMarker;
    const markerLabel: string = direction === 'arrival' ? 'IN' : 'OUT';
    const accessibleDirection: string =
        direction === 'arrival' ? 'arrival' : 'departure';

    return (
        <span
            aria-label={`${accessibleDirection} ${isAvailable ? 'available' : 'unavailable'}`}
            className={`${styles.accessMarker} ${markerStyle}`}
            title={`${accessibleDirection} ${isAvailable ? 'available' : 'unavailable'}`}
        >
            {markerLabel}
        </span>
    );
}

function getLocationStyle(
    type: 'employment' | 'external-connection' | 'residential',
): string {
    switch (type) {
        case 'residential':
            return styles.residential;
        case 'employment':
            return styles.employment;
        case 'external-connection':
            return styles.externalConnection;
    }
}

function ignoreRaycast(): null {
    return null;
}
