import type { Locale } from '../../app/types';

export type ProjectText = Record<Locale, string>;

export type ProjectMedia = {
  type: 'image' | 'video';
  src: string;
  caption: ProjectText;
};

export type ProjectQr = {
  src: string;
  icon: string;
  url: string;
  alt: ProjectText;
};

export type Project = {
  id: string;
  title: ProjectText;
  logo: string;
  logoScale: number;
  bookshelf: ProjectMedia[];
  qr: ProjectQr[];
};

export type ProjectMotionSettings = {
  durationMs: number;
  staggerMs: number;
  enterDelayMs: number;
  distanceRatio: number;
  easing: string;
};

export type ProjectConfig = {
  contact: ProjectText;
  qrHint: ProjectText;
  projects: Project[];
};
