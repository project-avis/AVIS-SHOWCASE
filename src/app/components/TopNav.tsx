import { useState } from 'react';
import type { ReactNode } from 'react';
import type { Locale, PageId } from '../types';

type TopNavProps = {
  activePage: PageId;
  locale: Locale;
  onNavigate: (page: PageId) => void;
  onLocaleChange: (locale: Locale) => void;
};

const pages: { id: PageId; icon: string; label: Record<Locale, string> }[] = [
  { id: 'home', icon: 'home', label: { en: 'Home', zh: '首页' } },
  { id: 'band', icon: 'music', label: { en: 'Band', zh: '乐队' } },
  { id: 'event', icon: 'calendar', label: { en: 'Event', zh: '活动' } },
  { id: 'about', icon: 'info', label: { en: 'About', zh: '关于' } },
];

function Icon({ name, filled = false }: { name: string; filled?: boolean }) {
  const paths: Record<string, ReactNode> = {
    home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
    music: <><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
    heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />,
  };

  return <svg aria-hidden="true" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

export function TopNav({ activePage, locale, onNavigate, onLocaleChange }: TopNavProps) {
  const [liked, setLiked] = useState(false);

  return (
    <header className="topbar">
      <span className="brand-spacer" aria-hidden="true" />
      <nav className="page-nav" aria-label={locale === 'en' ? 'Main navigation' : '主导航'}>
        {pages.map(({ id, icon, label }) => (
          <button
            className={`nav-item${activePage === id ? ' is-active' : ''}`}
            key={id}
            type="button"
            aria-current={activePage === id ? 'page' : undefined}
            aria-label={label[locale]}
            title={label[locale]}
            onClick={() => onNavigate(id)}
          >
            <Icon name={icon} />
          </button>
        ))}
      </nav>
      <div className="nav-actions">
        <button className={`utility-button${liked ? ' is-liked' : ''}`} type="button" aria-label={locale === 'en' ? 'Like AVIS' : '点赞 AVIS'} aria-pressed={liked} onClick={() => setLiked((value) => !value)}>
          <Icon name="heart" filled={liked} />
        </button>
        <button className="utility-button language-button" type="button" aria-label={locale === 'en' ? 'Switch language to Chinese' : '切換語言為英文'} onClick={() => onLocaleChange(locale === 'en' ? 'zh' : 'en')}>
          <span aria-hidden="true">{locale === 'en' ? '🇬🇧' : '🇨🇳'}</span>
        </button>
      </div>
    </header>
  );
}
