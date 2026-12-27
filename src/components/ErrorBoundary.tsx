import { Component, type ErrorInfo, type ReactNode } from "react";
import { reportCrash } from "../dev/selftest";

interface State {
  error: Error | null;
}

/** Shows a recoverable error screen instead of a blank window when rendering fails. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
    void reportCrash(`${error.message}\n${error.stack}\n${info.componentStack}`);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="crash">
        <h2>Something went wrong</h2>
        <p>Your project is kept in the autosave. Try again, or restart VideoEdit to recover it.</p>
        <pre>{error.message}</pre>
        <button className="btn primary" onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    );
  }
}
