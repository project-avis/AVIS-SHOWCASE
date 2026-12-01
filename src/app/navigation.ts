import type { Locale, PageId } from './types';

export type NavTab = {
  id: PageId;
  icon: string;
  label: Record<Locale, string>;
};

/** 控制顶部导航显示的 tab 及顺序：增删或调整此数组即可。 */
export const navTabs: NavTab[] = [
  { id: 'home', icon: 'home', label: { en: 'Home', zh: '首页' } },
  // { id: 'band', icon: 'music', label: { en: 'Album', zh: '专辑' } },
  { id: 'event', icon: 'calendar', label: { en: 'Event', zh: '活动' } },
  { id: 'about', icon: 'info', label: { en: 'Project', zh: '企划' } },
];

/** 右侧工具按钮的提示文案（同时用作 aria-label 与 hover title）。 */
export const navUtilityLabels = {
  like: { en: 'Like', zh: '喜欢' },
  language: { en: 'Switch Language', zh: '切换语言' },
} satisfies Record<string, Record<Locale, string>>;
