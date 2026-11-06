import { useMemo, type ReactElement } from 'react';
import {
    resolveVariableRoadPreview,
    type VariableRoadRejectionReason,
} from '#/experiments/road-geometry/networkGeometry';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './VariableCornerPreviewStatus.module.css';

const REJECTION_MESSAGES: Readonly<
    Record<VariableRoadRejectionReason, string>
> = {
    'boundary-intersection':
        'Границы дороги пересекаются при таком соединении.',
    'degenerate-centerline':
        'Невозможно построить соединение из совпадающих точек.',
    'insufficient-points': 'Недостаточно точек для построения соединения.',
    'insufficient-segment-length':
        'Недостаточная длина сегмента для плавного соединения.',
    'invalid-topology': 'Выбранные точки нельзя соединить в этой сети.',
    'non-finite-point':
        'Невозможно построить соединение из некорректной точки.',
    'unsupported-turn':
        'Слишком резкий поворот: кривизна превышает допустимую.',
};

/**
 * Shows the current rejection reason for an invalid experimental preview.
 */
export function VariableCornerPreviewStatus(): ReactElement | null {
    const network = useRoadEditorStore((state) => state.network);
    const draft = useRoadEditorStore((state) => state.draft);
    const preview = useMemo(
        () => resolveVariableRoadPreview(network, draft),
        [draft, network],
    );

    if (preview.rejection === null) {
        return null;
    }

    return (
        <div
            aria-live="polite"
            className={`${styles.root} variable-corner-preview-status`}
            role="status"
        >
            <strong>Поворот недоступен</strong>
            <span>{REJECTION_MESSAGES[preview.rejection.reason]}</span>
        </div>
    );
}
