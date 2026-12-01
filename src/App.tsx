import { Component, lazy, Suspense, useState, useEffect, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { PlayYard } from './yard/PlayYard';
import './yard/yard.css';

const Simulator = lazy(() => import('./Simulator'));

class CabBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="cab-message">
        <h2>3D cab unavailable on this device</h2>
        <a href="#yard">Back to the play yard</a>
      </div>
    ) : (
      this.props.children
    );
  }
}

export default function App() {
  const [cab, setCab] = useState(() => location.hash === '#cab');
  useEffect(() => {
    const change = () => setCab(location.hash === '#cab');
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  return cab ? (
    <div className="simulator">
      <a className="cab-back" href="#yard">
        <ArrowLeft size={17} /> Play yard
      </a>
      <CabBoundary>
        <Suspense fallback={<div className="cab-message">Opening the 3D cab…</div>}>
          <Simulator />
        </Suspense>
      </CabBoundary>
    </div>
  ) : (
    <PlayYard />
  );
}
