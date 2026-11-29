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
    getHudLayoutBucket,
    type HudWindowObstacle,
    type HudWindowId,
    type HudWindowPosition,
} from '#/components/Hud/hudWindowLayout';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import { useHudWindowStore } from '#/state/hudWindowStore';
import styles from './ManagedHudPanel.module.css';

const EMPTY_WINDOW_LAYOUT = Object.freeze({ collapsed: {}, positions: {} });

interface ManagedHudPanelProps {
    readonly children: ReactNode;
    readonly className?: string;
    readonly defaultCollapsed?: boolean;
    readonly defaultPosition: HudWindowPosition;
    readonly headerAction?: ReactNode;
    readonly title: string;
    readonly windowId: HudWindowId;
}

interface DragState {
    readonly offsetX: number;
    readonly offsetY: number;
    readonly pointerId: number;
}

/**
 * Applies shared movable and collapsible behavior to an independent HUD window.
 */
export function ManagedHudPanel({
    children,
    className,
    defaultCollapsed = false,
    defaultPosition,
    headerAction,
    title,
    windowId,
}: ManagedHudPanelProps): ReactElement {
    const layout = useInterfaceLayout();
    const panelRef: RefObject<HTMLElement | null> = useRef<HTMLElement>(null);
    const dragStateRef = useRef<DragState | null>(null);
    const [position, setPosition] =
        useState<HudWindowPosition>(defaultPosition);
    const bucket: string = getHudLayoutBucket(
        layout,
        window.innerWidth,
        window.innerHeight,
    );
    const layouts = useHudWindowStore((state) => state.layouts);
    const windowLayout = layouts[bucket] ?? EMPTY_WINDOW_LAYOUT;
    const setCollapsed = useHudWindowStore((state) => state.setCollapsed);
    const setStoredPosition = useHudWindowStore((state) => state.setPosition);
    const isCollapsed: boolean =
        windowLayout.collapsed[windowId] ?? defaultCollapsed;

    useEffect(() => {
        const storedPosition: HudWindowPosition =
            windowLayout.positions[windowId] ?? defaultPosition;
        setPosition(clampPosition(storedPosition, panelRef.current));
    }, [defaultPosition, windowId, windowLayout.positions]);

    useEffect(() => {
        const panel: HTMLElement | null = panelRef.current;

        if (panel !== null) {
            panel.style.setProperty('--managed-window-x', `${position.x}px`);
            panel.style.setProperty('--managed-window-y', `${position.y}px`);
        }
    }, [position]);

    useEffect(() => {
        const panel: HTMLElement | null = panelRef.current;
        if (panel === null || typeof ResizeObserver === 'undefined') {
            return;
        }

        function avoidOverlaps(): void {
            if (panel === null) return;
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
    }, [bucket, setStoredPosition, windowId]);

    function startDrag(event: ReactPointerEvent<HTMLElement>): void {
        if (event.button !== 0 || !isDragHandlePointerTarget(event.target)) {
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
        setPosition(
            clampPosition(
                windowLayout.positions[windowId] ?? defaultPosition,
                panelRef.current,
            ),
        );
        event.preventDefault();
        event.stopPropagation();
    }

    return (
        <HudPanel
            className={
                className === undefined
                    ? `${styles.root} managed-hud-window`
                    : `${styles.root} managed-hud-window ${className}`
            }
            headerPointerDown={startDrag}
            panelRef={panelRef}
            pointerCancel={cancelDrag}
            pointerLostCapture={cancelDrag}
            pointerMove={dragWindow}
            pointerUp={finishDrag}
            title={title}
            trailingAction={
                <div className={styles.headerActions}>
                    {headerAction}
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
                        onClick={() =>
                            setCollapsed(bucket, windowId, !isCollapsed)
                        }
                    />
                </div>
            }
        >
            <div className={`${styles.dragSurface} managed-hud-content`}>
                {isCollapsed ? null : children}
            </div>
        </HudPanel>
    );
}

function clampPosition(
    position: HudWindowPosition,
    panel: HTMLElement | null,
): HudWindowPosition {
    return clampHudWindowPosition(
        position,
        panel?.offsetWidth ?? 44,
        panel?.offsetHeight ?? 44,
        window.innerWidth,
        window.innerHeight,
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

function isButtonPointerTarget(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest('button') !== null;
}

function isDragHandlePointerTarget(target: EventTarget | null): boolean {
    return (
        isButtonPointerTarget(target) &&
        target instanceof Element &&
        target.closest('[data-hud-drag-handle]') !== null
    );
}
