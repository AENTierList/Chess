import { Component, type ReactNode } from 'react';
import { AnalysisPage } from './pages/AnalysisPage';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error)
      return (
        <div className="fatal">
          <h1>Schach Analyse</h1>
          <p>Ein unerwarteter Fehler ist aufgetreten:</p>
          <pre>{this.state.error.message}</pre>
          <button className="btn primary" onClick={() => location.reload()}>Neu laden</button>
        </div>
      );
    return this.props.children;
  }
}

export function App() {
  return (
    <ErrorBoundary>
      <AnalysisPage />
    </ErrorBoundary>
  );
}
