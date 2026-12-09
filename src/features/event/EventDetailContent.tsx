import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Locale } from '../../app/types';
import { eventHasAssets, resolveDetailMedia } from './eventAssets';
import { EventLightbox } from './EventLightbox';
import { cssDuration, cssNumber } from './eventMotion';
import type { ListedEvent } from './eventModel';
import type { EventDetailInfo, EventDetailMedia } from './types';

type Entry = { info: EventDetailInfo; event: ListedEvent; token: number };
type Stage = { eventKey: string; index: number; motion: 'fall' | 'fade'; current: Entry; outgoing: Entry | null; version: number };

let entrySequence = 0;
const entryFor = (event: ListedEvent, info: EventDetailInfo): Entry => ({ info, event, token: ++entrySequence });
const infosFor = (event: ListedEvent) => {
  if (!eventHasAssets(String(event.id))) return [];
  return event.details.filter((info) => Boolean(info.media || info.text || info.link));
};

function DetailMedia({ media, eventId, alt, openLabel, onOpen }: {
  media: EventDetailMedia;
  eventId: string;
  alt: string;
  openLabel: string;
  onOpen: (src: string) => void;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const applyRef = useRef<() => void>(() => undefined);
  const src = resolveDetailMedia(media, eventId);

  useLayoutEffect(() => {
    const button = buttonRef.current;
    const image = imageRef.current;
    const stage = button?.parentElement;
    if (!button || !image || !stage || !src) return;
    let disposed = false;
    const apply = () => {
      if (disposed) return;
      const boxWidth = stage.clientWidth;
      const boxHeight = stage.clientHeight;
      const ratio = image.naturalWidth / image.naturalHeight;
      if (!(ratio > 0) || boxWidth <= 0 || boxHeight <= 0) return;
      let width = boxWidth;
      let height = boxWidth / ratio;
      if (height > boxHeight) {
        height = boxHeight;
        width = boxHeight * ratio;
      }
      const centerX = cssNumber(stage, '--event-detail-media-center-x') / 100;
      const centerY = cssNumber(stage, '--event-detail-media-center-y') / 100;
      button.style.left = `${Math.max(0, Math.min(boxWidth - width, boxWidth * centerX - width / 2))}px`;
      button.style.top = `${Math.max(0, Math.min(boxHeight - height, boxHeight * centerY - height / 2))}px`;
      button.style.width = `${width}px`;
      button.style.height = `${height}px`;
      button.style.opacity = '1';
    };
    applyRef.current = apply;
    const observer = new ResizeObserver(apply);
    observer.observe(stage);
    if (image.complete) apply();
    return () => {
      disposed = true;
      observer.disconnect();
      applyRef.current = () => undefined;
    };
  }, [src]);

  if (!src) return null;
  return <button ref={buttonRef} type="button" className="EventDetailMedia" aria-label={openLabel} onClick={() => onOpen(src)}>
    <img ref={imageRef} src={src} alt={alt} draggable={false} decoding="async" onLoad={() => applyRef.current()} />
  </button>;
}

export const EventDetailContent = memo(function EventDetailContent({ event, locale }: { event: ListedEvent; locale: Locale }) {
  const infos = infosFor(event);
  const [entry, setEntry] = useState<Stage | null>(() => infos[0]
    ? { eventKey: event.key, index: 0, motion: 'fall', current: entryFor(event, infos[0]), outgoing: null, version: 0 }
    : null);
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);
  const currentRef = useRef<HTMLDivElement>(null);
  const outgoingRef = useRef<HTMLDivElement>(null);

  if (entry === null) {
    if (infos[0]) setEntry({ eventKey: event.key, index: 0, motion: 'fall', current: entryFor(event, infos[0]), outgoing: null, version: 0 });
  } else if (entry.eventKey !== event.key) {
    setEntry(infos[0]
      ? { eventKey: event.key, index: 0, motion: 'fall', current: entryFor(event, infos[0]), outgoing: entry.current, version: entry.version + 1 }
      : null);
  }

  const version = entry?.version;
  // 仅以 version 作为切换标识，清除 outgoing 不应重播动画。
  useLayoutEffect(() => {
    if (!entry) return;
    const current = currentRef.current;
    if (!current) return;
    const outgoing = outgoingRef.current;
    const animations: Animation[] = [];
    const animate = (element: Element, frames: Keyframe[], durationName: string, easeName: string) => {
      const duration = cssDuration(element, durationName);
      if (!duration) return;
      const easing = getComputedStyle(element).getPropertyValue(easeName).trim();
      animations.push(element.animate(frames, { duration, easing, fill: 'both' }));
    };

    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (entry.motion === 'fall') {
        const enterDistance = cssNumber(current, '--event-detail-info-enter-distance');
        animate(current, [
          { transform: `translateY(${-enterDistance}px)`, opacity: 0 },
          { transform: 'translateY(0)', opacity: 1 },
        ], '--event-detail-info-enter-duration', '--event-detail-info-enter-ease');
        if (outgoing) {
          const exitDistance = cssNumber(current, '--event-detail-info-exit-distance');
          animate(outgoing, [
            { transform: 'translateY(0)', opacity: 1 },
            { transform: `translateY(${exitDistance}px)`, opacity: 0 },
          ], '--event-detail-info-exit-duration', '--event-detail-info-exit-ease');
        }
      } else {
        animate(current, [{ opacity: 0 }, { opacity: 1 }], '--event-detail-info-fade-duration', '--event-detail-info-fade-ease');
        if (outgoing) animate(outgoing, [{ opacity: 1 }, { opacity: 0 }], '--event-detail-info-fade-duration', '--event-detail-info-fade-ease');
      }
    }

    const settle = () => setEntry((previous) => previous && previous.version === version && previous.outgoing ? { ...previous, outgoing: null } : previous);
    if (animations.length === 0) {
      settle();
      return;
    }
    let remaining = animations.length;
    for (const animation of animations) {
      animation.onfinish = () => {
        remaining -= 1;
        if (remaining > 0) return;
        animations.forEach((item) => item.cancel());
        settle();
      };
    }
    return () => {
      animations.forEach((animation) => animation.cancel());
    };
  }, [version]);

  const step = (offset: number) => {
    setEntry((previous) => {
      if (!previous || infos.length < 2) return previous;
      const index = (previous.index + offset + infos.length) % infos.length;
      return { ...previous, index, motion: 'fade', current: entryFor(event, infos[index]), outgoing: previous.current, version: previous.version + 1 };
    });
  };

  if (!entry) return null;

  const layer = (item: Entry, role: 'current' | 'outgoing') => {
    const text = item.info.text;
    const content = text?.content[locale]?.trim();
    const link = item.info.link;
    const linkLabel = link?.label[locale]?.trim();
    return <div
      key={`${role}-${item.token}`}
      ref={role === 'current' ? currentRef : outgoingRef}
      className={`EventDetailInfo is-${role}`}
      aria-hidden={role === 'outgoing'}
      inert={role === 'outgoing'}
    >
      {item.info.media && <DetailMedia
        media={item.info.media}
        eventId={String(item.event.id)}
        alt={item.event.location[locale]}
        openLabel={locale === 'zh' ? '查看大图' : 'View image'}
        onOpen={(src) => setLightbox({ src, alt: item.event.location[locale] })}
      />}
      {text && content && <p
        className="EventDetailText"
        style={{
          '--event-detail-text-y': `${Math.max(0, Math.min(1, text.y)) * 100}%`,
          '--event-detail-text-width': `${Math.max(.1, Math.min(1, text.width)) * 100}%`,
        } as CSSProperties}
      >{content}</p>}
      {link && linkLabel && <a className="EventDetailLink" href={link.url} target="_blank" rel="noopener noreferrer">
        <span>{linkLabel}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8" /></svg>
      </a>}
    </div>;
  };

  return <>
    <div className="EventDetailInfoStage">
      {entry.outgoing && layer(entry.outgoing, 'outgoing')}
      {layer(entry.current, 'current')}
    </div>
    {infos.length > 1 && <>
      <button type="button" className="EventDetailArrow" data-direction="previous" aria-label={locale === 'zh' ? '上一則' : 'Previous'} onClick={() => step(-1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7" /></svg>
      </button>
      <button type="button" className="EventDetailArrow" data-direction="next" aria-label={locale === 'zh' ? '下一則' : 'Next'} onClick={() => step(1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
      </button>
    </>}
    {lightbox && <EventLightbox src={lightbox.src} alt={lightbox.alt} locale={locale} onClose={() => setLightbox(null)} />}
    </>;
});
