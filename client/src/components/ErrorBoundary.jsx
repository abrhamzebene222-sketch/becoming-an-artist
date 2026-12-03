import { Component } from 'react';

/**
 * Catches a crash while a screen is drawing, so one bad lesson can no longer turn the whole app black.
 * The Android Back button (BackButtonHandler) lives OUTSIDE this boundary, so it keeps working.
 * `resetKey` (the current URL) clears the error automatically when the student navigates away.
 */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) { return { error }; }

  componentDidCatch(error, info) { console.error('Screen crashed:', error, info?.componentStack); }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    const msg = String(this.state.error?.message || this.state.error);
    return (
      <div style={{ padding: 24, color: '#fff', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <p style={{ fontSize: 16, fontWeight: 600 }}>Something went wrong loading this page.</p>
        <p style={{ fontSize: 12, opacity: 0.7, wordBreak: 'break-word' }}>{msg}</p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => window.history.back()}
            style={{ padding: '10px 16px', borderRadius: 10, border: '1px solid #4a6a66', color: '#fff' }}>Go back</button>
          <button type="button" onClick={() => this.setState({ error: null })}
            style={{ padding: '10px 16px', borderRadius: 10, border: '1px solid #4a6a66', color: '#fff' }}>Try again</button>
        </div>
      </div>
    );
  }
}
