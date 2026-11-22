import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { Locale } from '../../app/types';
import config from './data/event.json';
import eventEnums from './data/event-enums.json';
import { EVENT_ONGOING_WINDOW_MS, formatDate, listAreas, statusFor } from './eventModel';
import type { ListedArea, ListedEvent } from './eventModel';
import { animateFocusSequence, cssDuration, cssNumber } from './eventMotion';
import type { EventConfig, EventStatus } from './types';
import './event.css';

const areas = listAreas((config as EventConfig).areas);
const tagRgb = Object.fromEntries(Object.entries(eventEnums.tags).map(([id, tag]) => {
  const rgb = Number.parseInt(tag.color.slice(1), 16);
  return [id, `${(rgb >> 16) & 255}, ${(rgb >> 8) & 255}, ${rgb & 255}`];
}));
const posterAssets = import.meta.glob<string>('./data/images/events/*/poster/*.{png,jpg,jpeg,webp,avif,gif}', {
  eager: true,
  query: '?url',
  import: 'default',
});
const posterByEventId: Record<string, string> = {};
const posterByPath: Record<string, string> = {};
for (const [path, url] of Object.entries(posterAssets).sort(([left], [right]) => left.localeCompare(right, 'en', { sensitivity: 'base' }) || left.localeCompare(right))) {
  const match = /^\.\/data\/images\/events\/([^/]+)\/poster\/([^/]+)$/.exec(path);
  if (!match) continue;
  const [, id, file] = match;
  posterByEventId[id] ??= url;
  posterByPath[`${id}/poster/${file}`] = url;
}
type ViewState = {
  initialized: boolean;
  openAreaId: string | null;
  focusedKey: string | null;
  outerScrollTop: number;
  listScrollTop: Record<string, number>;
};

type FocusStore = {
  isFocused: (key: string) => boolean;
  subscribe: (key: string, listener: () => void) => () => void;
  setFocusedKey: (key: string | null) => void;
};

function createFocusStore(initialKey: string | null): FocusStore {
  let focusedKey = initialKey;
  const listeners = new Map<string, Set<() => void>>();
  return {
    isFocused: (key) => focusedKey === key,
    subscribe: (key, listener) => {
      const subscribers = listeners.get(key) ?? new Set();
      subscribers.add(listener);
      listeners.set(key, subscribers);
      return () => {
        subscribers.delete(listener);
        if (subscribers.size === 0) listeners.delete(key);
      };
    },
    setFocusedKey: (key) => {
      if (focusedKey === key) return;
      const previousKey = focusedKey;
      focusedKey = key;
      if (previousKey) listeners.get(previousKey)?.forEach((listener) => listener());
      if (key) listeners.get(key)?.forEach((listener) => listener());
    },
  };
}

const viewState: ViewState = (() => {
  try {
    const saved = sessionStorage.getItem('avis-event-view-v1');
    if (saved) return { ...JSON.parse(saved) as ViewState };
  } catch {
    // Fall back to in-memory defaults when storage is unavailable or invalid.
  }
  return { initialized: false, openAreaId: null, focusedKey: null, outerScrollTop: 0, listScrollTop: {} };
})();
let persistTimer = 0;

function persistViewState(debounce = false) {
  clearTimeout(persistTimer);
  if (debounce) {
    persistTimer = window.setTimeout(() => persistViewState(), 140);
    return;
  }
  try { sessionStorage.setItem('avis-event-view-v1', JSON.stringify(viewState)); } catch { /* Storage is optional. */ }
}

function useEventTime() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer = 0;
    const refresh = () => {
      clearTimeout(timer);
      const time = Date.now();
      setNow(time);
      const nextBoundary = Math.min(...areas.flatMap((area) => area.events.flatMap((event) => [event.startsAt - EVENT_ONGOING_WINDOW_MS, event.endsAt])).filter((boundary) => boundary > time));
      if (Number.isFinite(nextBoundary)) timer = window.setTimeout(refresh, Math.min(2_147_483_647, nextBoundary - time + 1));
    };
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    refresh();
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, []);
  return now;
}

export function EventTab({ locale }: { locale: Locale }) {
  const now = useEventTime();
  const [openAreaId, setOpenAreaId] = useState(() => viewState.initialized ? viewState.openAreaId : areas[0]?.id ?? null);
  const [activation, setActivation] = useState(() => viewState.initialized ? 0 : 1);
  const [focusStore] = useState(() => createFocusStore(viewState.focusedKey));
  const openAreaIdRef = useRef(openAreaId);
  const areaListsRef = useRef<HTMLDivElement>(null);

  const focusItem = useCallback((key: string | null) => {
    if (viewState.focusedKey === key) return;
    viewState.focusedKey = key;
    focusStore.setFocusedKey(key);
    persistViewState(true);
  }, [focusStore]);

  useLayoutEffect(() => {
    viewState.initialized = true;
    viewState.openAreaId = openAreaId;
    persistViewState();
    const areaLists = areaListsRef.current!;
    areaLists.scrollTop = viewState.outerScrollTop;
    const activeIndex = areas.findIndex((area) => area.id === openAreaId);

    const pinOpenArea = () => {
      if (activeIndex < 0) return;
      const sections = [...areaLists.querySelectorAll<HTMLElement>('.EventArea')];
      const active = sections[activeIndex];
      const titleHeight = active.querySelector<HTMLElement>('.AreaTitlePart')!.offsetHeight;
      const previousTitle = sections[activeIndex - 1]?.querySelector<HTMLElement>('.AreaTitlePart');
      const nextTitle = sections[activeIndex + 1]?.querySelector<HTMLElement>('.AreaTitlePart');
      const previousTitleHeight = previousTitle?.offsetHeight ?? 0;
      const nextTitleHeight = nextTitle?.offsetHeight ?? 0;
      const availableHeight = Math.max(0, areaLists.clientHeight - previousTitleHeight - titleHeight - nextTitleHeight);
      active.style.setProperty('--event-list-viewport-height', `${availableHeight}px`);
      const topAnchor = previousTitle ?? active.querySelector<HTMLElement>('.AreaTitlePart')!;
      const areaListsTop = areaLists.getBoundingClientRect().top + areaLists.clientTop;
      const anchorTop = topAnchor.getBoundingClientRect().top;
      areaLists.scrollTop += anchorTop - areaListsTop;
      viewState.outerScrollTop = areaLists.scrollTop;
    };

    const observer = new ResizeObserver(pinOpenArea);
    observer.observe(areaLists);
    pinOpenArea();
    void document.fonts.ready.then(pinOpenArea);
    return () => {
      observer.disconnect();
    };
  }, [openAreaId]);

  const toggleArea = useCallback((areaId: string) => {
    const next = openAreaIdRef.current === areaId ? null : areaId;
    openAreaIdRef.current = next;
    viewState.openAreaId = next;
    if (!next) viewState.outerScrollTop = 0;
    setOpenAreaId(next);
    focusItem(null);
    persistViewState();
    if (next) setActivation((value) => value + 1);
  }, [focusItem]);

  return <div
    className={`AreaLists${openAreaId ? ' has-open-area' : ''}`}
    ref={areaListsRef}
    onScroll={(event) => { viewState.outerScrollTop = event.currentTarget.scrollTop; persistViewState(true); }}
  >
    {areas.map((area) => <EventAreaView
      key={area.id}
      area={area}
      locale={locale}
      now={now}
      open={openAreaId === area.id}
      activation={openAreaId === area.id ? activation : 0}
      focusStore={focusStore}
      onFocusItem={focusItem}
      onToggleArea={toggleArea}
    />)}
  </div>;
}

type AreaProps = {
  area: ListedArea;
  locale: Locale;
  now: number;
  open: boolean;
  activation: number;
  focusStore: FocusStore;
  onFocusItem: (key: string | null) => void;
  onToggleArea: (areaId: string) => void;
};

function areaClassName(areaId: string) {
  if (areaId === 'live-shows') return 'LiveShowArea';
  if (areaId === 'saloon') return 'SaloonArea';
  return 'EventArea';
}

function listClassName(areaId: string) {
  if (areaId === 'live-shows') return 'LiveShowEventScrollList';
  if (areaId === 'saloon') return 'SaloonEventScrollList';
  return 'EventScrollList';
}

function resolveEventBackground(event: ListedEvent) {
  const configured = event.bg?.trim();
  if (!configured) return posterByEventId[String(event.id)];
  if (/^(?:https?:|data:|blob:|\/\/)/i.test(configured)) return configured;

  const normalized = configured.replaceAll('\\', '/');
  const marker = 'images/events/';
  const markerIndex = normalized.lastIndexOf(marker);
  if (markerIndex >= 0) {
    const match = /^([^/]+)\/poster\/([^/]+)$/.exec(normalized.slice(markerIndex + marker.length));
    if (match) return posterByPath[`${match[1]}/poster/${match[2]}`] ?? configured;
  }

  return configured.startsWith('/') ? `${import.meta.env.BASE_URL}${configured.slice(1)}` : configured;
}

const EventAreaView = memo(function EventAreaView({ area, locale, now, open, activation, focusStore, onFocusItem, onToggleArea }: AreaProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const scrollListRef = useRef<HTMLDivElement>(null);
  const scrollbarRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const cancelMotion = useRef<(() => void) | null>(null);
  const mode = useRef<'restoring' | 'auto' | 'manual' | 'settled'>('restoring');
  const hasOverflow = useRef(false);
  const hideScrollbarTimer = useRef(0);
  const thumbHeight = useRef(0);
  const dragState = useRef<{ pointerId: number; grabOffset: number } | null>(null);

  const lockSequenceControls = (locked: boolean) => {
    const frame = frameRef.current;
    if (frame) {
      frame.inert = locked;
      frame.classList.toggle('is-auto-scrolling', locked);
      frame.setAttribute('aria-busy', String(locked));
    }
  };

  const interrupt = useCallback(() => {
    mode.current = 'manual';
    cancelMotion.current?.();
    cancelMotion.current = null;
  }, []);

  const revealScrollbar = useCallback(() => {
    if (!hasOverflow.current) return;
    window.clearTimeout(hideScrollbarTimer.current);
    scrollbarRef.current?.classList.add('is-visible');
    const idleDelay = cssDuration(scrollListRef.current!, '--event-scrollbar-idle-delay');
    hideScrollbarTimer.current = window.setTimeout(() => {
      scrollbarRef.current?.classList.remove('is-visible');
    }, Number.isFinite(idleDelay) ? idleDelay : 900);
  }, []);

  const syncScrollbar = useCallback((show = false) => {
    const list = scrollListRef.current;
    const track = scrollbarRef.current;
    if (!list || !track) return;
    if (mode.current === 'auto' && !show) return;

    const scrollTop = list.scrollTop;
    const maxScrollTop = Math.max(0, list.scrollHeight - list.clientHeight);
    const trackHeight = track.clientHeight;
    const overflow = maxScrollTop > 1 && trackHeight > 0;
    hasOverflow.current = overflow;
    track.setAttribute('aria-hidden', String(!overflow));
    track.tabIndex = overflow ? 0 : -1;
    track.setAttribute('aria-valuemax', String(Math.round(maxScrollTop)));
    track.setAttribute('aria-valuenow', String(Math.round(scrollTop)));

    if (!overflow) {
      window.clearTimeout(hideScrollbarTimer.current);
      track.classList.remove('is-visible');
      thumbHeight.current = trackHeight;
      const thumb = thumbRef.current;
      if (thumb) {
        thumb.style.height = `${trackHeight}px`;
        thumb.style.translate = '-50% 0';
      }
      return;
    }

    const minimumThumbHeight = cssNumber(track, '--event-scrollbar-thumb-min-height');
    thumbHeight.current = Math.min(trackHeight, Math.max(minimumThumbHeight, trackHeight * list.clientHeight / list.scrollHeight));
    const thumbTravel = Math.max(0, trackHeight - thumbHeight.current);
    const thumbTop = maxScrollTop > 0 ? scrollTop / maxScrollTop * thumbTravel : 0;
    const thumb = thumbRef.current;
    if (thumb) {
      thumb.style.height = `${thumbHeight.current}px`;
      thumb.style.translate = `-50% ${thumbTop}px`;
    }
    if (show) revealScrollbar();
  }, [revealScrollbar]);

  const updateScrollFromThumb = useCallback((clientY: number, grabOffset: number) => {
    const track = scrollbarRef.current;
    const list = scrollListRef.current;
    if (!track || !list || !hasOverflow.current) return;
    const thumbTravel = Math.max(0, track.clientHeight - thumbHeight.current);
    if (thumbTravel <= 0) return;
    const top = Math.max(0, Math.min(thumbTravel, clientY - track.getBoundingClientRect().top - grabOffset));
    list.scrollTop = top / thumbTravel * Math.max(0, list.scrollHeight - list.clientHeight);
    syncScrollbar(true);
  }, [syncScrollbar]);

  const onScrollbarPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!hasOverflow.current) return;
    event.preventDefault();
    interrupt();
    const thumb = thumbRef.current;
    const thumbRect = thumb?.getBoundingClientRect();
    const onThumb = Boolean(thumb && event.target instanceof Node && thumb.contains(event.target));
    const grabOffset = onThumb && thumbRect ? event.clientY - thumbRect.top : thumbHeight.current / 2;
    dragState.current = { pointerId: event.pointerId, grabOffset };
    event.currentTarget.setPointerCapture(event.pointerId);
    updateScrollFromThumb(event.clientY, grabOffset);
  };

  const onScrollbarPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    if (drag?.pointerId === event.pointerId) updateScrollFromThumb(event.clientY, drag.grabOffset);
  };

  const onScrollbarPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragState.current?.pointerId !== event.pointerId) return;
    dragState.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    revealScrollbar();
  };

  const onScrollbarKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const list = scrollListRef.current;
    if (!list || !hasOverflow.current) return;
    const page = Math.max(1, list.clientHeight * .9);
    const step = Math.max(1, cssNumber(event.currentTarget, '--event-scrollbar-key-step'));
    const destinations: Record<string, number> = {
      ArrowUp: list.scrollTop - step,
      ArrowDown: list.scrollTop + step,
      PageUp: list.scrollTop - page,
      PageDown: list.scrollTop + page,
      Home: 0,
      End: list.scrollHeight,
    };
    if (!(event.key in destinations)) return;
    event.preventDefault();
    interrupt();
    list.scrollTop = destinations[event.key];
    syncScrollbar(true);
  };

  useLayoutEffect(() => {
    const list = scrollListRef.current;
    if (!list) return;
    const observer = new ResizeObserver(() => syncScrollbar());
    const track = scrollbarRef.current;
    if (track) observer.observe(track);
    observer.observe(list);
    for (const item of list.children) observer.observe(item);
    syncScrollbar();
    return () => observer.disconnect();
  }, [area, syncScrollbar]);

  useEffect(() => () => window.clearTimeout(hideScrollbarTimer.current), []);

  useLayoutEffect(() => {
    if (!open) return;
    const scrollList = scrollListRef.current!;
    const savedScrollTop = viewState.listScrollTop[area.id] ?? 0;
    let disposed = false;
    let prepared = false;
    let frame = 0;
    mode.current = activation ? 'auto' : 'restoring';

    const prepareList = () => {
      if (disposed) return;
      if (!activation) {
        if (mode.current !== 'restoring') return;
        scrollList.scrollTop = Math.max(0, Math.min(scrollList.scrollHeight - scrollList.clientHeight, savedScrollTop));
        prepared = true;
        mode.current = 'settled';
        lockSequenceControls(false);
        syncScrollbar();
        return;
      }
      if (mode.current !== 'auto') return;
      const items = [...scrollList.children] as HTMLElement[];
      if (items.length === 0 || area.events.length === 0) {
        prepared = true;
        mode.current = 'settled';
        lockSequenceControls(false);
        onFocusItem(null);
        return;
      }

      const statuses = area.events.map((event) => statusFor(event, Date.now()));
      const firstActiveIndex = statuses.findIndex((status) => status !== 'past');
      const endIndex = firstActiveIndex < 0 ? items.length - 1 : firstActiveIndex;
      prepared = true;
      window.clearTimeout(hideScrollbarTimer.current);
      scrollbarRef.current?.classList.remove('is-visible');
      lockSequenceControls(true);
      scrollList.scrollTop = 0;
      cancelMotion.current = animateFocusSequence(scrollList, endIndex, (index) => {
        onFocusItem(area.events[index].key);
      }, () => {
        mode.current = 'settled';
        cancelMotion.current = null;
        lockSequenceControls(false);
        viewState.listScrollTop[area.id] = scrollList.scrollTop;
        syncScrollbar();
        persistViewState();
      });
    };

    // Begin on the first layout frame so the focus reel runs while the Area opens.
    frame = requestAnimationFrame(prepareList);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      cancelMotion.current?.();
      cancelMotion.current = null;
      lockSequenceControls(false);
      if (prepared || mode.current === 'manual') viewState.listScrollTop[area.id] = scrollList.scrollTop;
      persistViewState();
    };
  }, [open, activation, area, onFocusItem, syncScrollbar]);

  const onScroll = () => {
    if (mode.current === 'restoring') return;
    if (mode.current === 'auto') return;
    viewState.listScrollTop[area.id] = scrollListRef.current!.scrollTop;
    persistViewState(true);
    syncScrollbar(true);
  };
  const areaClass = areaClassName(area.id);
  const listClass = listClassName(area.id);

  return <section className={`${areaClass} EventArea${open ? ' is-open' : ''}`} data-area-id={area.id}>
    <button type="button" className="AreaTitlePart" aria-expanded={open} aria-controls={`event-list-${area.id}`} onClick={() => onToggleArea(area.id)}>
      <span className="EventTitleIcon" aria-hidden="true">{open ? '▼' : '◀'}</span>
      <span className="EventTitleText">{area.title[locale]}</span>
    </button>
    <div className="EventScrollFrame" ref={frameRef} inert={!open} aria-busy={mode.current === 'auto'}>
      <div
        className={`${listClass} EventScrollList`}
        id={`event-list-${area.id}`}
        ref={scrollListRef}
        inert={!open}
        aria-hidden={!open}
        onScroll={onScroll}
        onWheel={() => { interrupt(); revealScrollbar(); }}
        onPointerDown={interrupt}
        onKeyDownCapture={(event) => { if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) { interrupt(); revealScrollbar(); } }}
      >
        {area.events.map((event) => <EventItem
          key={event.key}
          event={event}
          itemClassName={area.id === 'saloon' ? 'SaloonEventItem' : 'LiveShowEventItem'}
          locale={locale}
          status={statusFor(event, now)}
          focusStore={focusStore}
          onFocusItem={onFocusItem}
          onInterrupt={interrupt}
        />)}
      </div>
      <div
        ref={scrollbarRef}
        className="EventScrollbar"
        role="scrollbar"
        aria-label={locale === 'zh' ? '活动列表滚动条' : 'Event list scrollbar'}
        aria-orientation="vertical"
        aria-controls={`event-list-${area.id}`}
        aria-valuemin={0}
        aria-valuemax={0}
        aria-valuenow={0}
        aria-hidden="true"
        tabIndex={-1}
        onFocus={revealScrollbar}
        onPointerDown={onScrollbarPointerDown}
        onPointerMove={onScrollbarPointerMove}
        onPointerUp={onScrollbarPointerUp}
        onPointerCancel={onScrollbarPointerUp}
        onKeyDown={onScrollbarKeyDown}
      >
        <span
          ref={thumbRef}
          className="EventScrollbarThumb"
          aria-hidden="true"
        />
      </div>
    </div>
  </section>;
});

const EventItem = memo(function EventItem({ event, itemClassName, locale, status, focusStore, onFocusItem, onInterrupt }: {
  event: ListedEvent;
  itemClassName: string;
  locale: Locale;
  status: EventStatus;
  focusStore: FocusStore;
  onFocusItem: (key: string | null) => void;
  onInterrupt: () => void;
}) {
  const subscribe = useCallback((listener: () => void) => focusStore.subscribe(event.key, listener), [event.key, focusStore]);
  const getFocused = useCallback(() => focusStore.isFocused(event.key), [event.key, focusStore]);
  const focused = useSyncExternalStore(subscribe, getFocused, getFocused);
  const pop = useRef<Animation | null>(null);
  const activePointerId = useRef<number | null>(null);
  const pressApplied = useRef(false);
  const activeKey = useRef<string | null>(null);
  useEffect(() => () => pop.current?.cancel(), []);
  const statusText = eventEnums.statuses[status][locale];
  const serial = event.serial?.[locale]?.trim();
  const tags = event.tags ?? [];
  const backgroundSource = resolveEventBackground(event);
  const bgOffset = Number.isFinite(event.bgoffset) ? Math.max(0, Math.min(100, event.bgoffset!)) : 50;
  const imageStyle = { '--event-bg-offset-y': `${bgOffset}%` } as CSSProperties;

  const pressOffset = (button: HTMLButtonElement) => {
    const values = getComputedStyle(button).scale.split(/\s+/).map(Number);
    return {
      x: Number.isFinite(values[0]) ? values[0] : 1,
      y: Number.isFinite(values[1]) ? values[1] : Number.isFinite(values[0]) ? values[0] : 1,
    };
  };

  const pressKeyframe = (x: number, y: number, offset: number) => ({
    scale: `${x} ${y}`,
    offset,
  });

  const pressIn = (button: HTMLButtonElement) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const from = pressOffset(button);
    pop.current?.cancel();
    pressApplied.current = true;
    const bounds = button.getBoundingClientRect();
    const targetX = 1 + (2 * cssNumber(button, '--event-press-expand-x')) / Math.max(1, bounds.width);
    const targetY = 1 + (2 * cssNumber(button, '--event-press-expand-y')) / Math.max(1, bounds.height);
    pop.current = button.animate(
      [pressKeyframe(from.x, from.y, 0), pressKeyframe(targetX, targetY, 1)],
      { duration: cssDuration(button, '--event-press-duration'), easing: getComputedStyle(button).getPropertyValue('--event-press-ease').trim(), fill: 'forwards' },
    );
  };
  const release = (button: HTMLButtonElement) => {
    if (!pressApplied.current) return;
    const from = pressOffset(button);
    pop.current?.cancel();
    pressApplied.current = false;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const compressedX = cssNumber(button, '--event-release-compress-x');
    const compressedY = cssNumber(button, '--event-release-compress-y');
    const reboundX = cssNumber(button, '--event-release-rebound-x');
    const reboundY = cssNumber(button, '--event-release-rebound-y');
    // 只回弹相对偏移；焦点尺寸独立变化，失焦时无需锁定旧的绝对宽高。
    pop.current = button.animate([
      pressKeyframe(from.x, from.y, 0),
      pressKeyframe(compressedX, compressedY, .28),
      pressKeyframe(reboundX, reboundY, .52),
      pressKeyframe(1 + (compressedX - 1) * .3, 1 + (compressedY - 1) * .3, .72),
      pressKeyframe(1 + (reboundX - 1) * .2, 1 + (reboundY - 1) * .2, .87),
      pressKeyframe(1, 1, 1),
    ], {
      duration: cssDuration(button, '--event-release-duration'),
      easing: getComputedStyle(button).getPropertyValue('--event-release-ease').trim(),
    });
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    activePointerId.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    selectItem();
    pressIn(event.currentTarget);
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (activePointerId.current !== event.pointerId) return;
    activePointerId.current = null;
    release(event.currentTarget);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.repeat || !['Enter', ' '].includes(event.key)) return;
    activeKey.current = event.key;
    pressIn(event.currentTarget);
  };
  const onKeyUp = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (activeKey.current !== event.key) return;
    activeKey.current = null;
    release(event.currentTarget);
  };

  const selectItem = useCallback(() => {
    onInterrupt();
    onFocusItem(event.key);
  }, [event.key, onFocusItem, onInterrupt]);

  return <button
    type="button"
    className={`${itemClassName} EventItem is-${status}${focused ? ' is-focused' : ''}${backgroundSource ? ' has-background' : ''}`}
    data-event-key={event.key}
    aria-pressed={focused}
    onFocus={selectItem}
    onPointerEnter={(pointer) => { if (pointer.pointerType === 'mouse') selectItem(); }}
    onPointerDown={onPointerDown}
    onPointerUp={onPointerEnd}
    onPointerCancel={onPointerEnd}
    onKeyDown={onKeyDown}
    onKeyUp={onKeyUp}
    onBlur={(event) => { if (activeKey.current) { activeKey.current = null; release(event.currentTarget); } }}
    onClick={selectItem}
  >
    {backgroundSource && <img className="EventBackground" src={backgroundSource} alt="" aria-hidden="true" draggable={false} loading="lazy" decoding="async" style={imageStyle} />}
    <span className="LiveShowStatus"><span className="DateText">{formatDate(event.displayDate)}</span></span>
    <span className="LiveShowInfo">
      <span className="LocationText">{event.location[locale]}</span>
      {serial && <span className="SerialText">{serial}</span>}
      {tags.length > 0 && <span className="Tags">
        {tags.map((id) => {
          const tag = eventEnums.tags[id];
          return <span key={id} className="Tag" style={{ '--event-tag-color': tag.color, '--event-tag-rgb': tagRgb[id] } as CSSProperties}>{tag[locale]}</span>;
        })}
      </span>}
    </span>
    <span className="StatusStamp">{statusText}</span>
  </button>;
});
