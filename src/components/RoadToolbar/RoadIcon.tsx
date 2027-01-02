import type { ReactElement } from 'react';
import styles from './RoadToolbar.module.css';

/** Identifies the icon rendered by a road toolbar control. */
export type RoadIconKind =
    | 'asymmetric-1-2'
    | 'asymmetric-2-1'
    | 'asymmetric-2-3'
    | 'asymmetric-3-2'
    | 'arrow-left'
    | 'arrow-right'
    | 'camera'
    | 'chart'
    | 'chevron-down'
    | 'chevron-up'
    | 'close'
    | 'editing'
    | 'file'
    | 'flow-overlay'
    | 'straight'
    | 'curved'
    | 'straight-four'
    | 'crosswalk'
    | 'curved-four'
    | 'demand'
    | 'depot'
    | 'work-zone'
    | 'drag'
    | 'goal'
    | 'highway'
    | 'history'
    | 'lane-lines'
    | 'line-dashed'
    | 'line-double'
    | 'line-none'
    | 'line-solid'
    | 'line-solid-dashed'
    | 'one-way'
    | 'magnet'
    | 'pause'
    | 'play'
    | 'redo'
    | 'undo'
    | 'markings'
    | 'remove'
    | 'restore'
    | 'road-type'
    | 'settings'
    | 'sidewalk-none'
    | 'sidewalk-residential'
    | 'sidewalk-urban'
    | 'speed-limit'
    | 'stop-line'
    | 'stop-sign'
    | 'traffic-light'
    | 'yield-line'
    | 'yield-sign'
    | 'turn-lane-left'
    | 'turn-lane-right'
    | 'two-way'
    | 'vehicle';

/** Renders a semantic SVG icon used by the road toolbar. */
export function RoadIcon({
    kind,
}: {
    readonly kind: RoadIconKind;
}): ReactElement {
    if (
        kind === 'road-type' ||
        kind === 'settings' ||
        kind === 'editing' ||
        kind === 'markings' ||
        kind === 'history'
    ) {
        return <SectionIcon kind={kind} />;
    }

    if (kind === 'turn-lane-left' || kind === 'turn-lane-right') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <g
                    transform={
                        kind === 'turn-lane-left'
                            ? 'translate(48 0) scale(-1 1)'
                            : undefined
                    }
                >
                    <path d="M14 42V8M8 14l6-6 6 6" />
                    <path d="M26 42V22q0-4 4-4h10M34 12l6 6-6 6" />
                </g>
            </svg>
        );
    }

    if (kind === 'arrow-left' || kind === 'arrow-right') {
        const arrowPath: string =
            kind === 'arrow-left'
                ? 'M20 14l-10 10 10 10'
                : 'M28 14l10 10-10 10';

        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M10 24h28" />
                <path d={arrowPath} />
            </svg>
        );
    }

    if (
        kind === 'asymmetric-1-2' ||
        kind === 'asymmetric-2-1' ||
        kind === 'asymmetric-2-3' ||
        kind === 'asymmetric-3-2'
    ) {
        return <AsymmetricRoadIcon kind={kind} />;
    }

    if (kind === 'chevron-down' || kind === 'chevron-up') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path
                    d={
                        kind === 'chevron-down'
                            ? 'M12 18l12 12 12-12'
                            : 'M12 30l12-12 12 12'
                    }
                />
            </svg>
        );
    }

    if (kind === 'close') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M14 14l20 20M34 14L14 34" />
            </svg>
        );
    }

    if (kind === 'traffic-light') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <rect x="14" y="4" width="20" height="40" rx="4" />
                <circle cx="24" cy="13" r="3" />
                <circle cx="24" cy="24" r="3" />
                <circle cx="24" cy="35" r="3" />
            </svg>
        );
    }

    if (kind === 'camera') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M8 16h8l3-5h10l3 5h8v22H8z" />
                <circle cx="24" cy="27" r="7" />
            </svg>
        );
    }

    if (kind === 'depot') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M7 40V19L24 9l17 10v21" />
                <path d="M15 40V25h18v15M15 30h18M15 35h18" />
            </svg>
        );
    }

    if (kind === 'work-zone') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M7 40h34" />
                <path d="M13 40L22 9h4l9 31M18 24h12M16 32h16" />
            </svg>
        );
    }

    if (kind === 'goal') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M13 42V7" />
                <path d="M13 9h23l-6 8 6 8H13" />
            </svg>
        );
    }

    if (kind === 'chart') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M8 8v32h32" />
                <path d="M14 31l8-10 7 6 10-14" />
            </svg>
        );
    }

    if (kind === 'flow-overlay') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M24 7l17 9-17 9-17-9z" />
                <path d="M7 24l17 9 17-9" />
                <path d="M7 32l17 9 17-9" />
            </svg>
        );
    }

    if (kind === 'demand') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <circle cx="12" cy="24" r="4" />
                <path d="M17 21l15-9M17 27l15 9" />
                <path d="M26 10l7 1-2 7M31 30l2 7-7 1" />
            </svg>
        );
    }

    if (kind === 'file') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M8 38V12h11l4 5h17v21Z" />
            </svg>
        );
    }

    if (kind === 'vehicle') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M7 32v-8l5-3 4-8h16l4 8 5 3v8Z" />
                <circle cx="15" cy="33" r="4" />
                <circle cx="33" cy="33" r="4" />
                <path d="M12 21h24" />
            </svg>
        );
    }

    if (kind === 'drag') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M16 12h2M30 12h2M16 24h2M30 24h2M16 36h2M30 36h2" />
            </svg>
        );
    }

    if (kind === 'pause' || kind === 'play') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path
                    d={
                        kind === 'pause'
                            ? 'M17 12v24M31 12v24'
                            : 'M16 11l22 13-22 13Z'
                    }
                />
            </svg>
        );
    }

    if (kind === 'undo' || kind === 'redo') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path
                    d={
                        kind === 'undo'
                            ? 'M18 12L9 21l9 9M9 21h18a11 11 0 0 1 0 22h-6'
                            : 'M30 12l9 9-9 9M39 21H21a11 11 0 0 0 0 22h6'
                    }
                />
            </svg>
        );
    }

    if (kind === 'magnet') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path
                    d="M12 8h8v17a4 4 0 0 0 8 0V8h8v17a12 12 0 0 1-24 0V8Z"
                    fill="currentColor"
                    stroke="none"
                />
            </svg>
        );
    }

    if (kind === 'remove') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M8 34h28" />
                <path d="M12 38h22" />
                <path d="M14 31V18h11l6 7v6" />
                <path d="M25 18h6l7 7-4 3h-7" />
                <path d="M38 25l4 2-4 7h-6" />
                <path d="M16 34a3 3 0 1 0 6 0" />
                <path d="M28 34a3 3 0 1 0 6 0" />
            </svg>
        );
    }

    if (kind === 'restore') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M12 23a13 13 0 1 0 5-10" />
                <path d="M12 9v8h8" />
            </svg>
        );
    }

    if (kind === 'crosswalk') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M9 10h30M9 38h30" />
                <path d="M12 16h6v16h-6zM22 16h6v16h-6zM32 16h4v16h-4z" />
            </svg>
        );
    }

    if (kind === 'lane-lines') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M12 8v32M36 8v32" />
                <path d="M24 8v7M24 21v7M24 34v6" />
            </svg>
        );
    }

    if (
        kind === 'line-dashed' ||
        kind === 'line-double' ||
        kind === 'line-none' ||
        kind === 'line-solid' ||
        kind === 'line-solid-dashed'
    ) {
        return <LinePatternIcon kind={kind} />;
    }

    if (kind === 'stop-line') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M14 8v32M34 8v32" />
                <path d="M14 30h20" strokeWidth={6} />
            </svg>
        );
    }

    if (kind === 'yield-line') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M8 8v32M40 8v32" />
                <path d="m13 22 5 9 5-9ZM25 22l5 9 5-9Z" />
            </svg>
        );
    }

    if (kind === 'stop-sign') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="m16 8 16 0 8 8v16l-8 8H16l-8-8V16l8-8Z" />
                <path d="M16 24h16" />
            </svg>
        );
    }

    if (
        kind === 'sidewalk-none' ||
        kind === 'sidewalk-residential' ||
        kind === 'sidewalk-urban'
    ) {
        // The road is on the left, and its roadside follows to the right.
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M8 8v8M8 20v8M8 32v8M18 8v32" />
                {kind === 'sidewalk-none' ? null : (
                    <path
                        d={
                            kind === 'sidewalk-urban'
                                ? 'M30 8v32M18 16h12M18 24h12M18 32h12'
                                : 'M31 8v32M41 8v32M31 16h10M31 24h10M31 32h10M24.5 33v-7'
                        }
                    />
                )}
                {kind === 'sidewalk-residential' ? (
                    <circle cx="24.5" cy="21" r="4" />
                ) : null}
            </svg>
        );
    }

    if (kind === 'speed-limit') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <rect height="36" rx="3" width="28" x="10" y="6" />
                <path d="M17 13h14M18 19h12" />
                <path d="M23 26h-6v5h4a3 3 0 0 1 0 6h-4M31 26v11" />
            </svg>
        );
    }

    if (kind === 'highway') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M8 8h32M8 40h32" />
                <path d="M8 14h32M8 34h32" />
                <path d="M8 24h20" strokeDasharray="5 4" />
                <path d="M33 19l6 5-6 5" />
            </svg>
        );
    }

    if (kind === 'yield-sign') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="m24 40-16-28h32L24 40Z" />
                <path d="M17 28h14" />
            </svg>
        );
    }

    if (kind === 'two-way') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M8 24h32M15 17l-7 7 7 7M33 17l7 7-7 7" />
            </svg>
        );
    }

    if (kind === 'curved' || kind === 'curved-four') {
        const isWide: boolean = kind === 'curved-four';

        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                {isWide ? <path d="M8 34C8 18 17 9 34 9" /> : null}
                <path d="M8 39C8 20 17 9 39 9" />
                <path d="M8 29C8 16 15 9 29 9" />
                {isWide ? <path d="M8 24C9 15 14 9 24 9" /> : null}
            </svg>
        );
    }

    if (kind === 'straight-four') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M8 10h32" />
                <path d="M8 38h32" />
                <path d="M8 19h32" strokeDasharray="4 4" />
                <path d="M8 29h32" strokeDasharray="4 4" />
                <path d="M8 24h32" strokeDasharray="4 4" />
            </svg>
        );
    }

    if (kind === 'one-way') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M8 17h32" />
                <path d="M8 31h32" />
                <path d="M14 24h20" />
                <path d="M27 17l7 7-7 7" />
            </svg>
        );
    }

    return (
        <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
            <path d="M8 17h32" />
            <path d="M8 31h32" />
            <path d="M12 24h24" strokeDasharray="4 4" />
        </svg>
    );
}

function LinePatternIcon({
    kind,
}: {
    readonly kind:
        | 'line-dashed'
        | 'line-double'
        | 'line-none'
        | 'line-solid'
        | 'line-solid-dashed';
}): ReactElement {
    const paths: Readonly<Record<typeof kind, readonly string[]>> = {
        'line-dashed': ['M24 6v8M24 20v8M24 34v8'],
        'line-double': ['M20 6v36', 'M28 6v36'],
        'line-none': ['M14 34 34 14', 'M24 6v4M24 38v4'],
        'line-solid': ['M24 6v36'],
        'line-solid-dashed': ['M20 6v36', 'M28 6v8M28 20v8M28 34v8'],
    };

    return (
        <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
            {paths[kind].map((path) => (
                <path key={path} d={path} />
            ))}
        </svg>
    );
}

function SectionIcon({
    kind,
}: {
    readonly kind:
        'road-type' | 'settings' | 'editing' | 'markings' | 'history';
}): ReactElement {
    if (kind === 'road-type') {
        return (
            <svg
                aria-hidden="true"
                className={styles.headerIcon}
                viewBox="0 0 48 48"
            >
                <path d="M12 39 19 9M36 39 29 9M20 24h8M22 17h4M18 31h12" />
            </svg>
        );
    }

    if (kind === 'settings') {
        return (
            <svg
                aria-hidden="true"
                className={styles.headerIcon}
                viewBox="0 0 48 48"
            >
                <path d="m24 8 3 4 5-1 2 5 5 2-1 5 4 3-4 4 1 5-5 2-2 5-5-1-3 4-3-4-5 1-2-5-5-2 1-5-4-4 4-3-1-5 5-2 2-5 5 1 3-4Z" />
                <circle cx="24" cy="24" r="6" />
            </svg>
        );
    }

    if (kind === 'editing') {
        return (
            <svg
                aria-hidden="true"
                className={styles.headerIcon}
                viewBox="0 0 48 48"
            >
                <path d="M10 38 14 26 32 8a5 5 0 0 1 7 7L21 33 10 38Z" />
                <path d="m27 13 8 8M14 26l8 8" />
            </svg>
        );
    }

    if (kind === 'markings') {
        return (
            <svg
                aria-hidden="true"
                className={styles.headerIcon}
                viewBox="0 0 48 48"
            >
                <path d="M8 12h32M8 36h32" />
                <path d="M12 19h6v10h-6zM22 19h6v10h-6zM32 19h4v10h-4z" />
            </svg>
        );
    }

    return (
        <svg
            aria-hidden="true"
            className={styles.headerIcon}
            viewBox="0 0 48 48"
        >
            <path d="M11 24a13 13 0 1 0 5-10" />
            <path d="M11 9v7h7M24 16v9l6 3" />
        </svg>
    );
}

const ASYMMETRIC_ICON_TOP: number = 6;
const ASYMMETRIC_ICON_HEIGHT: number = 36;

/**
 * Draws a road read from left to right.
 *
 * The first number of the kind is the count of forward lanes, drawn below the
 * center line with right-pointing arrows. The second number is the count of
 * backward lanes, drawn above it with left-pointing arrows.
 */
function AsymmetricRoadIcon({
    kind,
}: {
    readonly kind:
        | 'asymmetric-1-2'
        | 'asymmetric-2-1'
        | 'asymmetric-2-3'
        | 'asymmetric-3-2';
}): ReactElement {
    const [forwardCount, backwardCount] = kind
        .replace('asymmetric-', '')
        .split('-')
        .map(Number);
    const laneCount: number = forwardCount + backwardCount;
    const laneHeight: number = ASYMMETRIC_ICON_HEIGHT / laneCount;
    const arrowHead: number = Math.min(3, laneHeight / 3);
    const dividers: number[] = Array.from(
        { length: laneCount - 1 },
        (_, index) => index + 1,
    );
    const lanes: number[] = Array.from(
        { length: laneCount },
        (_, index) => index,
    );

    return (
        <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
            <path d={`M6 ${ASYMMETRIC_ICON_TOP}h36`} />
            <path d={`M6 ${ASYMMETRIC_ICON_TOP + ASYMMETRIC_ICON_HEIGHT}h36`} />
            {dividers.map((divider) => (
                <path
                    key={divider}
                    d={`M6 ${ASYMMETRIC_ICON_TOP + divider * laneHeight}h36`}
                    strokeDasharray={
                        divider === backwardCount ? undefined : '4 4'
                    }
                />
            ))}
            {lanes.map((lane) => {
                const isBackward: boolean = lane < backwardCount;
                const y: number =
                    ASYMMETRIC_ICON_TOP + (lane + 0.5) * laneHeight;
                const tip: number = isBackward ? 14 : 34;
                const tail: number = isBackward ? 34 : 14;
                const back: number = isBackward ? arrowHead : -arrowHead;

                return (
                    <path
                        key={lane}
                        d={`M${tail} ${y}H${tip}m${back} ${-arrowHead}l${-back} ${arrowHead}l${back} ${arrowHead}`}
                    />
                );
            })}
        </svg>
    );
}
