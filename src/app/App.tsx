import { SiteLayout } from './layout/SiteLayout';
import { OrientationBoundary } from './runtime/OrientationBoundary';
import type { Locale, PageId } from './types';
import { EventTab } from '../features/event/EventTab';
import { ProjectContainer } from '../features/project/ProjectContainer';

const pageContent: Record<Exclude<PageId, 'event' | 'about'>, Record<Locale, string>> = {
  home: { en: 'A QUIET PLACE FOR LOUD IDEAS.A QUIET PLACE FOR LOUD IDEAS.A QUIET PLACE FOR LOUD IDEAS.A QUIET PLACE FOR LOUD IDEAS.A QUIET PLACE FOR LOUD IDEAS.', zh: '讓聲音與想法自然生長。' },
  band: { en: 'SOUND, MEMORY, MOTION.', zh: '聲音、記憶與流動。' },
};

function renderPage(page: PageId, locale: Locale) {
  if (page === 'event') return <EventTab locale={locale} />;
  if (page === 'about') return <ProjectContainer locale={locale} />;
  return <h1>{pageContent[page][locale]}</h1>;
}

export default function App() {
  return (
    <OrientationBoundary>
      <SiteLayout renderPage={renderPage} />
    </OrientationBoundary>
  );
}
