import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Locale } from '../../app/types';
import { cssDuration } from './eventMotion';

type Props = { src: string; alt: string; locale: Locale; onClose: () => void };

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function EventLightbox({ src, alt, locale, onClose }: Props) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closing = useRef(false);
  const closeAction = useRef<() => void>(() => undefined);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    const overlay = overlayRef.current;
    const image = imageRef.current;
    if (!overlay || !image || reducedMotion()) {
      onClose();
      return;
    }
    const duration = cssDuration(overlay, '--event-lightbox-close-duration');
    const easing = getComputedStyle(overlay).getPropertyValue('--event-lightbox-ease').trim();
    const animation = overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing, fill: 'forwards' });
    image.animate([
      { transform: 'scale(1)', opacity: 1 },
      { transform: 'scale(.975)', opacity: 0 },
    ], { duration, easing, fill: 'forwards' });
    animation.onfinish = onClose;
    if (!duration) onClose();
  };
  closeAction.current = close;

  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    const image = imageRef.current;
    if (!overlay || !image || reducedMotion()) return;
    const duration = cssDuration(overlay, '--event-lightbox-open-duration');
    const easing = getComputedStyle(overlay).getPropertyValue('--event-lightbox-ease').trim();
    overlay.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing });
    image.animate([
      { transform: 'scale(.965)', opacity: 0 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration, easing });
  }, []);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeAction.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previous?.focus();
    };
  }, []);

  const label = locale === 'zh' ? '查看大图' : 'View image';
  const closeLabel = locale === 'zh' ? '關閉' : 'Close';

  return createPortal(
    <div
      ref={overlayRef}
      className="EventLightbox"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={close}
    >
      <img
        ref={imageRef}
        className="EventLightboxImage"
        src={src}
        alt={alt}
        draggable={false}
      />
      <button
        ref={closeRef}
        type="button"
        className="EventLightboxClose"
        aria-label={closeLabel}
        onClick={(event) => { event.stopPropagation(); close(); }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>,
    document.body,
  );
}
