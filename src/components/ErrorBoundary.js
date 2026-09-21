import { Component } from 'react';
import { brand } from '../lib/brand';

/**
 * A JavaScript error anywhere in the tree unmounts React and leaves a white
 * page, which tells nobody anything — least of all on someone else's phone.
 * This catches it, says what broke, and offers the two things that actually
 * help: reload, or go back to somewhere that works.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Whatever is collecting console output in production gets the real trace.
    console.error(`${brand()} crashed:`, error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="auth-page">
        <div className="auth-card" style={{ textAlign: 'center' }}>
          <div className="auth-tick bad" aria-hidden="true">!</div>
          <h1 className="auth-h">Something broke on this page</h1>
          <p className="auth-p">
            Not your fault. Reloading usually clears it — if it does not, the message
            below is the useful part.
          </p>
          <pre className="crash-detail">{String(error.message || error)}</pre>
          <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            <button className="btn btn-primary grow" onClick={() => window.location.reload()}>
              Reload
            </button>
            <button className="btn btn-ghost" onClick={() => { window.location.href = '/'; }}>
              Home
            </button>
          </div>
        </div>
      </div>
    );
  }
}
