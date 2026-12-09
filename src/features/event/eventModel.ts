import type { EventArea, EventDetailConfig, EventDetailInfo, EventRecord, EventStatus } from './types';

export type ListedEvent = Omit<EventRecord, 'details'> & {
  key: string;
  startsAt: number;
  endsAt: number;
  displayDate: string;
  details: EventDetailInfo[];
};
export type ListedArea = Omit<EventArea, 'events'> & { events: ListedEvent[] };
export const EVENT_ONGOING_WINDOW_MS = 7 * 86_400_000;
const dateFormatter = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
const formattedDates = new Map<string, string>();

export function parseEventDate(value: string) {
  const match = /^(?:\((?:UTC|UTF)([+-]\d{1,2}(?::\d{2})?)\))?(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Invalid event date: ${value}`);
  const [, zone, year, month, day] = match;
  const date = `${year}-${month}-${day}`;
  if (!zone) {
    const start = new Date(Number(year), Number(month) - 1, Number(day));
    const end = new Date(Number(year), Number(month) - 1, Number(day) + 1);
    return { startsAt: start.getTime(), endsAt: end.getTime(), displayDate: date };
  }
  const [hours, minutes = '0'] = zone.slice(1).split(':');
  const offset = (Number(hours) * 60 + Number(minutes)) * (zone[0] === '-' ? -1 : 1);
  const startsAt = Date.UTC(Number(year), Number(month) - 1, Number(day)) - offset * 60_000;
  return { startsAt, endsAt: startsAt + 86_400_000, displayDate: date };
}

function normalizeDetails(config: EventDetailConfig | undefined): EventDetailInfo[] {
  if (!config) return [];
  return (Array.isArray(config) ? config : [config]).filter((info): info is EventDetailInfo => Boolean(info) && typeof info === 'object');
}

export function listAreas(areas: EventArea[]): ListedArea[] {
  return areas.map((area) => {
    const occurrences = new Map<string, number>();
    return {
      ...area,
      events: area.events.map((event) => {
        const identity = String(event.id);
        const occurrence = occurrences.get(identity) ?? 0;
        occurrences.set(identity, occurrence + 1);
        return {
          ...event,
          details: normalizeDetails(event.details),
          tags: event.tags ? [...new Set(event.tags)] : undefined,
          key: JSON.stringify([area.id, identity, occurrence]),
          ...parseEventDate(event.date),
        };
      }).sort((a, b) => a.startsAt - b.startsAt),
    };
  });
}

export function statusFor(event: Pick<ListedEvent, 'startsAt' | 'endsAt'>, now: number): EventStatus {
  return now >= event.endsAt ? 'past' : now >= event.startsAt - EVENT_ONGOING_WINDOW_MS ? 'ongoing' : 'upcoming';
}

export function formatDate(date: string) {
  const cached = formattedDates.get(date);
  if (cached) return cached;
  const day = Number(date.slice(8));
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[day % 10] ?? 'th';
  const month = dateFormatter.format(new Date(`${date}T12:00:00Z`));
  const formatted = `${month} ${day}${suffix}`;
  formattedDates.set(date, formatted);
  return formatted;
}

