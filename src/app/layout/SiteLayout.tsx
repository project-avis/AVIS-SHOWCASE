import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import html2canvas from 'html2canvas';
import { GlobalPlayer } from '../../features/player/components/GlobalPlayer';
import { ParticleDissolve } from '../components/ParticleDissolve';
import type { PageSnapshot } from '../components/ParticleDissolve';
import { TopNav } from '../components/TopNav';
import type { Locale, PageId } from '../types';
import { useRuntimeController } from '../runtime/RuntimeContext';
import { PARTICLE_SNAPSHOTS_ENABLED } from '../animationSettings';
import { ContentLayer } from '../../features/visual/ContentLayer';
import { FSBGLayer } from '../../features/visual/FSBGLayer';

type SiteLayoutProps = { renderPage: (page: PageId, locale: Locale) => ReactNode };

const pageTitles: Record<PageId, Record<Locale, string>> = {
  home: { en: '', zh: '' },
  band: { en: 'BAND', zh: '樂隊' },
  event: { en: 'EVENT', zh: '日程 & 活動' },
  about: { en: 'ABOUT', zh: '企劃介紹' },
};
const tabClasses: Record<PageId, string> = {
  home: 'HomeTab',
  band: 'BandTab',
  event: 'EventTab',
  about: 'AboutTab',
};
const pageIds: PageId[] = ['home', 'band', 'event', 'about'];

const pageTransitionDuration = 1050;

function capturePageSnapshot(tab: HTMLElement): Promise<PageSnapshot> {
  const rect = tab.getBoundingClientRect();
  const rgbEdges = [...tab.querySelectorAll<HTMLElement>('.EventItem.is-ongoing')].map((item) => {
    const bounds = item.getBoundingClientRect();
    return {
      x: bounds.left - rect.left,
      y: bounds.top - rect.top,
      width: bounds.width,
      height: bounds.height,
      borderWidth: Number.parseFloat(getComputedStyle(item).getPropertyValue('--event-item-outline-width')) || 1,
    };
  });
  const excludedRects = [...tab.querySelectorAll<HTMLElement>('.EventDetailContainer[data-open="true"]')]
    .filter((panel) => panel.childElementCount === 0 && !panel.textContent?.trim())
    .map((panel) => {
      const bounds = panel.getBoundingClientRect();
      return { x: bounds.left - rect.left, y: bounds.top - rect.top, width: bounds.width, height: bounds.height };
    });
  return html2canvas(tab, {
    backgroundColor: null,
    logging: false,
    scale: Math.min(window.devicePixelRatio || 1, .85),
    useCORS: true,
    windowWidth: window.innerWidth,
    windowHeight: window.innerHeight,
    onclone: (clonedDocument) => clonedDocument.querySelectorAll<HTMLElement>('.EventItem.is-ongoing').forEach((item) => item.classList.add('snapshot-rgb')),
  }).then((canvas) => ({ canvas, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, rgbEdges, excludedRects }));
}

export function SiteLayout({ renderPage }: SiteLayoutProps) {
  const runtime = useRuntimeController();
  const [activePage, setActivePage] = useState<PageId>('home');
  const [locale, setLocale] = useState<Locale>('en');
  const [outgoingPage, setOutgoingPage] = useState<PageSnapshot | null>(null);
  const [capturingPage, setCapturingPage] = useState<PageId | null>(null);
  const tabRefs = useRef<Partial<Record<PageId, HTMLElement>>>({});
  const snapshotCache = useRef<Partial<Record<PageId, PageSnapshot>>>({});
  const snapshotTimer = useRef(0);
  const snapshotGeneration = useRef(0);
  const captureInFlight = useRef(false);
  const capturePending = useRef(false);
  const scheduleSnapshotRef = useRef<(page: PageId) => void>(() => undefined);
  const activePageRef = useRef<PageId>('home');
  const transitionGeneration = useRef(0);
  const finishTransition = useCallback(() => setOutgoingPage(null), []);

  const scheduleSnapshot = useCallback((page: PageId) => {
    if (!PARTICLE_SNAPSHOTS_ENABLED) return;
    window.clearTimeout(snapshotTimer.current);
    const generation = ++snapshotGeneration.current;
    snapshotTimer.current = window.setTimeout(() => {
      if (!PARTICLE_SNAPSHOTS_ENABLED) return;
      if (generation !== snapshotGeneration.current || activePageRef.current !== page) return;
      const tab = tabRefs.current[page];
      if (!tab || tab.hidden) return;
      if (captureInFlight.current) {
        capturePending.current = true;
        return;
      }

      captureInFlight.current = true;
      const rect = tab.getBoundingClientRect();
      const visibleEventKeys = new Set<string>();
      const eventLayouts = new Map<string, { listId: string; top: number; left: number; width: number }>();
      const listHeights = new Map<string, number>();
      const ancestorRects = new Map<Element, DOMRect>();
      const boundsFor = (element: Element) => {
        let bounds = ancestorRects.get(element);
        if (!bounds) {
          bounds = element.getBoundingClientRect();
          ancestorRects.set(element, bounds);
        }
        return bounds;
      };
      const eventItems = [...tab.querySelectorAll<HTMLElement>('.EventItem')].filter((item) => {
        const itemRect = item.getBoundingClientRect();
        if (itemRect.width === 0 || itemRect.height === 0) return false;
        let left = Math.max(itemRect.left, 0, rect.left);
        let top = Math.max(itemRect.top, 0, rect.top);
        let right = Math.min(itemRect.right, window.innerWidth, rect.right);
        let bottom = Math.min(itemRect.bottom, window.innerHeight, rect.bottom);
        for (const selector of ['.EventScrollList', '.EventScrollFrame', '.AreaLists']) {
          const ancestor = item.closest(selector);
          if (!ancestor) continue;
          const bounds = boundsFor(ancestor);
          left = Math.max(left, bounds.left);
          top = Math.max(top, bounds.top);
          right = Math.min(right, bounds.right);
          bottom = Math.min(bottom, bounds.bottom);
        }
        if (right <= left || bottom <= top) return false;
        const key = item.dataset.eventKey ?? '';
        const list = item.closest<HTMLElement>('.EventScrollList');
        if (!key || !list) return false;
        visibleEventKeys.add(key);
        eventLayouts.set(key, { listId: list.id, top: item.offsetTop, left: item.offsetLeft, width: item.offsetWidth });
        listHeights.set(list.id, list.scrollHeight);
        return true;
      });
      const rgbEdges = eventItems.filter((item) => item.classList.contains('is-ongoing')).map((item) => {
        const itemRect = item.getBoundingClientRect();
        const borderWidth = Number.parseFloat(getComputedStyle(item).getPropertyValue('--event-item-outline-width')) || 1;
        return {
          x: itemRect.left - rect.left,
          y: itemRect.top - rect.top,
          width: itemRect.width,
          height: itemRect.height,
          borderWidth,
        };
      });
      void html2canvas(tab, {
        backgroundColor: null,
        logging: false,
        scale: Math.min(window.devicePixelRatio || 1, .85),
        useCORS: true,
        windowWidth: window.innerWidth,
        windowHeight: window.innerHeight,
        ignoreElements: (element) => element instanceof HTMLElement
          && element.classList.contains('EventItem')
          && !visibleEventKeys.has(element.dataset.eventKey ?? ''),
        onclone: (clonedDocument) => {
          clonedDocument.querySelectorAll<HTMLElement>('.EventScrollList').forEach((list) => {
            const height = listHeights.get(list.id);
            if (height !== undefined) list.style.height = `${height}px`;
          });
          clonedDocument.querySelectorAll<HTMLElement>('.EventItem').forEach((item) => {
            const layout = eventLayouts.get(item.dataset.eventKey ?? '');
            if (layout) {
              item.style.position = 'absolute';
              item.style.top = `${layout.top}px`;
              item.style.left = `${layout.left}px`;
              item.style.width = `${layout.width}px`;
              item.style.margin = '0';
            }
            if (item.classList.contains('is-ongoing')) item.classList.add('snapshot-rgb');
          });
        },
      }).then((canvas) => {
        if (generation !== snapshotGeneration.current || activePageRef.current !== page || tab.hidden) return;
        snapshotCache.current[page] = { canvas, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, rgbEdges };
      }).catch((error: unknown) => {
        console.error(`Unable to render the ${page} tab snapshot.`, error);
      }).finally(() => {
        captureInFlight.current = false;
        if (capturePending.current) {
          capturePending.current = false;
          scheduleSnapshotRef.current(activePageRef.current);
        }
      });
    }, 350);
  }, []);
  scheduleSnapshotRef.current = scheduleSnapshot;

  useEffect(() => {
    if (!PARTICLE_SNAPSHOTS_ENABLED) return;
    const page = activePage;
    const tab = tabRefs.current[page];
    if (!tab) return;

    const schedule = () => scheduleSnapshot(page);
    const observer = new MutationObserver((records) => {
      if (records.some((record) => {
        const target = record.target instanceof Element ? record.target : record.target.parentElement;
        if (target?.closest('.EventArea.has-detail')) return false;
        if (record.type !== 'attributes' || record.attributeName !== 'style') return true;
        return !target?.closest('.EventArea.is-detail-moving');
      })) schedule();
    });
    observer.observe(tab, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] });
    const onScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.EventArea.has-detail')) return;
      if (target instanceof Element && target.closest('.EventArea.is-detail-moving')) return;
      schedule();
    };
    tab.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      observer.disconnect();
      tab.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', schedule);
      window.clearTimeout(snapshotTimer.current);
      snapshotGeneration.current += 1;
    };
  }, [activePage, locale, scheduleSnapshot]);

  const navigate = (nextPage: PageId) => {
    if (runtime.isSuspended() || nextPage === activePageRef.current) return;
    if (!PARTICLE_SNAPSHOTS_ENABLED) {
      window.clearTimeout(snapshotTimer.current);
      snapshotGeneration.current += 1;
      transitionGeneration.current += 1;
      setCapturingPage(null);
      setOutgoingPage(null);
      activePageRef.current = nextPage;
      setActivePage(nextPage);
      return;
    }
    const currentPage = activePageRef.current;
    const currentTab = tabRefs.current[currentPage];
    const transitionId = ++transitionGeneration.current;
    const capture = currentTab ? capturePageSnapshot(currentTab) : null;
    window.clearTimeout(snapshotTimer.current);
    snapshotGeneration.current += 1;
    setOutgoingPage(snapshotCache.current[currentPage] ?? null);
    setCapturingPage(currentPage);
    activePageRef.current = nextPage;
    setActivePage(nextPage);
    void capture?.then((snapshot) => {
      snapshotCache.current[currentPage] = snapshot;
      if (transitionGeneration.current !== transitionId || activePageRef.current !== nextPage) return;
      setCapturingPage(null);
      setOutgoingPage(snapshot);
    }).catch((error: unknown) => {
      console.error(`Unable to capture the ${currentPage} tab before transition.`, error);
      if (transitionGeneration.current === transitionId) setCapturingPage(null);
    });
  };

  const title = pageTitles[activePage][locale];

  return (
    <>
      <FSBGLayer />
      <ContentLayer>
        <div className="page-shell">
          <TopNav activePage={activePage} locale={locale} onNavigate={navigate} onLocaleChange={setLocale} />
          <div className="section-heading" key={`title-${activePage}-${locale}`}>
            <div className="section-heading-label" data-text={title}>{title}</div>
          </div>
          <main className="TopicContainer" aria-live="polite">
            {pageIds.map((page) => (
              <section
                key={page}
                ref={(node) => { if (node) tabRefs.current[page] = node; else delete tabRefs.current[page]; }}
                className={`TopicTab ${tabClasses[page]}${activePage === page && outgoingPage ? ' is-transitioning' : ''}${capturingPage === page ? ' is-capturing' : ''}`}
                aria-label={pageTitles[page][locale]}
                hidden={activePage !== page && capturingPage !== page}
              >
                {activePage === page || capturingPage === page ? renderPage(page, locale) : null}
              </section>
            ))}
          </main>
          {PARTICLE_SNAPSHOTS_ENABLED && outgoingPage && <ParticleDissolve snapshot={outgoingPage} duration={pageTransitionDuration} onComplete={finishTransition} />}
          <GlobalPlayer locale={locale} />
        </div>
      </ContentLayer>
    </>
  );
}
