import { supportsSidewalk, type SidewalkType } from '#/roads/sidewalkTypes';
import {
    findNearestRoadConnection,
    findRoadDirectionAtHit,
    findNearestRoadSegment,
    ROAD_DIRECTION_SNAP_DISTANCE,
    type RoadConnection,
    type RoadNetwork,
    type RoadSegmentHit,
} from '#/roads/network';
import {
    ROAD_MAGNET_RELEASE_DISTANCE,
    ROAD_MAGNET_RELEASE_THRESHOLD_RADIANS,
    ROAD_SNAP_THRESHOLD_RADIANS,
    resolveRoadPreview,
    type RoadDraft,
    type RoadMagnetSide,
    type RoadNodeId,
    type RoadPoint,
    type RoadPreview,
    type RoadProfile,
} from '#/roads/model';
import {
    createMemoizedRoadConstructionValidator,
    validateRoadConstruction,
    type RoadConstructionCandidate,
} from '#/state/roadConstructionValidation';
import type { RoadEditorState } from '#/state/roadEditorStore';

const validatePreviewConstruction: typeof validateRoadConstruction =
    createMemoizedRoadConstructionValidator();

/**
 * Resolves connection snapping before angle snapping for preview and commit.
 */
/**
 * Describes a resolved construction point and the magnet state behind it.
 */
export interface ConstructionPoint {
    readonly point: RoadPoint;
    readonly nodeId: RoadNodeId | null;
    readonly magnetAngle: number | null;
    readonly magnetPoint: RoadPoint | null;
    readonly magnetProfile: RoadProfile | null;
    readonly magnetReferenceAngle: number | null;
    readonly magnetSide: RoadMagnetSide | null;
}

export function resolveConstructionPoint(
    state: RoadEditorState,
    pointerPoint: RoadPoint,
): ConstructionPoint {
    const isControlPoint: boolean =
        state.selectedRoadShape === 'curved' &&
        state.draft?.points.length === 1;
    const isCurvedFinalPoint: boolean =
        state.selectedRoadShape === 'curved' &&
        (state.draft?.points.length ?? 0) >= 2;
    const isMagnetControlPhase: boolean =
        state.selectedRoadShape === 'straight' || isControlPoint;
    const storedMagnetAngle: number | undefined = state.isRoadMagnetEnabled
        ? state.draft?.magnetAngle
        : undefined;
    const lockedMagnetAngle: number | undefined = isMagnetControlPhase
        ? storedMagnetAngle
        : undefined;
    const magnetReferenceAngle: number | undefined = state.isRoadMagnetEnabled
        ? (state.draft?.magnetReferenceAngle ?? storedMagnetAngle)
        : undefined;
    const isMagnetReleased: boolean =
        isMagnetControlPhase &&
        lockedMagnetAngle !== undefined &&
        isPointerOutsideMagnetReleaseAngle(state, pointerPoint);
    const activeLockedMagnetAngle: number | undefined = isMagnetReleased
        ? undefined
        : lockedMagnetAngle;
    const curvedRoadReference: RoadReference | null = findCurvedRoadReference(
        state,
        pointerPoint,
    );
    const activeMagnetReferenceAngle: number | undefined =
        magnetReferenceAngle ?? curvedRoadReference?.angle;
    const controlPointMagnetAngle: number | undefined = activeLockedMagnetAngle;
    const connection: RoadConnection | null = isControlPoint
        ? null
        : findNearestRoadConnection(state.network, pointerPoint);

    if (isControlPoint) {
        const preview: RoadPreview = resolveRoadPreview(
            state.draft?.points ?? [],
            pointerPoint,
            state.isAngleSnapEnabled,
            activeMagnetReferenceAngle === undefined
                ? []
                : [activeMagnetReferenceAngle],
            controlPointMagnetAngle,
        );
        const isMagnetSnapped: boolean =
            activeMagnetReferenceAngle !== undefined &&
            preview.snappedAngle !== undefined &&
            isParallelAngle(preview.snappedAngle, activeMagnetReferenceAngle);

        return {
            ...preview,
            nodeId: null,
            magnetAngle:
                controlPointMagnetAngle ??
                (isMagnetSnapped ? (preview.snappedAngle ?? null) : null),
            magnetPoint:
                state.draft?.magnetPoint ?? curvedRoadReference?.point ?? null,
            magnetProfile:
                state.draft?.magnetProfile ??
                curvedRoadReference?.profile ??
                null,
            magnetReferenceAngle:
                activeMagnetReferenceAngle ??
                (isMagnetSnapped ? (preview.snappedAngle ?? null) : null),
            magnetSide:
                curvedRoadReference?.side ?? state.draft?.magnetSide ?? null,
        };
    }

    if (connection !== null) {
        return {
            ...connection,
            magnetAngle: isCurvedFinalPoint
                ? null
                : (activeLockedMagnetAngle ?? null),
            magnetPoint: isCurvedFinalPoint
                ? null
                : (state.draft?.magnetPoint ?? null),
            magnetProfile: isCurvedFinalPoint
                ? null
                : (state.draft?.magnetProfile ?? null),
            magnetReferenceAngle: activeMagnetReferenceAngle ?? null,
            magnetSide: isCurvedFinalPoint
                ? null
                : (state.draft?.magnetSide ?? null),
        };
    }

    const nearestMagnetSegment: RoadSegmentHit | null =
        isRoadMagnetEligible(state) &&
        state.isRoadMagnetEnabled &&
        activeLockedMagnetAngle === undefined
            ? findNearestRoadSegment(
                  state.network,
                  pointerPoint,
                  ROAD_DIRECTION_SNAP_DISTANCE,
              )
            : null;
    const endpointReferenceAngle: number | undefined =
        state.selectedRoadShape === 'straight'
            ? activeMagnetReferenceAngle
            : undefined;
    const nearestMagnetAngle: number | null =
        activeLockedMagnetAngle ??
        endpointReferenceAngle ??
        (nearestMagnetSegment === null
            ? null
            : findRoadDirectionAtHit(state.network, nearestMagnetSegment));
    const nearestMagnetProfile: RoadProfile | null =
        nearestMagnetSegment === null
            ? null
            : findRoadProfileAtHit(state.network, nearestMagnetSegment);
    const preview: RoadPreview = resolveRoadPreview(
        state.draft?.points ?? [],
        pointerPoint,
        state.isAngleSnapEnabled,
        // The magnet aligns with the nearby road and with its perpendicular.
        nearestMagnetAngle === null
            ? []
            : [nearestMagnetAngle, nearestMagnetAngle + Math.PI / 2],
        activeLockedMagnetAngle,
    );

    const isMagnetSnapped: boolean =
        nearestMagnetAngle !== null &&
        preview.snappedAngle !== undefined &&
        (isParallelAngle(preview.snappedAngle, nearestMagnetAngle) ||
            isParallelAngle(
                preview.snappedAngle,
                nearestMagnetAngle + Math.PI / 2,
            ));

    return {
        ...preview,
        nodeId: null,
        magnetAngle: isCurvedFinalPoint
            ? null
            : (activeLockedMagnetAngle ??
              (isMagnetSnapped ? (preview.snappedAngle ?? null) : null)),
        magnetPoint: isCurvedFinalPoint
            ? null
            : (state.draft?.magnetPoint ??
              (isMagnetSnapped ? nearestMagnetSegment?.point : null) ??
              null),
        magnetProfile: isCurvedFinalPoint
            ? null
            : (state.draft?.magnetProfile ??
              (isMagnetSnapped ? nearestMagnetProfile : null) ??
              null),
        magnetReferenceAngle:
            activeMagnetReferenceAngle ??
            (isMagnetSnapped ? nearestMagnetAngle : null),
        magnetSide: isCurvedFinalPoint
            ? null
            : activeLockedMagnetAngle !== undefined
              ? (state.draft?.magnetSide ?? null)
              : isMagnetSnapped && nearestMagnetSegment !== null
                ? findRoadMagnetSide(
                      pointerPoint,
                      nearestMagnetSegment.point,
                      nearestMagnetAngle ?? 0,
                  )
                : (state.draft?.magnetSide ?? null),
    };
}

/** Returns the sidewalk of the road that the player draws. */
export function getConstructionSidewalkType(
    { selectedSidewalkType }: Pick<RoadEditorState, 'selectedSidewalkType'>,
    profile: RoadProfile,
): SidewalkType | undefined {
    return supportsSidewalk(profile) ? selectedSidewalkType : undefined;
}

export function getPreviewValidation(
    state: RoadEditorState,
    preview: ReturnType<typeof resolveConstructionPoint>,
    endNodeId: RoadNodeId | null = preview.nodeId,
): ReturnType<typeof validateRoadConstruction> | null {
    if (state.draft === null) {
        return null;
    }

    const isCurvedFinalPoint: boolean =
        state.selectedRoadShape === 'curved' && state.draft.points.length >= 2;

    if (state.selectedRoadShape === 'curved' && !isCurvedFinalPoint) {
        return null;
    }

    const candidate: RoadConstructionCandidate = {
        endNodeId,
        endPoint: preview.point,
        profile: state.draft.profile,
        sidewalkType: getConstructionSidewalkType(state, state.draft.profile),
        startNodeId: state.draft.startNodeId,
        startPoint: isCurvedFinalPoint
            ? state.draft.points[0]
            : state.draft.points.at(-1)!,
        ...(isCurvedFinalPoint ? { controlPoint: state.draft.points[1] } : {}),
    };

    return validatePreviewConstruction(
        state.network,
        candidate,
        state.scenery,
        state.depots,
    );
}

export function createPreviewDraft(
    draft: RoadDraft,
    preview: ReturnType<typeof resolveConstructionPoint>,
    validation: ReturnType<typeof getPreviewValidation>,
): RoadDraft {
    return {
        ...draft,
        previewPoint: preview.point,
        previewValidation: validation ?? undefined,
        ...getMagnetDraftFields(preview),
    };
}

interface RoadReference {
    readonly angle: number;
    readonly point: RoadPoint;
    readonly profile: RoadProfile;
    readonly side: RoadMagnetSide;
}

function findCurvedRoadReference(
    state: RoadEditorState,
    pointerPoint: RoadPoint,
): RoadReference | null {
    if (
        !state.isRoadMagnetEnabled ||
        state.selectedRoadShape !== 'curved' ||
        state.draft?.points.length !== 1
    ) {
        return null;
    }

    const startPoint: RoadPoint = state.draft.points[0];
    const controlPointHit: RoadSegmentHit | null = findNearestRoadSegment(
        state.network,
        pointerPoint,
        ROAD_DIRECTION_SNAP_DISTANCE,
    );
    const startPointHit: RoadSegmentHit | null = findNearestRoadSegment(
        state.network,
        startPoint,
        ROAD_DIRECTION_SNAP_DISTANCE,
    );
    const hit: RoadSegmentHit | null = controlPointHit ?? startPointHit;
    const angle: number | null =
        hit === null ? null : findRoadDirectionAtHit(state.network, hit);

    const profile: RoadProfile | null =
        hit === null ? null : findRoadProfileAtHit(state.network, hit);

    return hit === null || angle === null || profile === null
        ? null
        : {
              angle,
              point: hit.point,
              profile,
              side: findRoadMagnetSide(pointerPoint, hit.point, angle),
          };
}

function findRoadMagnetSide(
    pointerPoint: RoadPoint,
    referencePoint: RoadPoint,
    referenceAngle: number,
): RoadMagnetSide {
    const lateralOffset: number =
        (pointerPoint.x - referencePoint.x) * -Math.sin(referenceAngle) +
        (pointerPoint.z - referencePoint.z) * Math.cos(referenceAngle);

    return lateralOffset >= 0 ? 'left' : 'right';
}

function findRoadProfileAtHit(
    network: RoadNetwork,
    hit: RoadSegmentHit,
): RoadProfile | null {
    return (
        network.segments.find((segment) => segment.id === hit.segmentId)
            ?.profile ?? null
    );
}

function isRoadMagnetEligible(state: RoadEditorState): boolean {
    return (
        state.selectedRoadShape === 'straight' ||
        (state.selectedRoadShape === 'curved' &&
            (state.draft?.points.length ?? 0) >= 2)
    );
}

function isPointerOutsideMagnetReleaseAngle(
    state: RoadEditorState,
    pointerPoint: RoadPoint,
): boolean {
    const startPoint: RoadPoint | undefined = state.draft?.points.at(-1);
    const lockedMagnetAngle: number | undefined = state.draft?.magnetAngle;

    if (startPoint === undefined || lockedMagnetAngle === undefined) {
        return false;
    }

    const pointerAngle: number = Math.atan2(
        pointerPoint.z - startPoint.z,
        pointerPoint.x - startPoint.x,
    );

    const sidewaysDistance: number = Math.abs(
        (pointerPoint.x - startPoint.x) * -Math.sin(lockedMagnetAngle) +
            (pointerPoint.z - startPoint.z) * Math.cos(lockedMagnetAngle),
    );

    return (
        sidewaysDistance > ROAD_MAGNET_RELEASE_DISTANCE ||
        !isParallelAngle(
            pointerAngle,
            lockedMagnetAngle,
            ROAD_MAGNET_RELEASE_THRESHOLD_RADIANS,
        )
    );
}

export function getMagnetDraftFields(
    preview: ReturnType<typeof resolveConstructionPoint>,
): {
    readonly magnetAngle?: number;
    readonly magnetPoint?: RoadPoint;
    readonly magnetProfile?: RoadProfile;
    readonly magnetReferenceAngle?: number;
    readonly magnetSide?: RoadMagnetSide;
} {
    return {
        magnetAngle: preview.magnetAngle ?? undefined,
        magnetPoint: preview.magnetPoint ?? undefined,
        magnetProfile: preview.magnetProfile ?? undefined,
        magnetReferenceAngle: preview.magnetReferenceAngle ?? undefined,
        magnetSide: preview.magnetSide ?? undefined,
    };
}

function isParallelAngle(
    firstAngle: number,
    secondAngle: number,
    threshold: number = ROAD_SNAP_THRESHOLD_RADIANS,
): boolean {
    const difference: number = Math.abs(
        Math.atan2(
            Math.sin(firstAngle - secondAngle),
            Math.cos(firstAngle - secondAngle),
        ),
    );
    const parallelDifference: number = Math.min(
        difference,
        Math.abs(Math.PI - difference),
    );

    return parallelDifference <= threshold;
}

export function isSameRoadConnection(
    firstConnection: RoadConnection | null,
    secondConnection: RoadConnection | null,
): boolean {
    if (firstConnection === null || secondConnection === null) {
        return firstConnection === secondConnection;
    }

    return (
        firstConnection.nodeId === secondConnection.nodeId &&
        firstConnection.point.x === secondConnection.point.x &&
        firstConnection.point.z === secondConnection.point.z
    );
}

export function isSameRoadSegmentHit(
    firstHit: RoadSegmentHit | null,
    secondHit: RoadSegmentHit | null,
): boolean {
    if (firstHit === null || secondHit === null) {
        return firstHit === secondHit;
    }

    return (
        firstHit.segmentId === secondHit.segmentId &&
        firstHit.point.x === secondHit.point.x &&
        firstHit.point.z === secondHit.point.z
    );
}
