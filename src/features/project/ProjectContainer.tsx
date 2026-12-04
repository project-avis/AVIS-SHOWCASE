import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Locale } from '../../app/types';
import { useRuntimeController } from '../../app/runtime/RuntimeContext';
import { animateProjectObjects } from './projectMotion';
import { prepareProjectImages, projectConfig, readProjectMotionSettings } from './projectModel';
import { ProjectQrRegion } from './ProjectQrRegion';
import ornamentLine from './image/OrnamentalLine.png';
import styles from './ProjectContainer.module.css';
import type { Project, ProjectMotionSettings } from './types';

const ornamentStyle = { maskImage: `url("${ornamentLine}")` };
const BookshelfEffect = lazy(() => import('./BookshelfEffect').then((module) => ({ default: module.BookshelfEffect })));

type ProjectLayerProps = { project: Project; locale: Locale; layer: 'outgoing' | 'incoming' };

function ProjectLayer({ project, locale, layer }: ProjectLayerProps) {
  let order = 0;
  const nextOrder = () => order++;
  const leftOrnamentOrder = nextOrder();
  const logoOrder = nextOrder();
  const titleOrder = nextOrder();
  const rightOrnamentOrder = nextOrder();
  const qrOrders = project.qr.map(() => nextOrder());
  return (
    <div className={styles.projectLayer} data-motion-layer={layer} aria-hidden={layer === 'outgoing' ? true : undefined} inert={layer === 'outgoing' ? true : undefined}>
      <header className={styles.titleRegion}>
        <span className={`${styles.ornament} ${styles.leftOrnament}`} style={ornamentStyle} aria-hidden="true" data-project-object data-motion-order={leftOrnamentOrder} />
        <div className={styles.titleCenter}>
          <div className={styles.logo} style={{ '--project-logo-scale': project.logoScale } as CSSProperties} data-project-object data-motion-order={logoOrder}>
            <img src={project.logo} alt="" draggable="false" />
          </div>
          <h1 className={styles.title} data-project-object data-motion-order={titleOrder}>{project.title[locale]}</h1>
        </div>
        <span className={`${styles.ornament} ${styles.rightOrnament}`} style={ornamentStyle} aria-hidden="true" data-project-object data-motion-order={rightOrnamentOrder} />
      </header>
      <Suspense fallback={<main className={styles.bookshelfEffectContainer} />}>
        <BookshelfEffect bookshelf={project.bookshelf} locale={locale} />
      </Suspense>
      <ProjectQrRegion project={project} orders={qrOrders} locale={locale} />
    </div>
  );
}

export function ProjectContainer({ locale }: { locale: Locale }) {
  const runtime = useRuntimeController();
  const [activeIndex, setActiveIndex] = useState(0);
  const [transition, setTransition] = useState<{ from: number; to: number; direction: -1 | 1; motion: ProjectMotionSettings } | null>(null);
  const [motionEnabled, setMotionEnabled] = useState(false);
  const [isCompact, setIsCompact] = useState(() => {
    const breakpoint = getComputedStyle(document.documentElement).getPropertyValue('--project-compact-breakpoint').trim();
    return matchMedia(`(max-width: ${breakpoint})`).matches;
  });
  const animationHost = useRef<HTMLDivElement>(null);
  const animationCleanup = useRef<(() => void) | null>(null);
  const projects = projectConfig.projects;
  const activeProject = projects[activeIndex];

  useEffect(() => {
    const frame = requestAnimationFrame(() => setMotionEnabled(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const breakpoint = getComputedStyle(document.documentElement).getPropertyValue('--project-compact-breakpoint').trim();
    const media = matchMedia(`(max-width: ${breakpoint})`);
    const update = () => setIsCompact(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => () => animationCleanup.current?.(), []);

  useEffect(() => {
    if (!transition || !animationHost.current) return;
    let cancelled = false;
    animationCleanup.current?.();
    animationCleanup.current = null;
    void Promise.all([
      prepareProjectImages(projects[transition.from]),
      prepareProjectImages(projects[transition.to]),
    ]).then(() => {
      if (cancelled || !animationHost.current) return;
      animationHost.current.classList.remove(styles.isPreparing);
      animationCleanup.current = animateProjectObjects(
        animationHost.current,
        transition.direction,
        transition.motion,
        runtime,
        () => {
          animationCleanup.current = null;
          setActiveIndex(transition.to);
          setTransition(null);
        },
      );
    });
    return () => { cancelled = true; };
  }, [projects, runtime, transition]);

  const changeProject = useCallback((direction: -1 | 1) => {
    if (transition || projects.length < 2) return;
    const to = (activeIndex + direction + projects.length) % projects.length;
    const motion = readProjectMotionSettings();
    if (motionEnabled && !matchMedia('(prefers-reduced-motion: reduce)').matches && motion.durationMs > 0) {
      setTransition({ from: activeIndex, to, direction, motion });
      return;
    }
    setActiveIndex(to);
  }, [activeIndex, motionEnabled, projects.length, transition]);

  const handleKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      changeProject(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      changeProject(1);
    }
  }, [changeProject]);

  if (!activeProject) return null;
  const current = transition ? projects[transition.from] : activeProject;
  const next = transition ? projects[transition.to] : null;
  return (
    <div className={`${styles.projectContainer}${isCompact ? ` ${styles.compact}` : ''}`} onKeyDown={handleKeyDown}>
      <div className={`${styles.projectViewport}${transition ? ` ${styles.isPreparing}` : ''}`} ref={animationHost}>
        {transition && next ? (
          <>
            <ProjectLayer key={`out-${current.id}`} project={current} locale={locale} layer="outgoing" />
            <ProjectLayer key={`in-${next.id}`} project={next} locale={locale} layer="incoming" />
          </>
        ) : <ProjectLayer key={activeProject.id} project={activeProject} locale={locale} layer="incoming" />}
      </div>
      {projects.length > 1 && <>
        <button className={`${styles.arrow} ${styles.arrowLeft}`} type="button" aria-label={locale === 'en' ? 'Previous project' : '上一个企划'} disabled={Boolean(transition)} onClick={() => changeProject(-1)}>
          <svg aria-hidden="true" viewBox="0 0 32 48"><path d="M25 5 8 24l17 19" /></svg>
        </button>
        <button className={`${styles.arrow} ${styles.arrowRight}`} type="button" aria-label={locale === 'en' ? 'Next project' : '下一个企划'} disabled={Boolean(transition)} onClick={() => changeProject(1)}>
          <svg aria-hidden="true" viewBox="0 0 32 48"><path d="m7 5 17 19L7 43" /></svg>
        </button>
      </>}
    </div>
  );
}
