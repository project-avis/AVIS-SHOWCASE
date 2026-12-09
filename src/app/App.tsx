import { SiteLayout } from './layout/SiteLayout';
import type { Locale, PageId } from './types';
import { EventTab } from '../features/event/EventTab';
import { ProjectContainer } from '../features/project/ProjectContainer';

const pageContent: Record<Exclude<PageId, 'event' | 'about'>, Record<Locale, string>> = {
  home: { en: 'Ride The Afflatus', zh: '讓想法兀自生長' },
  band: { en: 'SOUND, MEMORY, MOTION.', zh: '聲音、記憶與流動。' },
};

function renderPage(page: PageId, locale: Locale) {
  if (page === 'event') return <EventTab locale={locale} />;
  if (page === 'about') return <ProjectContainer locale={locale} />;
  if (page === 'home') return <p className="HomeSlogan">{pageContent.home[locale]}</p>;
  return <h1>{pageContent[page][locale]}</h1>;
}

export default function App() {
  return <SiteLayout renderPage={renderPage} />;
}
