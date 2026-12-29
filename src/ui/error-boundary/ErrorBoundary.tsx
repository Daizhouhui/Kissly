import { Component, Fragment, type ErrorInfo, type ReactNode } from 'react';

export type ErrorBoundaryProps = {
  children: ReactNode;
  fallback: (error: Error, reset: () => void) => ReactNode;
  onError?: (error: Error, info: ErrorInfo) => void;
  resetKey?: unknown;
};

type ErrorBoundaryState = { error: Error | null; generation: number };

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, generation: 0 };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.props.onError?.(error, info);
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) {
      this.reset();
    }
  }

  reset = () => {
    this.setState((state) => ({ error: null, generation: state.generation + 1 }));
  };

  render() {
    if (this.state.error) return this.props.fallback(this.state.error, this.reset);
    return <Fragment key={this.state.generation}>{this.props.children}</Fragment>;
  }
}
