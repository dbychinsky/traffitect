import { Component, type ErrorInfo, type ReactNode } from 'react';
import styles from './ErrorBoundary.module.css';

interface ErrorBoundaryProps {
    readonly children: ReactNode;
    /** Saves the work of the player, which a reload would lose. */
    readonly onSave: () => void;
}

interface ErrorBoundaryState {
    readonly hasFailed: boolean;
}

/**
 * Shows a message instead of an empty page after an unexpected failure.
 *
 * Failures of single scene parts are handled closer to them, by
 * `SceneErrorBoundary`.
 */
export class ErrorBoundary extends Component<
    ErrorBoundaryProps,
    ErrorBoundaryState
> {
    public state: ErrorBoundaryState = { hasFailed: false };

    public static getDerivedStateFromError(): ErrorBoundaryState {
        return { hasFailed: true };
    }

    public componentDidCatch(error: Error, info: ErrorInfo): void {
        console.error('The application failed.', error, info);
    }

    public render(): ReactNode {
        if (!this.state.hasFailed) {
            return this.props.children;
        }

        return (
            <main className={styles.root}>
                <div className={styles.panel} role="alert">
                    <h1 className={styles.title}>Something went wrong</h1>
                    <p className={styles.text}>
                        Save the map to a file first, because a reload clears
                        it. You can import the file afterwards.
                    </p>
                    <div className={styles.actions}>
                        <button type="button" onClick={this.props.onSave}>
                            Save map
                        </button>
                        <button
                            type="button"
                            onClick={() => window.location.reload()}
                        >
                            Reload
                        </button>
                    </div>
                </div>
            </main>
        );
    }
}
