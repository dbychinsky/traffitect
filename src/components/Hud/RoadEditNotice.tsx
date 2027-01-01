import { useEffect, type ReactElement } from 'react';
import {
    describeDepotPlacementError,
    describeWorkZonePlacementError,
    useDepotPlacementPreview,
    useWorkZonePreview,
} from '#/state/depotActions';
import { describeRoadPreviewRejection } from '#/state/roadEditMessages';
import {
    selectTurnLanePreview,
    useRoadEditorStore,
} from '#/state/roadEditorStore';
import styles from './RoadEditNotice.module.css';

/**
 * How long a notice about a rejected road edit stays visible, in
 * milliseconds.
 */
export const ROAD_EDIT_NOTICE_DURATION_MILLISECONDS: number = 6000;

interface RoadEditNoticeProps {
    readonly layout: 'desktop' | 'mobile';
}

/**
 * Explains why a road, turn lane, depot, or work zone preview or a road
 * removal is rejected.
 *
 * The same component serves the desktop and mobile HUDs, so both layouts show
 * the same wording.
 */
export function RoadEditNotice({
    layout,
}: RoadEditNoticeProps): ReactElement | null {
    const editNotice: string | null = useRoadEditorStore(
        (state) => state.roadEditNotice,
    );
    const clearRoadEditNotice: () => void = useRoadEditorStore(
        (state) => state.clearRoadEditNotice,
    );
    const previewRejection: string | null = useRoadEditorStore((state) =>
        state.draft?.previewValidation?.isValid === false
            ? describeRoadPreviewRejection(state.draft.previewValidation.reason)
            : null,
    );
    const turnLaneRejection: string | null = useRoadEditorStore(
        (state) => selectTurnLanePreview(state)?.result.rejection ?? null,
    );
    const depotError = useDepotPlacementPreview()?.error ?? null;
    const workZoneError = useWorkZonePreview()?.error ?? null;
    const objectRejection: string | null =
        depotError !== null
            ? describeDepotPlacementError(depotError)
            : workZoneError !== null
              ? describeWorkZonePlacementError(workZoneError)
              : null;
    const message: string | null =
        objectRejection ?? previewRejection ?? turnLaneRejection ?? editNotice;

    useEffect(() => {
        if (editNotice === null) {
            return undefined;
        }

        const timer: ReturnType<typeof setTimeout> = setTimeout(
            clearRoadEditNotice,
            ROAD_EDIT_NOTICE_DURATION_MILLISECONDS,
        );

        return () => clearTimeout(timer);
    }, [clearRoadEditNotice, editNotice]);

    if (message === null) {
        return null;
    }

    return (
        <p
            className={styles.notice}
            data-layout={layout}
            data-testid="road-edit-notice"
            role="status"
        >
            {message}
        </p>
    );
}
