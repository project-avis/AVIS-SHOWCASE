import type { RuntimeController } from './RuntimeContext';

export function createOrientationController(): RuntimeController {
  const touch = window.matchMedia('(hover: none) and (pointer: coarse)');
  const portrait = window.matchMedia('(orientation: portrait)');
  const orientation = window.screen.orientation;

  return {
    isSuspended: () => {
      if (!touch.matches) return false;
      switch (orientation?.type) {
        case 'portrait-primary':
        case 'portrait-secondary':
          return true;
        case 'landscape-primary':
        case 'landscape-secondary':
          return false;
        default:
          return portrait.matches;
      }
    },
    subscribe: (listener) => {
      touch.addEventListener('change', listener);
      portrait.addEventListener('change', listener);
      orientation?.addEventListener('change', listener);
      window.addEventListener('orientationchange', listener);
      window.addEventListener('resize', listener);
      return () => {
        touch.removeEventListener('change', listener);
        portrait.removeEventListener('change', listener);
        orientation?.removeEventListener('change', listener);
        window.removeEventListener('orientationchange', listener);
        window.removeEventListener('resize', listener);
      };
    },
  };
}
