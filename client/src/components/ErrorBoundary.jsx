import { Component } from 'react';

/**
 * Catches a crash while a screen is drawing, so one bad lesson can no longer turn the whole app black.
 * The Android Back button (BackButtonHandler) lives OUTSIDE this boundary, so it keeps working.
 * `resetKey` (the current URL) clears the error automatically when the student navigates away.
 * The details (stack + component stack) are shown in small text so a screenshot is enough to find the bug.
 */
export default class ErrorBoundary extends Component {
  state = { error: null, info: '' };

  static getDerivedStateFromError(error) { return { error }; }

  componentDidCatch(error, info) {
    console.error('Screen crashed:', error, info?.componentStack);
    this.setState({ info: String(info?.componentStack || '').trim().split('\n').slice(0, 8).join('\n') });
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null, info: '' });
  }

  render() {
    if (!this.state.error) return this.props.children;
    const msg = String(this.state.error?.message || this.state.error);
    const stack = String(this.state.error?.stack || '').split('\n').slice(0, 6).join('\n');
    const small = { fontSize: 10, opacity: 0.6, wordBreak: 'break-all', whiteSpace: 'pre-wrap' };
    return (
      <div style={{ padding: 24, color: 'rgb(var(--c-fg))', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <p style={{ fontSize: 16, fontWeight: 600 }}>Something went wrong loading this page.</p>
        <p style={{ fontSize: 12, opacity: 0.7, wordBreak: 'break-word' }}>{msg}</p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => window.history.back()}
            style={{ padding: '10px 16px', borderRadius: 10, border: '1px solid rgb(var(--c-line-strong))', color: 'rgb(var(--c-fg))' }}>Go back</button>
          <button type="button" onClick={() => this.setState({ error: null, info: '' })}
            style={{ padding: '10px 16px', borderRadius: 10, border: '1px solid rgb(var(--c-line-strong))', color: 'rgb(var(--c-fg))' }}>Try again</button>
        </div>
        <pre style={small}>{stack}</pre>
        <pre style={small}>{this.state.info}</pre>
      </div>
    );
  }
}
