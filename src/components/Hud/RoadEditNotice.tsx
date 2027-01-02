import { useEffect, type ReactElement } from 'react';
import {
    describeDepotPlacementError,
    describeWorkZonePlacementError,
    useDepotPlacementPreview,
    useWorkZonePreview,
} from '#/state/depotActions';
import { describeRoadPreviewRejection } from '#/state/roadEditMessages';
import {
    selectRoadEditPreview,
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
 * Explains why a road, road change, road removal, depot, or work zone is
 * rejected or would change nothing.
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
    const hoverMessage: string | null = useRoadEditorStore((state) => {
        const preview = selectRoadEditPreview(state);

        return preview?.rejection ?? preview?.hint ?? null;
    });
    const depotError = useDepotPlacementPreview()?.error ?? null;
    const workZoneError = useWorkZonePreview()?.error ?? null;
    const objectRejection: string | null =
        depotError !== null
            ? describeDepotPlacementError(depotError)
            : workZoneError !== null
              ? describeWorkZonePlacementError(workZoneError)
              : null;
    const message: string | null =
        objectRejection ?? previewRejection ?? hoverMessage ?? editNotice;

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
