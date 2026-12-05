import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

export interface ErrorBoundaryProps {
  children: ReactNode;
  /**
   * Names the thing that broke, e.g. "the results screen". Purely for the
   * fallback message — the boundary has no knowledge of the feature itself.
   */
  label?: string;
  /**
   * Recovery action. A boundary cannot restart a test on its own, so the owner
   * supplies it; without it the fallback still renders, just without a button.
   */
  onReset?: () => void;
  /** Label for the recovery button. */
  resetLabel?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Catches render-time crashes in a subtree and shows a readable message instead
 * of React's blank white screen.
 *
 * A results screen that throws used to leave the user staring at a frozen page
 * with nothing to click. The boundary keeps the failure visible and always
 * offers a way out, so a bad payload can never trap someone in a dead screen.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep the real stack in the console for debugging; the UI stays readable.
    console.error(
      `[ErrorBoundary] ${this.props.label ?? "component"} failed to render:`,
      error,
      info.componentStack,
    );
  }

  private handleReset = (): void => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    const label = this.props.label ?? "This section";

    return (
      <div className="notice notice-danger" role="alert">
        <AlertTriangle size={16} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <strong>{label} could not be displayed.</strong>{" "}
          {error.message || "An unexpected error occurred."} Your test data was
          not lost — restart to try again.
        </div>
        {this.props.onReset && (
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={this.handleReset}
          >
            {this.props.resetLabel ?? "Restart"}
          </button>
        )}
      </div>
    );
  }
}

export default ErrorBoundary;
