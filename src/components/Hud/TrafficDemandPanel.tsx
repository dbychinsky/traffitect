import { useEffect, useState, type ReactElement } from 'react';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import type {
    ScenarioTrafficLocation,
    ScenarioTrafficRelationship,
} from '#/gameplay/scenarioTraffic';
import styles from './TrafficDemandPanel.module.css';

/**
 * Provides compact controls for the active scenario demand mix.
 */
export function TrafficDemandPanel(): ReactElement | null {
    const mode = useGameModeStore((state) => state.mode);
    const scenario = useGameModeStore((state) => state.scenario);
    const weights = useGameModeStore((state) => state.trafficDemandWeights);
    const setWeight = useGameModeStore((state) => state.setTrafficDemandWeight);
    const resetWeights = useGameModeStore(
        (state) => state.resetTrafficDemandWeights,
    );
    const [viewport, setViewport] = useState(() => ({
        height: window.innerHeight,
        width: window.innerWidth,
    }));

    useEffect(() => {
        function updateViewport(): void {
            setViewport({
                height: window.innerHeight,
                width: window.innerWidth,
            });
        }

        window.addEventListener('resize', updateViewport);
        window.addEventListener('orientationchange', updateViewport);
        return () => {
            window.removeEventListener('resize', updateViewport);
            window.removeEventListener('orientationchange', updateViewport);
        };
    }, []);

    if (mode !== 'scenario') {
        return null;
    }

    const totalWeight: number = scenario.trafficRelationships.reduce(
        (total, relationship) => total + (weights[relationship.id] ?? 0),
        0,
    );
    const panelClassName: string = styles.root;
    const isCompactViewport: boolean =
        viewport.width < 768 || viewport.height <= 500;
    const isLandscape: boolean = viewport.width > viewport.height;
    const defaultPosition =
        isCompactViewport && isLandscape
            ? { x: viewport.width - 360, y: 8 }
            : isCompactViewport
              ? { x: 68, y: 280 }
              : { x: 1032, y: 332 };

    return (
        <ManagedHudPanel
            className={panelClassName}
            defaultCollapsed
            defaultPosition={defaultPosition}
            windowId="traffic-demand"
            title="Traffic demand"
        >
            <section
                aria-label="Traffic demand relationships"
                className={styles.content}
            >
                <p className={styles.explanation}>
                    Weights set the relative trip distribution. Traffic
                    intensity controls overall request frequency.
                </p>
                <div className={styles.relationships}>
                    {scenario.trafficRelationships.map((relationship) => (
                        <TrafficDemandRelationshipControl
                            key={relationship.id}
                            locations={scenario.trafficLocations}
                            relationship={relationship}
                            totalWeight={totalWeight}
                            weight={weights[relationship.id] ?? 0}
                            onChange={setWeight}
                        />
                    ))}
                </div>
                <button
                    className={styles.resetButton}
                    type="button"
                    onClick={resetWeights}
                >
                    Reset defaults
                </button>
            </section>
        </ManagedHudPanel>
    );
}

function TrafficDemandRelationshipControl({
    locations,
    relationship,
    totalWeight,
    weight,
    onChange,
}: {
    readonly locations: readonly ScenarioTrafficLocation[];
    readonly relationship: ScenarioTrafficRelationship;
    readonly totalWeight: number;
    readonly weight: number;
    readonly onChange: (relationshipId: string, weight: number) => void;
}): ReactElement {
    const originName: string =
        locations.find(
            (location) => location.id === relationship.originLocationId,
        )?.displayName ?? 'Unknown origin';
    const destinationName: string =
        locations.find(
            (location) => location.id === relationship.destinationLocationId,
        )?.displayName ?? 'Unknown destination';
    const percentage: string =
        totalWeight === 0 ? '0.0' : ((weight / totalWeight) * 100).toFixed(1);

    return (
        <label className={styles.relationship}>
            <span className={styles.route}>
                {originName} → {destinationName}
            </span>
            <input
                aria-label={`${originName} to ${destinationName} weight`}
                className={styles.slider}
                max={100}
                min={0}
                step={1}
                type="range"
                value={weight}
                onChange={(event) =>
                    onChange(relationship.id, Number(event.currentTarget.value))
                }
            />
            <output
                aria-label={`${originName} to ${destinationName} effective demand`}
                className={styles.value}
            >
                {weight} · {percentage}%
            </output>
        </label>
    );
}
