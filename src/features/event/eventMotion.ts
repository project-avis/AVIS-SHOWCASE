export function cssNumber(element: Element, name: string) {
  return Number.parseFloat(getComputedStyle(element).getPropertyValue(name));
}

export function cssDuration(element: Element, name: string) {
  const value = getComputedStyle(element).getPropertyValue(name).trim();
  return Number.parseFloat(value) * (value.endsWith('ms') ? 1 : 1000);
}

export function cubicBezierProgress(progress: number, css: string) {
  const points = /cubic-bezier\(([^)]+)\)/.exec(css)?.[1].split(',').map(Number);
  if (!points || points.length !== 4 || points.some((point) => !Number.isFinite(point))) return progress;
  const [x1, y1, x2, y2] = points;
  const sample = (t: number, a: number, b: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
  if (progress === 0 || progress === 1) return progress;
  let low = 0;
  let high = 1;
  for (let index = 0; index < 14; index++) {
    const middle = (low + high) / 2;
    if (sample(middle, x1, x2) < progress) low = middle;
    else high = middle;
  }
  return sample((low + high) / 2, y1, y2);
}

export function animateFocusSequence(viewport: HTMLElement, endIndex: number, onFocus: (index: number) => void, onComplete: () => void) {
  const items = [...viewport.children] as HTMLElement[];
  if (items.length === 0) {
    onComplete();
    return () => undefined;
  }

  const configuredLimit = Math.floor(cssNumber(viewport, '--event-focus-spin-max-items'));
  const maxItems = Math.max(1, Number.isFinite(configuredLimit) ? configuredLimit : 20);
  const lastIndex = Math.max(0, Math.min(items.length - 1, endIndex));
  const firstIndex = Math.max(0, lastIndex - maxItems + 1);
  const itemCount = lastIndex - firstIndex + 1;
  const configuredDuration = cssDuration(viewport, '--event-focus-spin-duration');
  const maxDuration = Math.max(0, Number.isFinite(configuredDuration) ? configuredDuration : 1800);
  const duration = itemCount <= 1 ? 0 : maxDuration * (itemCount - 1) / Math.max(1, maxItems - 1);
  const spinEasing = getComputedStyle(viewport).getPropertyValue('--event-focus-spin-ease').trim();
  const configuredSettle = cssDuration(viewport, '--event-focus-scroll-settle-duration');
  const settleDuration = Math.max(0, Number.isFinite(configuredSettle) ? configuredSettle : 120);
  const configuredExpansion = cssDuration(viewport, '--event-toggle-duration');
  const expansionDuration = Math.max(0, Number.isFinite(configuredExpansion) ? configuredExpansion : 0);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const maxScrollTop = () => Math.max(0, viewport.scrollHeight - viewport.clientHeight);
  const clampScrollTop = (value: number) => Math.max(0, Math.min(maxScrollTop(), value));
  const viewportRect = viewport.getBoundingClientRect();
  const centers = items.slice(firstIndex, lastIndex + 1).map((item) => {
    const itemRect = item.getBoundingClientRect();
    return viewport.scrollTop + itemRect.top - viewportRect.top - viewport.clientTop + itemRect.height / 2;
  });
  const centerAtIndex = (index: number) => {
    const lowerIndex = Math.floor(index);
    const lower = lowerIndex - firstIndex;
    const upper = Math.min(centers.length - 1, lower + 1);
    const fraction = index - lowerIndex;
    return centers[lower] + (centers[upper] - centers[lower]) * fraction;
  };
  const setCenteredIndex = (index: number) => {
    viewport.scrollTop = clampScrollTop(centerAtIndex(index) - viewport.clientHeight / 2);
  };

  if (reducedMotion) {
    onFocus(lastIndex);
    setCenteredIndex(lastIndex);
    onComplete();
    return () => undefined;
  }

  let frame = 0;
  let stopped = false;
  let elapsed = 0;
  let previousTime = performance.now();
  let focusIndex = firstIndex;
  let finalFocusAt = itemCount === 1 ? 0 : Number.POSITIVE_INFINITY;

  onFocus(firstIndex);
  setCenteredIndex(firstIndex);

  const complete = () => {
    if (stopped) return;
    stopped = true;
    setCenteredIndex(lastIndex);
    onComplete();
  };

  const tick = (time: number) => {
    if (stopped) return;
    if (document.visibilityState !== 'visible' || viewport.clientHeight <= 0) {
      previousTime = time;
      frame = requestAnimationFrame(tick);
      return;
    }

    elapsed += Math.min(40, Math.max(0, time - previousTime));
    previousTime = time;
    const progress = duration <= 0 ? 1 : Math.min(1, elapsed / duration);
    const eased = cubicBezierProgress(progress, spinEasing);
    const continuousIndex = firstIndex + eased * (itemCount - 1);
    const dueIndex = Math.floor(continuousIndex + 1e-6);
    if (dueIndex > focusIndex) {
      focusIndex = Math.min(lastIndex, focusIndex + 1);
      onFocus(focusIndex);
      if (focusIndex === lastIndex) finalFocusAt = elapsed;
    }

    // Focus and scroll share one eased timeline; there is no per-item scroll animation.
    setCenteredIndex(Math.min(continuousIndex, focusIndex + 1));
    if (focusIndex === lastIndex && elapsed >= Math.max(expansionDuration, finalFocusAt + settleDuration)) {
      complete();
      return;
    }
    frame = requestAnimationFrame(tick);
  };

  frame = requestAnimationFrame(tick);
  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
  };
}
