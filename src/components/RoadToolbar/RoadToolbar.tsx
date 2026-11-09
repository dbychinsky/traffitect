import { useEffect, type ReactElement } from 'react';
import { useRoadEditorStore, type RoadShape } from '#/state/roadEditorStore';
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
    const selectedRoadDirection = useRoadEditorStore(
        (state) => state.selectedRoadDirection,
    );
    const selectedRoadShape = useRoadEditorStore(
        (state) => state.selectedRoadShape,
    );
    const selectRoadDirection = useRoadEditorStore(
        (state) => state.selectRoadDirection,
    );
    const selectRoadShape = useRoadEditorStore(
        (state) => state.selectRoadShape,
    );

    useRoadKeyboardControls(
        isRoadToolActive,
        draft !== null,
        selectedRoadShape,
        activateRoadTool,
        deactivateRoadTool,
        finishRoad,
        cancelRoad,
    );

    return (
        <section
            aria-label="Road construction tools"
            className={`${styles.root} road-toolbar`}
        >
            <h2 className={styles.title}>Road tools</h2>
            <div className={styles.group}>
                <h3 className={styles.groupTitle}>Road shape</h3>
                <div className={styles.options}>
                    <RoadOptionButton
                        active={selectedRoadShape === 'straight'}
                        ariaLabel="Straight road"
                        icon="straight"
                        onClick={() => selectRoadShape('straight')}
                    />
                    <RoadOptionButton
                        active={selectedRoadShape === 'curved'}
                        ariaLabel="Curved road"
                        icon="curved"
                        onClick={() => selectRoadShape('curved')}
                    />
                </div>
            </div>
            <div className={styles.group}>
                <h3 className={styles.groupTitle}>Narrow two-lane road</h3>
                <div className={styles.options}>
                    <RoadOptionButton
                        ariaLabel="One-way road (coming soon)"
                        disabled
                        icon="one-way"
                    />
                    <RoadOptionButton
                        active={selectedRoadDirection === 'two-way'}
                        ariaLabel="Two-way road"
                        icon="two-way"
                        onClick={() => selectRoadDirection('two-way')}
                    />
                </div>
            </div>
        </section>
    );
}

interface RoadOptionButtonProps {
    readonly active?: boolean;
    readonly ariaLabel: string;
    readonly disabled?: boolean;
    readonly icon: RoadIconKind;
    readonly onClick?: () => void;
}

function RoadOptionButton({
    active = false,
    ariaLabel,
    disabled = false,
    icon,
    onClick,
}: RoadOptionButtonProps): ReactElement {
    return (
        <button
            aria-label={ariaLabel}
            aria-pressed={active}
            className={styles.option}
            disabled={disabled}
            title={ariaLabel}
            type="button"
            onClick={onClick}
        >
            <RoadIcon kind={icon} />
        </button>
    );
}

type RoadIconKind = 'straight' | 'curved' | 'one-way' | 'two-way';

function RoadIcon({ kind }: { readonly kind: RoadIconKind }): ReactElement {
    if (kind === 'curved') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M8 39C8 20 17 9 39 9" />
                <path d="M8 29C8 16 15 9 29 9" />
                <path d="m35 5 5 4-5 5" />
            </svg>
        );
    }

    if (kind === 'one-way') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M8 17h32" />
                <path d="M8 31h32" />
                <path d="m32 12 6 5-6 5" />
            </svg>
        );
    }

    if (kind === 'two-way') {
        return (
            <svg aria-hidden="true" className={styles.icon} viewBox="0 0 48 48">
                <path d="M8 17h32" />
                <path d="M8 31h32" />
                <path d="m16 12-6 5 6 5" />
                <path d="m32 26 6 5-6 5" />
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

function useRoadKeyboardControls(
    isRoadToolActive: boolean,
    hasDraft: boolean,
    selectedRoadShape: RoadShape,
    activateRoadTool: () => void,
    deactivateRoadTool: () => void,
    finishRoad: () => void,
    cancelRoad: () => void,
): void {
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.key.toLowerCase() === 'r') {
                activateRoadTool();
                return;
            }

            if (!isRoadToolActive) {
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
        isRoadToolActive,
        selectedRoadShape,
    ]);
}
