import { cubicBezierProgress } from './eventMotion';

type DetailMotionOptions = {
  area: HTMLElement;
  list: HTMLElement;
  frame: HTMLElement;
  panel: HTMLElement;
  selectedKey: string | null;
  previousKey: string | null;
  immediate?: boolean;
  onComplete: () => void;
};

type Layout = {
  items: HTMLElement[];
  centers: number[];
  widths: number[];
  contentHeight: number;
  bestHeight: number;
  availableHeight: number;
  range: number;
  power: number;
  safeInset: number;
  scale: number;
  pressExpansion: number;
  leftRatio: number;
  rightRatio: number;
  aspect: number;
  slideGap: number;
};

function measureLayout(area: HTMLElement, list: HTMLElement): Layout {
  const style = getComputedStyle(area);
  const listStyle = getComputedStyle(list);
  const number = (name: string) => Number.parseFloat(style.getPropertyValue(name));
  const length = (name: string) => {
    const raw = style.getPropertyValue(name).trim();
    if (!raw) return 0;
    if (/^[-+]?(?:\d*\.)?\d+px$/i.test(raw)) return Number.parseFloat(raw);
    const probe = document.createElement('span');
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    probe.style.marginLeft = raw;
    area.append(probe);
    const resolved = Number.parseFloat(getComputedStyle(probe).marginLeft);
    probe.remove();
    return Number.isFinite(resolved) ? resolved : 0;
  };
  const items = [...list.children] as HTMLElement[];
  const gap = Number.parseFloat(listStyle.rowGap) || 0;
  const rowHeight = number('--event-item-height');
  const padding = Number.parseFloat(listStyle.paddingTop) || 0;
  const widths: number[] = [];
  const centers: number[] = [];
  let bottom = padding;
  for (const item of items) {
    const height = item.offsetHeight;
    widths.push(item.offsetWidth);
    centers.push(bottom + height / 2);
    bottom += height + gap;
  }
  const rows = Math.max(1, Math.floor(number('--event-detail-best-rows')));
  const layout: Layout = {
    items, centers, widths,
    contentHeight: bottom - (items.length ? gap : 0) + (Number.parseFloat(listStyle.paddingBottom) || 0),
    bestHeight: rows * rowHeight + (rows - 1) * gap,
    availableHeight: Math.max(0, number('--event-list-viewport-height')),
    range: Math.max(1, (rowHeight + gap) * number('--event-detail-shift-range-rows')),
    power: Math.max(1, number('--event-detail-shift-power')),
    safeInset: length('--event-detail-card-left-inset'),
    scale: Math.max(1, number('--event-focus-scale-x')) * Math.max(1, number('--event-release-rebound-x')),
    pressExpansion: Math.max(0, number('--event-press-expand-x')),
    leftRatio: number('--event-detail-left-ratio'),
    rightRatio: number('--event-detail-right-inset-ratio'),
    aspect: number('--event-detail-best-aspect-width') / number('--event-detail-best-aspect-height'),
    slideGap: number('--event-detail-slide-gap'),
  };
  return layout;
}

export function animateEventDetail({ area, list, frame, panel, selectedKey, previousKey, immediate = false, onComplete }: DetailMotionOptions) {
  const opening = selectedKey !== null;
  const switchingItem = opening && previousKey !== null && previousKey !== selectedKey;
  if (!opening && !previousKey) return () => undefined;
  const layout = measureLayout(area, list);
  const areaStyle = getComputedStyle(area);
  const durationName = switchingItem ? '--event-detail-item-switch-duration' : '--event-detail-shift-duration';
  const easingName = switchingItem ? '--event-detail-item-switch-ease' : '--event-detail-shift-ease';
  const durationText = areaStyle.getPropertyValue(durationName).trim();
  const duration = Math.max(0, Number.parseFloat(durationText) * (durationText.endsWith('ms') ? 1 : 1000));
  const easing = areaStyle.getPropertyValue(easingName).trim();
  const completionPercent = Number.parseFloat(areaStyle.getPropertyValue('--event-detail-complete-time-percent'));
  const completionProgress = Number.isFinite(completionPercent) ? Math.max(0, Math.min(100, completionPercent)) / 100 : .85;
  const skipAnimation = immediate || matchMedia('(prefers-reduced-motion: reduce)').matches || !duration || completionProgress === 0;
  const { items, centers, widths, contentHeight, bestHeight, availableHeight } = layout;
  const selectedIndex = items.findIndex((item) => item.dataset.eventKey === (selectedKey ?? previousKey));
  if (selectedIndex < 0) return () => undefined;
  const selected = items[selectedIndex];
  const fromX = items.map((item) => Number.parseFloat(item.style.getPropertyValue('--event-detail-shift-x')) || 0);
  const fromY = items.map((item) => Number.parseFloat(item.style.getPropertyValue('--event-detail-shift-y')) || 0);
  const fromScroll = list.scrollTop;
  const areaRect = area.getBoundingClientRect();
  const listRect = list.getBoundingClientRect();
  const areaLists = area.closest<HTMLElement>('.AreaLists')!;
  const listsRect = areaLists.getBoundingClientRect();
  const selectedRect = selected.getBoundingClientRect();
  const panelRect = panel.getBoundingClientRect();
  const fromOpacity = previousKey === null ? 0 : Number.parseFloat(getComputedStyle(panel).opacity) || 0;
  const targetHeight = Math.min(availableHeight, opening ? Math.max(contentHeight, bestHeight) : contentHeight);
  const centerOffset = opening ? Math.max(0, (targetHeight - contentHeight) / 2) : 0;
  const targetScroll = opening
    ? Math.max(0, Math.min(Math.max(0, contentHeight - targetHeight), centers[selectedIndex] + centerOffset - targetHeight / 2))
    : Math.min(fromScroll, Math.max(0, contentHeight - targetHeight));
  const detailHeight = opening ? Math.min(bestHeight, targetHeight) : panelRect.height;
  const detailWidth = opening ? Math.max(0, Math.min(detailHeight * layout.aspect, window.innerWidth * (1 - layout.rightRatio - layout.leftRatio))) : panelRect.width;
  const detailLeft = window.innerWidth * (1 - layout.rightRatio) - detailWidth;
  const detailTop = listRect.top - areaRect.top + (targetHeight - detailHeight) / 2;
  const offscreenX = window.innerWidth - detailLeft + layout.slideGap;
  const fromPanelX = previousKey === null || fromOpacity === 0 ? offscreenX : panelRect.left - detailLeft;
  const toPanelX = opening ? 0 : offscreenX;
  // The center is stable during scale changes; reserve the maximum focus/press half-width.
  const selectedBaseCenter = selectedRect.left + selectedRect.width / 2 - fromX[selectedIndex];
  const selectedHalfWidth = widths[selectedIndex] * layout.scale / 2 + layout.pressExpansion;
  const targetSelectedX = Math.max(0, listsRect.left) + layout.safeInset + selectedHalfWidth - selectedBaseCenter;
  const targets = items.map((_, index) => ({
    x: opening ? targetSelectedX / (1 + Math.abs(centers[index] - centers[selectedIndex]) / layout.range) ** layout.power : 0,
    y: centerOffset,
  }));
  const itemWrites = items.map((item, index) => ({
    item, fromX: fromX[index], fromY: fromY[index],
    toX: targets[index].x, toY: targets[index].y,
    dx: targets[index].x - fromX[index], dy: targets[index].y - fromY[index],
  })).filter(({ dx, dy }) => Math.abs(dx) > .005 || Math.abs(dy) > .005);

  area.classList.add('has-detail-bleed', 'is-detail-moving');
  frame.inert = true;
  frame.setAttribute('aria-busy', 'true');
  area.style.setProperty('--event-detail-bleed-left', `${Math.max(0, areaRect.left - listsRect.left)}px`);
  if (opening) list.style.setProperty('--event-detail-list-height', `${targetHeight}px`);
  Object.assign(panel.style, { left: `${detailLeft - areaRect.left}px`, top: `${detailTop}px`, width: `${detailWidth}px`, height: `${detailHeight}px` });
  panel.style.transform = `translateX(${fromPanelX}px)`;
  panel.style.opacity = String(fromOpacity);

  let frameId = 0;
  const startTime = document.timeline.currentTime as number;
  let cancelled = false;
  let finished = false;
  const itemAnimations = skipAnimation
    ? []
    : itemWrites.map((write) => write.item.animate([
      { translate: `${write.fromX}px ${write.fromY}px` },
      { translate: `${write.toX}px ${write.toY}px` },
    ], { duration, easing, fill: 'forwards' }));
  const panelAnimation = skipAnimation
    ? null
    : panel.animate([
      { transform: `translateX(${fromPanelX}px)`, opacity: fromOpacity },
      { transform: `translateX(${toPanelX}px)`, opacity: opening ? 1 : 0 },
    ], { duration, easing, fill: 'forwards' });
  for (const animation of itemAnimations) animation.startTime = startTime;
  if (panelAnimation) panelAnimation.startTime = startTime;
  const commitAnimations = () => {
    itemWrites.forEach((write, index) => {
      const value = getComputedStyle(write.item).translate.trim();
      const coordinates = value.match(/^(-?[\d.]+)px\s+(-?[\d.]+)px/);
      if (coordinates) {
        write.item.style.setProperty('--event-detail-shift-x', coordinates[1] + 'px');
        write.item.style.setProperty('--event-detail-shift-y', coordinates[2] + 'px');
      }
      itemAnimations[index]?.cancel();
    });
    if (panelAnimation) {
      const current = new DOMMatrixReadOnly(getComputedStyle(panel).transform);
      const opacity = getComputedStyle(panel).opacity;
      panel.style.transform = `translateX(${current.m41}px)`;
      panel.style.opacity = opacity;
      panelAnimation.cancel();
    }
  };
  const renderScroll = (progress: number) => {
    const amount = cubicBezierProgress(progress, easing);
    list.scrollTop = fromScroll + (targetScroll - fromScroll) * amount;
  };
  const finish = () => {
    if (finished || cancelled) return;
    finished = true;
    cancelAnimationFrame(frameId);
    list.scrollTop = targetScroll;
    itemWrites.forEach((write) => {
      write.item.style.setProperty('--event-detail-shift-x', `${write.toX}px`);
      write.item.style.setProperty('--event-detail-shift-y', `${write.toY}px`);
    });
    panel.style.transform = `translateX(${toPanelX}px)`;
    panel.style.opacity = String(opening ? 1 : 0);
    itemAnimations.forEach((animation) => animation.cancel());
    panelAnimation?.cancel();
    if (!opening) {
      list.style.removeProperty('--event-detail-list-height');
      area.style.removeProperty('--event-detail-bleed-left');
      area.classList.remove('has-detail-bleed');
      for (const item of items) {
        item.style.removeProperty('--event-detail-shift-x');
        item.style.removeProperty('--event-detail-shift-y');
      }
    }
    area.classList.remove('is-detail-moving');
    frame.inert = false;
    frame.setAttribute('aria-busy', 'false');
    list.dispatchEvent(new Event('event-motion-end', { bubbles: true }));
    onComplete();
  };
  const tick = (time: number) => {
    if (cancelled || finished) return;
    const progress = Math.max(0, Math.min(1, (time - startTime) / duration));
    if (progress >= completionProgress) {
      finish();
      return;
    }
    renderScroll(progress);
    frameId = requestAnimationFrame(tick);
  };
  renderScroll(0);
  if (skipAnimation) finish();
  else frameId = requestAnimationFrame(tick);
  return () => {
    if (finished || cancelled) return;
    cancelled = true;
    cancelAnimationFrame(frameId);
    commitAnimations();
    area.classList.remove('is-detail-moving');
    frame.inert = false;
    frame.setAttribute('aria-busy', 'false');
  };
}
