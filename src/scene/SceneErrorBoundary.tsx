import { Html } from '@react-three/drei';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface SceneErrorBoundaryProps {
    readonly children: ReactNode;
    /** Names the failed scene part in the message. */
    readonly label: string;
    /** The boundary retries rendering when this value changes. */
    readonly resetKey: unknown;
}

interface SceneErrorBoundaryState {
    readonly error: Error | null;
    readonly failedResetKey: unknown;
}

/**
 * Keeps a failure in one scene part from unmounting the whole canvas.
 *
 * Road geometry code can throw for degenerate input. The boundary shows a
 * short message in place of the failed part and renders it again after the
 * reset key, normally the road network, changes. Undo then recovers the scene.
 */
export class SceneErrorBoundary extends Component<
    SceneErrorBoundaryProps,
    SceneErrorBoundaryState
> {
    public state: SceneErrorBoundaryState = {
        error: null,
        failedResetKey: undefined,
    };

    public static getDerivedStateFromError(
        error: Error,
    ): Partial<SceneErrorBoundaryState> {
        return { error };
    }

    public static getDerivedStateFromProps(
        props: SceneErrorBoundaryProps,
        state: SceneErrorBoundaryState,
    ): Partial<SceneErrorBoundaryState> | null {
        if (state.error !== null && state.failedResetKey === undefined) {
            return { failedResetKey: props.resetKey };
        }

        if (state.error !== null && state.failedResetKey !== props.resetKey) {
            return { error: null, failedResetKey: undefined };
        }

        return null;
    }

    public componentDidCatch(error: Error, info: ErrorInfo): void {
        console.error(`Scene part "${this.props.label}" failed.`, error, info);
    }

    public render(): ReactNode {
        if (this.state.error === null) {
            return this.props.children;
        }

        return (
            <Html center>
                <div role="alert">
                    {this.props.label} failed to render. Undo the last change to
                    recover.
                </div>
            </Html>
        );
    }
}
