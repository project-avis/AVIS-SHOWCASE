import { useState } from 'react';
import type { ReactNode } from 'react';
import { navTabs, navUtilityLabels } from '../navigation';
import type { Locale, PageId } from '../types';

type TopNavProps = {
  activePage: PageId;
  locale: Locale;
  onNavigate: (page: PageId) => void;
  onLocaleChange: (locale: Locale) => void;
};

const LIKED_COOKIE = 'avis-liked';
// 临时隐藏右上角 Like 按钮。
const SHOW_LIKE_BUTTON = false;

const readLiked = () => document.cookie.split(';').some((entry) => entry.trim() === `${LIKED_COOKIE}=1`);

const writeLiked = (liked: boolean) => {
  document.cookie = `${LIKED_COOKIE}=${liked ? 1 : 0}; Path=/; Max-Age=31536000; SameSite=Lax`;
};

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
  const [liked, setLiked] = useState(readLiked);

  const toggleLiked = () => {
    const next = !liked;
    setLiked(next);
    writeLiked(next);
  };

  return (
    <header className="topbar">
      <span className="brand-spacer" aria-hidden="true" />
      <nav className="page-nav" aria-label={locale === 'en' ? 'Main navigation' : '主导航'}>
        {navTabs.map(({ id, icon, label }) => (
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
        {SHOW_LIKE_BUTTON && <button className={`utility-button${liked ? ' is-liked' : ''}`} type="button" aria-label={navUtilityLabels.like[locale]} title={navUtilityLabels.like[locale]} aria-pressed={liked} onClick={toggleLiked}>
          <Icon name="heart" filled={liked} />
        </button>}
        <button className="utility-button language-button" type="button" aria-label={navUtilityLabels.language[locale]} title={navUtilityLabels.language[locale]} onClick={() => onLocaleChange(locale === 'en' ? 'zh' : 'en')}>
          <span aria-hidden="true">{locale === 'en' ? '🇬🇧' : '🇨🇳'}</span>
        </button>
      </div>
    </header>
  );
}
