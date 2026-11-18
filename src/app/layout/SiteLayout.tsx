import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import html2canvas from 'html2canvas';
import { GlobalPlayer } from '../../features/player/components/GlobalPlayer';
import { ParticleDissolve } from '../components/ParticleDissolve';
import type { PageSnapshot } from '../components/ParticleDissolve';
import { TopNav } from '../components/TopNav';
import type { Locale, PageId } from '../types';
import { useRuntimeController } from '../runtime/RuntimeContext';

type SiteLayoutProps = { renderPage: (page: PageId, locale: Locale) => ReactNode };

const pageTitles: Record<PageId, Record<Locale, string>> = {
  home: { en: '', zh: '' },
  band: { en: 'BAND', zh: '樂隊' },
  event: { en: 'EVENT', zh: '日程 & 活動' },
  about: { en: 'ABOUT', zh: '企劃介紹' },
};

const pageTransitionDuration = 1050;

export function SiteLayout({ renderPage }: SiteLayoutProps) {
  const runtime = useRuntimeController();
  const [activePage, setActivePage] = useState<PageId>('home');
  const [locale, setLocale] = useState<Locale>('en');
  const [outgoingPage, setOutgoingPage] = useState<PageSnapshot | null>(null);
  const contentRef = useRef<HTMLElement>(null);
  const activePageRef = useRef<PageId>('home');
  const capturing = useRef(false);
  const navigationRef = useRef<AbortController | null>(null);
  const finishTransition = useCallback(() => setOutgoingPage(null), []);

  useEffect(() => () => {
    navigationRef.current?.abort();
  }, []);

  const navigate = async (nextPage: PageId) => {
    if (runtime.isSuspended() || nextPage === activePageRef.current || capturing.current) return;
    const content = contentRef.current;
    const navigation = new AbortController();
    navigationRef.current = navigation;
    capturing.current = true;
    try {
      let snapshot: PageSnapshot | null = null;
      if (content) {
        const rect = content.getBoundingClientRect();
        const canvas = await html2canvas(content, {
          backgroundColor: null,
          logging: false,
          scale: Math.min(window.devicePixelRatio || 1, 1.5),
          useCORS: true,
          windowWidth: window.innerWidth,
          windowHeight: window.innerHeight,
        });
        snapshot = { canvas, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } };
      }
      if (navigation.signal.aborted) return;
      setOutgoingPage(snapshot);
      activePageRef.current = nextPage;
      setActivePage(nextPage);
    } catch {
      if (navigation.signal.aborted) return;
      setOutgoingPage(null);
      activePageRef.current = nextPage;
      setActivePage(nextPage);
    } finally {
      capturing.current = false;
    }
  };

  const title = pageTitles[activePage][locale];

  return (
    <div className="page-shell">
      <TopNav activePage={activePage} locale={locale} onNavigate={navigate} onLocaleChange={setLocale} />
      <div className="section-heading" key={`title-${activePage}-${locale}`}>
        <h2 data-text={title}>{title}</h2>
      </div>
      <main className="page-stage" aria-live="polite">
        {outgoingPage && <ParticleDissolve snapshot={outgoingPage} duration={pageTransitionDuration} onComplete={finishTransition} />}
        <section className={`page-layer page-enter${outgoingPage ? ' is-transitioning' : ''}`} key={activePage} ref={contentRef} aria-label={title}>
          {renderPage(activePage, locale)}
        </section>
      </main>
      <GlobalPlayer locale={locale} />
    </div>
  );
}
