import type { RuntimeController } from '../../app/runtime/RuntimeContext';
import type { ProjectMotionSettings } from './types';

export function animateProjectObjects(
  container: HTMLElement,
  direction: -1 | 1,
  settings: ProjectMotionSettings,
  runtime: RuntimeController,
  onComplete: () => void,
) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  if (reducedMotion.matches || settings.durationMs === 0) {
    onComplete();
    return () => undefined;
  }

  const distance = container.clientWidth * settings.distanceRatio * direction;
  const animations: Animation[] = [];
  for (const layer of ['outgoing', 'incoming']) {
    const objects = container.querySelectorAll<HTMLElement>(`[data-motion-layer="${layer}"] [data-project-object]`);
    objects.forEach((object) => {
      const order = Number(object.dataset.motionOrder);
      const incoming = layer === 'incoming';
      const animation = object.animate(
        incoming
          ? [{ transform: `translateX(${-distance}px)`, opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }]
          : [{ transform: 'translateX(0)', opacity: 1 }, { transform: `translateX(${distance}px)`, opacity: 0 }],
        {
          duration: settings.durationMs,
          delay: order * settings.staggerMs + (incoming ? settings.enterDelayMs : 0),
          easing: settings.easing,
          fill: 'both',
        },
      );
      animations.push(animation);
    });
  }

  const syncPlayback = () => {
    const suspended = runtime.isSuspended() || document.visibilityState !== 'visible';
    animations.forEach((animation) => {
      if (suspended && animation.playState === 'running') animation.pause();
      else if (!suspended && animation.playState === 'paused') animation.play();
    });
  };
  const finishForReducedMotion = () => {
    if (reducedMotion.matches) animations.forEach((animation) => animation.finish());
  };
  const unsubscribe = runtime.subscribe(syncPlayback);
  document.addEventListener('visibilitychange', syncPlayback);
  reducedMotion.addEventListener('change', finishForReducedMotion);
  syncPlayback();

  let cancelled = false;
  void Promise.all(animations.map((animation) => animation.finished)).then(() => {
    if (!cancelled) onComplete();
  }).catch(() => undefined);

  return () => {
    cancelled = true;
    unsubscribe();
    document.removeEventListener('visibilitychange', syncPlayback);
    reducedMotion.removeEventListener('change', finishForReducedMotion);
    animations.forEach((animation) => animation.cancel());
  };
}
