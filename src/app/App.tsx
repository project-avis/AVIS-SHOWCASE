import { SiteLayout } from './layout/SiteLayout';
import { OrientationBoundary } from './runtime/OrientationBoundary';
import type { Locale, PageId } from './types';
import { EventTab } from '../features/event/EventTab';

const pageContent: Record<PageId, Record<Locale, string>> = {
  home: { en: 'A QUIET PLACE FOR LOUD IDEAS.A QUIET PLACE FOR LOUD IDEAS.A QUIET PLACE FOR LOUD IDEAS.A QUIET PLACE FOR LOUD IDEAS.A QUIET PLACE FOR LOUD IDEAS.', zh: '讓聲音與想法自然生長。' },
  band: { en: 'SOUND, MEMORY, MOTION.', zh: '聲音、記憶與流動。' },
  event: { en: 'LIVE SHOWS AND ENCOUNTERS.', zh: '現場演出與相遇。' },
  about: { en: 'AN INDEPENDENT CREATIVE PRACTICE.', zh: '一場獨立創作實驗。' },
};

export default function App() {
  return (
    <OrientationBoundary>
      <SiteLayout renderPage={(page, locale) => page === 'event' ? <EventTab locale={locale} /> : <h1>{pageContent[page][locale]}</h1>} />
    </OrientationBoundary>
  );
}
