import type { Locale } from '../../app/types';

export type ProjectText = Record<Locale, string>;

export type ShelfItemType = 'CD' | 'DVD' | 'Book' | 'Cartridge';

export type BookshelfItem = {
  fileType: 'image' | 'video';
  src: string;
  cover?: string;
  itemType?: ShelfItemType;
  title: ProjectText;
  caption?: ProjectText;
};

export type Bookshelf = {
  itemTypes: Partial<Record<ShelfItemType, number>>;
  fonts?: string[];
  items: BookshelfItem[];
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
  bookshelf: Bookshelf;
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

export type ShelfBoxDimensions = {
  aspectMin: number;
  aspectMax: number;
  heightMin: number;
  heightMax: number;
  widthMin: number;
  widthMax: number;
  depthMin: number;
  depthMax: number;
};
