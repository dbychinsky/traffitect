import { useEffect, type ReactElement } from 'react';
import { useRoadEditorStore, type RoadShape } from '#/state/roadEditorStore';
import {
    getRoadProfileWithDirection,
    isOneWayRoadProfile,
    type RoadProfile,
} from '#/roads/model';
import styles from './RoadToolbar.module.css';

export function RoadToolbar(): ReactElement {
    const activateRoadTool = useRoadEditorStore(
        (state) => state.activateRoadTool,
    );
    const cancelRoad = useRoadEditorStore((state) => state.cancelRoad);
    const deactivateRoadTool = useRoadEditorStore(
        (state) => state.deactivateRoadTool,
    );
    const draft = useRoadEditorStore((state) => state.draft);
    const finishRoad = useRoadEditorStore((state) => state.finishRoad);
    const isRoadToolActive = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const isRoadRemovalToolActive = useRoadEditorStore(
        (state) => state.isRoadRemovalToolActive,
    );
    const canRedo = useRoadEditorStore((state) => state.redoStack.length > 0);
    const redo = useRoadEditorStore((state) => state.redo);
    const canUndo = useRoadEditorStore((state) => state.undoStack.length > 0);
    const isRoadMagnetEnabled = useRoadEditorStore(
        (state) => state.isRoadMagnetEnabled,
    );
    const selectedRoadProfile = useRoadEditorStore(
        (state) => state.selectedRoadProfile,
    );
    const selectedRoadShape = useRoadEditorStore(
        (state) => state.selectedRoadShape,
    );
    const toggleOneWayRoad = useRoadEditorStore(
        (state) => state.toggleOneWayRoad,
    );
    const selectRoadRemovalTool = useRoadEditorStore(
        (state) => state.selectRoadRemovalTool,
    );
    const selectRoadTool = useRoadEditorStore((state) => state.selectRoadTool);
    const setRoadMagnetEnabled = useRoadEditorStore(
        (state) => state.setRoadMagnetEnabled,
    );
    const undo = useRoadEditorStore((state) => state.undo);

    useRoadKeyboardControls(
        isRoadToolActive || isRoadRemovalToolActive,
        draft !== null,
        selectedRoadShape,
        activateRoadTool,
        deactivateRoadTool,
        finishRoad,
        cancelRoad,
        undo,
        redo,
    );

    return (
        <section
            aria-label="Road construction tools"
            className={`${styles.root} road-toolbar`}
        >
            <h2 className={styles.title}>Road tools</h2>
            <div className={`${styles.group} ${styles.roadTypeGroup}`}>
                <ToolbarSectionHeader icon="road-type" title="Road type" />
                <div className={styles.roadTypeOptions}>
                    <RoadOptionButton
                        active={
                            selectedRoadProfile === 'one-way-one-lane' &&
                            selectedRoadShape === 'straight'
                        }
                        ariaLabel="Straight one-lane road"
                        icon="one-way"
                        onClick={() =>
                            selectRoadTool('one-way-one-lane', 'straight')
                        }
                    />
                    <RoadOptionButton
                        active={
                            selectedRoadProfile === 'one-way-one-lane' &&
                            selectedRoadShape === 'curved'
                        }
                        ariaLabel="Curved one-lane road"
                        icon="curved"
                        onClick={() =>
                            selectRoadTool('one-way-one-lane', 'curved')
                        }
                    />
                    <RoadOptionButton
                        active={isRoadToolSelected(
                            selectedRoadProfile,
                            selectedRoadShape,
                            'two-lane',
                            'straight',
                        )}
                        ariaLabel="Straight two-lane road"
                        icon="straight"
                        onClick={() => selectRoadTool('two-lane', 'straight')}
                    />
                    <RoadOptionButton
                        active={isRoadToolSelected(
                            selectedRoadProfile,
                            selectedRoadShape,
                            'two-lane',
                            'curved',
                        )}
                        ariaLabel="Curved two-lane road"
                        icon="curved"
                        onClick={() => selectRoadTool('two-lane', 'curved')}
                    />
                    <RoadOptionButton
                        active={isRoadToolSelected(
                            selectedRoadProfile,
                            selectedRoadShape,
                            'four-lane',
                            'straight',
                        )}
                        ariaLabel="Straight four-lane road"
                        icon="straight-four"
                        onClick={() => selectRoadTool('four-lane', 'straight')}
                    />
                    <RoadOptionButton
                        active={isRoadToolSelected(
                            selectedRoadProfile,
                            selectedRoadShape,
                            'four-lane',
                            'curved',
                        )}
                        ariaLabel="Curved four-lane road"
                        icon="curved-four"
                        onClick={() => selectRoadTool('four-lane', 'curved')}
                    />
                </div>
            </div>
            <div className={styles.group}>
                <ToolbarSectionHeader icon="settings" title="Settings" />
                <div className={styles.directionOptions}>
                    <RoadOptionButton
                        active={!isOneWayRoadProfile(selectedRoadProfile)}
                        ariaLabel="Two-way road"
                        icon="two-way"
                        onClick={() => {
                            if (isOneWayRoadProfile(selectedRoadProfile)) {
                                toggleOneWayRoad();
                            }
                        }}
                    />
                    <RoadOptionButton
                        active={isOneWayRoadProfile(selectedRoadProfile)}
                        ariaLabel="One-way road"
                        disabled={selectedRoadProfile === 'one-way-one-lane'}
                        icon="arrow-right"
                        onClick={toggleOneWayRoad}
                    />
                </div>
                <SnappingControl
                    enabled={isRoadMagnetEnabled}
                    onToggle={() => setRoadMagnetEnabled(!isRoadMagnetEnabled)}
                />
            </div>
            <div className={styles.group}>
                <ToolbarSectionHeader icon="editing" title="Editing" />
                <RoadOptionButton
                    active={isRoadRemovalToolActive}
                    ariaLabel="Remove road section"
                    icon="remove"
                    wide
                    onClick={selectRoadRemovalTool}
                />
            </div>
            <div className={styles.group}>
                <ToolbarSectionHeader icon="history" title="History" />
                <div className={styles.historyOptions}>
                    <RoadOptionButton
                        ariaLabel="Undo last road action"
                        disabled={!canUndo}
                        icon="arrow-left"
                        isToggle={false}
                        onClick={undo}
                    />
                    <RoadOptionButton
                        ariaLabel="Redo last road action"
                        disabled={!canRedo}
                        icon="arrow-right"
                        isToggle={false}
                        onClick={redo}
                    />
                </div>
            </div>
        </section>
    );
}

interface ToolbarSectionHeaderProps {
    readonly icon: RoadIconKind;
    readonly title: string;
}

function ToolbarSectionHeader({
    icon,
    title,
}: ToolbarSectionHeaderProps): ReactElement {
    return (
        <h3 className={styles.sectionHeader}>
            <RoadIcon kind={icon} />
            <span>{title}</span>
        </h3>
    );
}

interface SnappingControlProps {
    readonly enabled: boolean;
    readonly onToggle: () => void;
}

function SnappingControl({
    enabled,
    onToggle,
}: SnappingControlProps): ReactElement {
    const label: string = enabled
        ? 'Disable road magnet'
        : 'Enable road magnet';

    return (
        <button
            aria-label={label}
            aria-pressed={enabled}
            className={styles.snappingControl}
            title={label}
            type="button"
            onClick={onToggle}
        >
            <RoadIcon kind="magnet" />
            <span className={styles.switchTrack} aria-hidden="true">
                <span className={styles.switchThumb} />
            </span>
        </button>
    );
}

interface RoadOptionButtonProps {
    readonly active?: boolean;
    readonly ariaLabel: string;
    readonly disabled?: boolean;
    readonly icon: RoadIconKind;
    readonly isToggle?: boolean;
    readonly wide?: boolean;
    readonly onClick?: () => void;
}

function RoadOptionButton({
    active = false,
    ariaLabel,
    disabled = false,
    icon,
    isToggle = true,
    wide = false,
    onClick,
}: RoadOptionButtonProps): ReactElement {
    return (
        <button
            aria-label={ariaLabel}
            aria-pressed={isToggle ? active : undefined}
            className={
                wide ? `${styles.option} ${styles.wideOption}` : styles.option
            }
            disabled={disabled}
            title={ariaLabel}
            type="button"
            onClick={onClick}
        >
            <RoadIcon kind={icon} />
        </button>
    );
}

type RoadIconKind =
    | 'arrow-left'
    | 'arrow-right'
    | 'editing'
    | 'straight'
    | 'curved'
    | 'straight-four'
    | 'curved-four'
    | 'history'
    | 'one-way'
    | 'magnet'
    | 'remove'
    | 'road-type'
    | 'settings'
    | 'two-way';

function RoadIcon({ kind }: { readonly kind: RoadIconKind }): ReactElement {
    if (
        kind === 'road-type' ||
        kind === 'settings' ||
        kind === 'editing' ||
        kind === 'history'
    ) {
        return <SectionIcon kind={kind} />;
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

    if (kind === 'magnet') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M14 12v13a10 10 0 0 0 20 0V12" />
                <path d="M10 12h8M30 12h8" />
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

function SectionIcon({
    kind,
}: {
    readonly kind: 'road-type' | 'settings' | 'editing' | 'history';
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

function isRoadToolSelected(
    selectedProfile: RoadProfile,
    selectedShape: RoadShape,
    profile: RoadProfile,
    shape: RoadShape,
): boolean {
    return (
        isSameRoadProfileFamily(selectedProfile, profile) &&
        selectedShape === shape
    );
}

function isSameRoadProfileFamily(
    selectedProfile: RoadProfile,
    profile: RoadProfile,
): boolean {
    if (selectedProfile === 'one-way-one-lane') {
        return profile === 'one-way-one-lane';
    }

    return getRoadProfileWithDirection(selectedProfile, false) === profile;
}

function useRoadKeyboardControls(
    isToolActive: boolean,
    hasDraft: boolean,
    selectedRoadShape: RoadShape,
    activateRoadTool: () => void,
    deactivateRoadTool: () => void,
    finishRoad: () => void,
    cancelRoad: () => void,
    undo: () => void,
    redo: () => void,
): void {
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.ctrlKey && event.key.toLowerCase() === 'z') {
                event.preventDefault();
                undo();
                return;
            }

            if (event.ctrlKey && event.key.toLowerCase() === 'y') {
                event.preventDefault();
                redo();
                return;
            }

            if (event.key.toLowerCase() === 'r') {
                activateRoadTool();
                return;
            }

            if (!isToolActive) {
                return;
            }

            if (event.key === 'Enter' && selectedRoadShape !== 'straight') {
                finishRoad();
            }

            if (event.key === 'Escape') {
                if (hasDraft) {
                    cancelRoad();
                } else {
                    deactivateRoadTool();
                }
            }
        };

        window.addEventListener('keydown', onKeyDown);

        return () => window.removeEventListener('keydown', onKeyDown);
    }, [
        activateRoadTool,
        cancelRoad,
        deactivateRoadTool,
        finishRoad,
        hasDraft,
        isToolActive,
        redo,
        selectedRoadShape,
        undo,
    ]);
}
