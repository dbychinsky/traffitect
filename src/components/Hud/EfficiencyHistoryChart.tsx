import {
    memo,
    useState,
    type KeyboardEvent,
    type PointerEvent,
    type ReactElement,
} from 'react';
import {
    createEfficiencyLines,
    EFFICIENCY_CHART_SECONDS,
    EFFICIENCY_PLOT,
    getEfficiencyPlotX,
    getEfficiencyPlotY,
    type EfficiencyPlotPoint,
} from '#/components/Hud/efficiencyHistoryGeometry';
import {
    formatDuration,
    formatEfficiency,
} from '#/components/Hud/trafficStatisticsFormat';
import type { TrafficEfficiencyPoint } from '#/state/trafficStatisticsStore';
import styles from './EfficiencyHistoryChart.module.css';

const EFFICIENCY_TICKS: readonly number[] = [0, 0.5, 1];
const MINUTES: number = EFFICIENCY_CHART_SECONDS / 60;

interface EfficiencyHistoryChartProps {
    readonly currentSeconds: number;
    readonly history: readonly TrafficEfficiencyPoint[];
}

/**
 * Plots the flow efficiency of the last ten simulated minutes.
 *
 * Hovering, tapping, or the arrow keys read one value. A hidden table gives
 * the same values to assistive technology.
 */
export function EfficiencyHistoryChart({
    currentSeconds,
    history,
}: EfficiencyHistoryChartProps): ReactElement {
    const [selectedSeconds, setSelectedSeconds] = useState<number | null>(null);
    const lines = createEfficiencyLines(history, currentSeconds);
    const points: readonly EfficiencyPlotPoint[] = lines.flat();
    const latestPoint: EfficiencyPlotPoint | undefined = points.at(-1);
    const selectedPoint: EfficiencyPlotPoint | undefined = points.find(
        (point) => point.endSeconds === selectedSeconds,
    );

    function selectNearestPoint(event: PointerEvent<HTMLElement>): void {
        const bounds: DOMRect = event.currentTarget.getBoundingClientRect();
        const x: number =
            ((event.clientX - bounds.left) / bounds.width) *
            EFFICIENCY_PLOT.width;
        let nearest: EfficiencyPlotPoint | undefined;
        for (const point of points) {
            if (
                nearest === undefined ||
                Math.abs(point.x - x) < Math.abs(nearest.x - x)
            ) {
                nearest = point;
            }
        }
        setSelectedSeconds(nearest?.endSeconds ?? null);
    }

    function selectWithKeyboard(event: KeyboardEvent<HTMLElement>): void {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
            return;
        }
        // The arrow keys also pan the map.
        event.preventDefault();
        event.stopPropagation();
        const selectedIndex: number =
            selectedPoint === undefined
                ? points.length
                : points.indexOf(selectedPoint);
        const nextIndex: number = Math.min(
            Math.max(selectedIndex + (event.key === 'ArrowLeft' ? -1 : 1), 0),
            points.length - 1,
        );
        setSelectedSeconds(points[nextIndex]?.endSeconds ?? null);
    }

    return (
        <figure className={styles.root}>
            <figcaption className={styles.caption}>
                <span>Flow efficiency history</span>
                <output aria-live="polite">
                    {selectedPoint === undefined
                        ? `Last ${MINUTES} min`
                        : `${formatDuration(currentSeconds - selectedPoint.endSeconds)} ago: ${formatEfficiency(selectedPoint.efficiency)}`}
                </output>
            </figcaption>
            <div
                aria-label="Flow efficiency history. Use the left and right arrow keys to read values."
                className={styles.plot}
                role="group"
                tabIndex={0}
                onBlur={() => setSelectedSeconds(null)}
                onKeyDown={selectWithKeyboard}
                onPointerDown={selectNearestPoint}
                onPointerLeave={() => setSelectedSeconds(null)}
                onPointerMove={selectNearestPoint}
            >
                <svg
                    aria-hidden="true"
                    viewBox={`0 0 ${EFFICIENCY_PLOT.width} ${EFFICIENCY_PLOT.height}`}
                >
                    {EFFICIENCY_TICKS.map((tick) => (
                        <g key={tick}>
                            <line
                                className={styles.grid}
                                x1={EFFICIENCY_PLOT.left}
                                x2={EFFICIENCY_PLOT.right}
                                y1={getEfficiencyPlotY(tick)}
                                y2={getEfficiencyPlotY(tick)}
                            />
                            <text
                                className={styles.tick}
                                textAnchor="end"
                                x={EFFICIENCY_PLOT.left - 4}
                                y={getEfficiencyPlotY(tick) + 3}
                            >
                                {formatEfficiency(tick)}
                            </text>
                        </g>
                    ))}
                    {[MINUTES, MINUTES / 2, 0].map((minutesAgo, index) => (
                        <text
                            key={minutesAgo}
                            className={styles.tick}
                            textAnchor={
                                (['start', 'middle', 'end'] as const)[index]
                            }
                            x={getEfficiencyPlotX(-minutesAgo * 60, 0)}
                            y={EFFICIENCY_PLOT.height - 4}
                        >
                            {minutesAgo === 0 ? 'Now' : `−${minutesAgo} min`}
                        </text>
                    ))}
                    {lines.map((line) => (
                        <g key={line[0].endSeconds}>
                            <path
                                className={styles.area}
                                d={`${createLinePath(line)}V${EFFICIENCY_PLOT.bottom}H${line[0].x}Z`}
                            />
                            <path
                                className={styles.line}
                                data-testid="efficiency-line"
                                d={createLinePath(line)}
                            />
                        </g>
                    ))}
                    {selectedPoint === undefined ? null : (
                        <line
                            className={styles.crosshair}
                            x1={selectedPoint.x}
                            x2={selectedPoint.x}
                            y1={EFFICIENCY_PLOT.top}
                            y2={EFFICIENCY_PLOT.bottom}
                        />
                    )}
                    <Marker point={selectedPoint ?? latestPoint} />
                </svg>
                {points.length === 0 ? (
                    <p className={styles.empty}>No history yet</p>
                ) : null}
            </div>
            <EfficiencyTable history={history} />
        </figure>
    );
}

function Marker({
    point,
}: {
    readonly point: EfficiencyPlotPoint | undefined;
}): ReactElement | null {
    return point === undefined ? null : (
        <circle className={styles.marker} cx={point.x} cy={point.y} r={4} />
    );
}

/**
 * Renders again only when an interval finishes.
 */
const EfficiencyTable = memo(function EfficiencyTable({
    history,
}: {
    readonly history: readonly TrafficEfficiencyPoint[];
}): ReactElement {
    return (
        <div className={styles.visuallyHidden}>
            <table>
                <caption>Flow efficiency by simulation time</caption>
                <thead>
                    <tr>
                        <th scope="col">Simulation time</th>
                        <th scope="col">Efficiency</th>
                    </tr>
                </thead>
                <tbody>
                    {history.map((point) => (
                        <tr key={point.endSeconds}>
                            <th scope="row">
                                {formatDuration(point.endSeconds)}
                            </th>
                            <td>
                                {point.efficiency === null
                                    ? 'No vehicles'
                                    : formatEfficiency(point.efficiency)}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
});

function createLinePath(line: readonly EfficiencyPlotPoint[]): string {
    const path: string = line
        .map(
            ({ x, y }, index) =>
                `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`,
        )
        .join('');

    // A zero-length line makes a single point visible through its round cap.
    return line.length === 1 ? `${path}h0` : path;
}
