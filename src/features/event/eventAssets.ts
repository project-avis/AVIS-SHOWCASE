import type { EventDetailMedia } from './types';

const eventAssets = import.meta.glob<string>('./data/events/**/*.{png,PNG,jpg,JPG,jpeg,JPEG,webp,WEBP,avif,AVIF,gif,GIF}', {
  eager: true,
  query: '?url',
  import: 'default',
});
const assetByPath: Record<string, string> = {};
const assetPaths: string[] = [];
const posterByEventId: Record<string, string> = {};
const eventFolders = new Set<string>();
for (const [path, url] of Object.entries(eventAssets).sort(([left], [right]) => left.localeCompare(right, 'en', { sensitivity: 'base' }) || left.localeCompare(right))) {
  const match = /^\.\/data\/events\/([^/]+)\/(.+)$/.exec(path);
  if (!match) continue;
  const [, id, file] = match;
  assetByPath[`${id}/${file}`] = url;
  assetPaths.push(`${id}/${file}`);
  eventFolders.add(id);
  if (/^poster\/[^/]+$/.test(file)) posterByEventId[id] ??= url;
}

function basePath(value: string) {
  return value.startsWith('/') ? `${import.meta.env.BASE_URL}${value.slice(1)}` : value;
}

export function eventHasAssets(eventId: string) {
  return eventFolders.has(eventId);
}

export function resolveEventAsset(eventId: string, src?: string) {
  const configured = src?.trim();
  if (!configured) return undefined;
  if (/^(?:https?:|data:|blob:|\/\/)/i.test(configured)) return configured;
  const normalized = configured.replaceAll('\\', '/');
  const markerIndex = normalized.lastIndexOf('events/');
  const relative = markerIndex >= 0 ? normalized.slice(markerIndex + 'events/'.length) : normalized.replace(/^\.?\/+/, '');
  const key = (relative.startsWith(`${eventId}/`) ? relative : `${eventId}/${relative}`).replace(/\/+/g, '/').replace(/\/+$/, '');
  const exact = assetByPath[key];
  if (exact) return exact;
  const folder = `${key}/`;
  for (const path of assetPaths) {
    if (path.startsWith(folder)) return assetByPath[path];
  }
  return undefined;
}

export function resolveEventBackground(event: { id: string | number; bg?: string }) {
  const configured = event.bg?.trim();
  if (!configured) return posterByEventId[String(event.id)];
  if (/^(?:https?:|data:|blob:|\/\/)/i.test(configured)) return configured;
  return resolveEventAsset(String(event.id), configured) ?? basePath(configured);
}

export function resolveDetailMedia(media: EventDetailMedia | undefined, eventId: string) {
  if (!media) return undefined;
  return resolveEventAsset(eventId, media.src ?? (media.type === 'poster' ? '/poster' : undefined));
}
