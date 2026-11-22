import type { Locale } from '../../app/types';
import type eventEnums from './data/event-enums.json';

export type BilingualText = Record<Locale, string>;
export type EventTagId = keyof typeof eventEnums.tags;
export type EventRecord = {
  id: string | number;
  date: string;
  location: BilingualText;
  bg?: string;
  bgoffset?: number;
  serial?: Partial<BilingualText>;
  tags?: EventTagId[];
  recordIcon?: string;
};
export type EventArea = { id: string; title: BilingualText; events: EventRecord[] };
export type EventConfig = { areas: EventArea[] };
export type EventStatus = keyof typeof eventEnums.statuses;
