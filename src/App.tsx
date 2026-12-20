import { useCallback, useState } from 'react';
import { Background } from './components/Background';
import { GlitchEffect } from './components/GlitchEffect';
import { PortraitCard } from './components/PortraitCard';
import { useReducedMotion } from './hooks/useAnimation';

export function App() {
  const reducedMotion = useReducedMotion();
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleReady = useCallback(() => {
    setIsReady(true);
  }, []);

  const handleError = useCallback((message: string) => {
    setError(message);
  }, []);

  return (
    <main className={`chroma-stage ${isReady ? 'is-ready' : 'is-loading'}`}>
      <Background />

      {!error && (
        <PortraitCard
          reducedMotion={reducedMotion}
          onReady={handleReady}
          onError={handleError}
        />
      )}

      {!error && (
        <div className={`loading-indicator ${isReady ? 'is-hidden' : ''}`} aria-hidden="true">
          <span className="loading-dot" />
        </div>
      )}

      {error && (
        <div className="error-fallback" role="alert">
          {error}
        </div>
      )}

      <GlitchEffect />
    </main>
  );
}

export default App;
