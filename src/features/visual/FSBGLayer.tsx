import { memo, Suspense, useEffect, useSyncExternalStore } from 'react';
import { fsbgEffects } from './effectRegistry';
import { getActiveFSBGFX, subscribeToFSBGFX } from './SwitchFSBGFX';
import './visual.css';

export const FSBGLayer = memo(function FSBGLayer() {
  const effectNames = useSyncExternalStore(subscribeToFSBGFX, getActiveFSBGFX, getActiveFSBGFX);

  useEffect(() => {
    window.SwitchFSBGFX('BeneathOceanOptimized');
  }, []);

  return (
    <div className="fsbg-layer" aria-hidden="true">
      {effectNames.map((name, index) => {
        const effect = fsbgEffects[name];
        const Effect = effect.Component;
        return (
          <div className="fsbg-effect" key={`${name}-${index}`} style={{ zIndex: index, opacity: effect.opacity, mixBlendMode: effect.blendMode }}>
            <Suspense fallback={null}><Effect /></Suspense>
          </div>
        );
      })}
    </div>
  );
});
