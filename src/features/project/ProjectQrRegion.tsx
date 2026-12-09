import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import type { Locale } from '../../app/types';
import { EventLightbox } from '../event/EventLightbox';
import { ContactQrList } from './ContactQrList';
import { cssDuration } from './cssValue';
import { projectConfig } from './projectModel';
import type { Project } from './types';
import styles from './ProjectContainer.module.css';

type Phase = 'idle' | 'expanding' | 'collapsing';

const MOBILE_QUERY = '(max-width: 700px), (hover: none) and (pointer: coarse)';

function useMobileMode() {
  const [mobile, setMobile] = useState(() => matchMedia(MOBILE_QUERY).matches);
  useEffect(() => {
    const media = matchMedia(MOBILE_QUERY);
    const update = () => setMobile(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return mobile;
}

type ProjectQrRegionProps = {
  project: Project;
  locale: Locale;
  orders: number[];
};

const readTimings = (element: HTMLElement) => {
  const style = getComputedStyle(element);
  return {
    move: cssDuration(style, '--project-qr-collapse-move-duration'),
    fade: cssDuration(style, '--project-qr-collapse-fade-duration'),
    flip: cssDuration(style, '--project-qr-flip-duration'),
  };
};

export function ProjectQrRegion({ project, locale, orders }: ProjectQrRegionProps) {
  const [collapsed, setCollapsed] = useState(true);
  const [phase, setPhase] = useState<Phase>('idle');
  const [flipped, setFlipped] = useState<number | null>(null);
  const [activity, setActivity] = useState(0);
  const [preview, setPreview] = useState<{ src: string; alt: string } | null>(null);
  const mobile = useMobileMode();
  const region = useRef<HTMLDivElement>(null);
  const phaseTotal = useRef(0);

  const interactive = !mobile && phase === 'idle' && !collapsed;
  const highlighted = flipped !== null;

  const beginExpand = useCallback((index: number | null) => {
    const element = region.current;
    if (phase !== 'idle' || !collapsed || !element) return;
    const { move, fade, flip } = readTimings(element);
    setCollapsed(false);
    setPhase('expanding');
    setFlipped(index);
    phaseTotal.current = Math.max(move, fade, index === null ? 0 : flip);
  }, [collapsed, phase]);

  const beginCollapse = useCallback(() => {
    const element = region.current;
    if (phase !== 'idle' || collapsed || !element) return;
    const { move, fade, flip } = readTimings(element);
    const wasFlipped = flipped !== null;
    setCollapsed(true);
    setPhase('collapsing');
    setFlipped(null);
    phaseTotal.current = Math.max(move, fade, wasFlipped ? flip : 0);
  }, [collapsed, flipped, phase]);

  useEffect(() => {
    if (mobile) {
      setCollapsed(true);
      setPhase('idle');
      setFlipped(null);
      return;
    }
    const frame = requestAnimationFrame(() => beginExpand(null));
    return () => cancelAnimationFrame(frame);
  }, [mobile]);

  useEffect(() => {
    if (phase === 'idle') return;
    const id = window.setTimeout(() => setPhase('idle'), phaseTotal.current);
    return () => window.clearTimeout(id);
  }, [phase]);

  useEffect(() => {
    const element = region.current;
    if (!interactive || !element) return;
    const delay = cssDuration(
      getComputedStyle(element),
      highlighted ? '--project-qr-highlight-collapse-delay' : '--project-qr-auto-collapse-delay',
    );
    if (delay <= 0) return;
    let id = 0;
    const arm = () => {
      id = window.setTimeout(() => {
        if (element.matches(':hover')) {
          arm();
          return;
        }
        beginCollapse();
      }, delay);
    };
    arm();
    return () => window.clearTimeout(id);
  }, [activity, beginCollapse, highlighted, interactive]);

  const noteActivity = () => {
    if (interactive) setActivity((value) => value + 1);
  };

  const handleRegionClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const card = (event.target as Element).closest('[data-qr-index]');
    const value = card ? Number(card.getAttribute('data-qr-index')) : Number.NaN;
    if (mobile) {
      const item = Number.isInteger(value) ? project.qr[value] : undefined;
      if (item) setPreview({ src: item.src, alt: item.alt[locale] });
      return;
    }
    if (phase !== 'idle' || !collapsed) return;
    if (Number.isInteger(value)) beginExpand(value);
  };

  const handleContactClick = () => {
    if (mobile || phase !== 'idle') return;
    if (collapsed) {
      beginExpand(null);
      return;
    }
    beginCollapse();
  };

  return (
    <>
      <div
        ref={region}
        className={styles.qrRegion}
        data-collapsed={collapsed ? 'true' : undefined}
        data-interactive={interactive ? 'true' : undefined}
        data-mobile={mobile ? 'true' : undefined}
        onClick={handleRegionClick}
        onPointerEnter={noteActivity}
        onPointerDown={noteActivity}
      >
        <ContactQrList
          items={project.qr}
          orders={orders}
          locale={locale}
          hint={projectConfig.qrHint[locale]}
          collapsed={collapsed}
          interactive={interactive}
          flipped={flipped}
          onFlip={setFlipped}
        />
        <div className={styles.contact} aria-label={projectConfig.contact[locale]} onClick={handleContactClick}>
          {projectConfig.contact[locale]}
        </div>
      </div>
      {preview && (
        <EventLightbox
          src={preview.src}
          alt={preview.alt}
          locale={locale}
          onClose={() => setPreview(null)}
        />
      )}
    </>
  );
}
