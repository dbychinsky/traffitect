import {
    useEffect,
    useRef,
    useState,
    type PointerEvent as ReactPointerEvent,
    type ReactElement,
    type ReactNode,
    type RefObject,
} from 'react';
import { HudPanel } from '#/components/Hud/HudPanel';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import {
    clampHudWindowPosition,
    getNonOverlappingHudWindowPosition,
    type HudWindowObstacle,
    type HudWindowId,
    type HudWindowPosition,
} from '#/components/Hud/hudWindowLayout';
import { useHudWindowCollapse } from '#/components/Hud/useHudWindowCollapse';
import { useHudWindowStore } from '#/state/hudWindowStore';
import styles from './ManagedHudPanel.module.css';

interface ManagedHudPanelProps {
    readonly children: ReactNode;
    readonly className?: string;
    readonly defaultCollapsed?: boolean;
    /** Without a default position the window is docked in its container. */
    readonly defaultPosition?: HudWindowPosition;
    readonly title: string;
    readonly windowId: HudWindowId;
    /** Adds a close button for a window that depends on a selection. */
    readonly onClose?: () => void;
}

interface DragState {
    readonly offsetX: number;
    readonly offsetY: number;
    readonly pointerId: number;
    readonly startX: number;
    readonly startY: number;
}

/** Pointer travel that separates a drag from a click on the header. */
const DRAG_THRESHOLD_PIXELS: number = 4;

/**
 * Applies shared movable and collapsible behavior to an independent HUD window.
 *
 * A docked window takes part in the layout of its container until the player
 * drags it. The whole header is a drag surface.
 */
export function ManagedHudPanel({
    children,
    className,
    defaultCollapsed = false,
    defaultPosition,
    title,
    windowId,
    onClose,
}: ManagedHudPanelProps): ReactElement {
    const panelRef: RefObject<HTMLElement | null> = useRef<HTMLElement>(null);
    const dragStateRef = useRef<DragState | null>(null);
    const { bucket, isCollapsed, setCollapsed } = useHudWindowCollapse(
        windowId,
        defaultCollapsed,
    );
    const restingPosition: HudWindowPosition | undefined =
        useHudWindowStore(
            (state) => state.layouts[bucket]?.positions[windowId],
        ) ?? defaultPosition;
    const setStoredPosition = useHudWindowStore((state) => state.setPosition);
    const [position, setPosition] = useState<HudWindowPosition | null>(
        restingPosition ?? null,
    );
    const isDocked: boolean = position === null;

    useEffect(() => {
        setPosition(clampPosition(restingPosition, panelRef.current));
    }, [restingPosition]);

    useEffect(() => {
        const panel: HTMLElement | null = panelRef.current;

        if (panel !== null && position !== null) {
            panel.style.setProperty('--managed-window-x', `${position.x}px`);
            panel.style.setProperty('--managed-window-y', `${position.y}px`);
        }
    }, [position]);

    useEffect(() => {
        const panel: HTMLElement | null = panelRef.current;
        if (
            isDocked ||
            panel === null ||
            typeof ResizeObserver === 'undefined'
        ) {
            return;
        }

        function avoidOverlaps(): void {
            if (panel === null || dragStateRef.current !== null) return;
            const bounds: DOMRect = panel.getBoundingClientRect();
            const nextPosition: HudWindowPosition = getClearPanelPosition(
                { x: bounds.left, y: bounds.top },
                panel,
            );
            if (
                nextPosition.x === bounds.left &&
                nextPosition.y === bounds.top
            ) {
                return;
            }
            setPosition(nextPosition);
            setStoredPosition(bucket, windowId, nextPosition);
        }

        const observer: ResizeObserver = new ResizeObserver(avoidOverlaps);
        document
            .querySelectorAll<HTMLElement>(
                '.managed-hud-window, [data-hud-window-obstacle]',
            )
            .forEach((element) => observer.observe(element));
        window.addEventListener('resize', avoidOverlaps);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', avoidOverlaps);
        };
    }, [bucket, isDocked, setStoredPosition, windowId]);

    function startDrag(event: ReactPointerEvent<HTMLElement>): void {
        if (event.button !== 0 || !isDragPointerTarget(event.target)) {
            return;
        }
        const panel: HTMLElement | null = panelRef.current;

        if (panel === null) {
            return;
        }
        const bounds: DOMRect = panel.getBoundingClientRect();
        dragStateRef.current = {
            offsetX: event.clientX - bounds.left,
            offsetY: event.clientY - bounds.top,
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
        event.preventDefault();
        event.stopPropagation();
    }

    function dragWindow(event: ReactPointerEvent<HTMLElement>): void {
        const dragState: DragState | null = dragStateRef.current;

        if (dragState === null || dragState.pointerId !== event.pointerId) {
            return;
        }
        if (isDocked && !hasDragStarted(event, dragState)) {
            return;
        }
        const nextPosition: HudWindowPosition = getDraggedPosition(
            event,
            dragState,
            panelRef.current,
        );
        setPosition(nextPosition);
        event.preventDefault();
        event.stopPropagation();
    }

    function finishDrag(event: ReactPointerEvent<HTMLElement>): void {
        const dragState: DragState | null = dragStateRef.current;

        if (dragState === null || dragState.pointerId !== event.pointerId) {
            return;
        }
        if (isDocked && !hasDragStarted(event, dragState)) {
            dragStateRef.current = null;
            return;
        }
        const position: HudWindowPosition = getDraggedPosition(
            event,
            dragState,
            panelRef.current,
        );

        dragStateRef.current = null;
        setPosition(position);
        setStoredPosition(bucket, windowId, position);
        event.preventDefault();
        event.stopPropagation();
    }

    function cancelDrag(event: ReactPointerEvent<HTMLElement>): void {
        const dragState: DragState | null = dragStateRef.current;

        if (dragState === null || dragState.pointerId !== event.pointerId) {
            return;
        }
        dragStateRef.current = null;
        setPosition(clampPosition(restingPosition, panelRef.current));
        event.preventDefault();
        event.stopPropagation();
    }

    return (
        <HudPanel
            className={[
                isDocked ? styles.docked : styles.floating,
                styles.root,
                'managed-hud-window',
                className ?? '',
            ]
                .join(' ')
                .trim()}
            headerPointerDown={startDrag}
            panelRef={panelRef}
            pointerCancel={cancelDrag}
            pointerLostCapture={cancelDrag}
            pointerMove={dragWindow}
            pointerUp={finishDrag}
            title={title}
            trailingAction={
                <div className={styles.headerActions}>
                    <HudIconButton
                        ariaLabel={`Drag ${title} window`}
                        icon="drag"
                        isDragHandle
                        isSmall
                        onClick={() => undefined}
                    />
                    <HudIconButton
                        ariaLabel={
                            isCollapsed
                                ? `Restore ${title}`
                                : `Collapse ${title}`
                        }
                        icon={isCollapsed ? 'chevron-down' : 'chevron-up'}
                        isExpanded={!isCollapsed}
                        isSmall
                        onClick={() => setCollapsed(!isCollapsed)}
                    />
                    {onClose === undefined ? null : (
                        <HudIconButton
                            ariaLabel={`Close ${title}`}
                            icon="close"
                            isSmall
                            onClick={onClose}
                        />
                    )}
                </div>
            }
        >
            {isCollapsed ? null : (
                <div className={`${styles.content} managed-hud-content`}>
                    {children}
                </div>
            )}
        </HudPanel>
    );
}

function clampPosition(
    position: HudWindowPosition | undefined,
    panel: HTMLElement | null,
): HudWindowPosition | null {
    if (position === undefined) {
        return null;
    }

    return clampHudWindowPosition(
        position,
        panel?.offsetWidth ?? 44,
        panel?.offsetHeight ?? 44,
        window.innerWidth,
        window.innerHeight,
    );
}

function hasDragStarted(
    event: ReactPointerEvent<HTMLElement>,
    dragState: DragState,
): boolean {
    return (
        Math.hypot(
            event.clientX - dragState.startX,
            event.clientY - dragState.startY,
        ) >= DRAG_THRESHOLD_PIXELS
    );
}

function getDraggedPosition(
    event: ReactPointerEvent<HTMLElement>,
    dragState: DragState,
    panel: HTMLElement | null,
): HudWindowPosition {
    const targetPosition: HudWindowPosition = {
        x: event.clientX - dragState.offsetX,
        y: event.clientY - dragState.offsetY,
    };

    if (panel === null) {
        return targetPosition;
    }

    return getClearPanelPosition(targetPosition, panel);
}

function getClearPanelPosition(
    position: HudWindowPosition,
    panel: HTMLElement,
): HudWindowPosition {
    const obstacles: HudWindowObstacle[] = Array.from(
        document.querySelectorAll<HTMLElement>(
            '.managed-hud-window, [data-hud-window-obstacle]',
        ),
    )
        .filter((candidate) => candidate !== panel)
        .map((candidate) => {
            const bounds: DOMRect = candidate.getBoundingClientRect();
            return {
                height: bounds.height,
                left: bounds.left,
                top: bounds.top,
                width: bounds.width,
            };
        });

    return getNonOverlappingHudWindowPosition(
        position,
        panel.offsetWidth,
        panel.offsetHeight,
        window.innerWidth,
        window.innerHeight,
        obstacles,
    );
}

/**
 * Accepts the drag handle and the header itself, but no other header button.
 */
function isDragPointerTarget(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) {
        return false;
    }
    const button: Element | null = target.closest('button');

    return button === null || button.hasAttribute('data-hud-drag-handle');
}
