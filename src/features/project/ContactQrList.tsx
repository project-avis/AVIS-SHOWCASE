import { useEffect, useRef, useState } from 'react';
import type {
  ComponentPropsWithoutRef,
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import type { Locale } from '../../app/types';
import type { ProjectQr } from './types';
import { cssDuration, cssNumber } from './cssValue';
import styles from './ProjectContainer.module.css';

type ContactQrListProps = {
  items: ProjectQr[];
  orders: number[];
  locale: Locale;
  hint: string;
  collapsed: boolean;
  interactive: boolean;
  flipped: number | null;
  onFlip: (index: number | null) => void;
};

type BubbleState = { x: number; y: number; nonce: number };

const readScale = (style: CSSStyleDeclaration) => {
  const values = style.scale.split(/\s+/).map(Number);
  const x = Number.isFinite(values[0]) ? values[0] : 1;
  return { x, y: Number.isFinite(values[1]) ? values[1] : x };
};

type SqueezeButtonProps = ComponentPropsWithoutRef<'button'> & { onLongPress?: () => void };

function SqueezeButton({ onLongPress, className, onClick, ...props }: SqueezeButtonProps) {
  const animation = useRef<Animation | null>(null);
  const pointerId = useRef<number | null>(null);
  const key = useRef<string | null>(null);
  const pressed = useRef(false);
  const longPressTimer = useRef<number | null>(null);
  const longPressOrigin = useRef<{ x: number; y: number } | null>(null);
  const longPressMove = useRef(0);
  const suppressClick = useRef(false);

  const clearLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    longPressOrigin.current = null;
  };

  useEffect(() => () => {
    animation.current?.cancel();
    clearLongPress();
  }, []);

  const pressIn = (element: HTMLButtonElement) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const style = getComputedStyle(element);
    const from = readScale(style);
    const bounds = element.getBoundingClientRect();
    const targetX = 1 + (2 * cssNumber(style, '--project-qr-press-expand-x')) / Math.max(1, bounds.width);
    const targetY = 1 + (2 * cssNumber(style, '--project-qr-press-expand-y')) / Math.max(1, bounds.height);
    animation.current?.cancel();
    pressed.current = true;
    animation.current = element.animate(
      [{ scale: `${from.x} ${from.y}`, offset: 0 }, { scale: `${targetX} ${targetY}`, offset: 1 }],
      { duration: cssDuration(style, '--project-qr-press-duration'), easing: style.getPropertyValue('--project-qr-press-ease').trim(), fill: 'forwards' },
    );
  };

  const release = (element: HTMLButtonElement) => {
    if (!pressed.current) return;
    pressed.current = false;
    animation.current?.cancel();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const style = getComputedStyle(element);
    const from = readScale(style);
    const compressedX = cssNumber(style, '--project-qr-release-compress-x');
    const compressedY = cssNumber(style, '--project-qr-release-compress-y');
    const reboundX = cssNumber(style, '--project-qr-release-rebound-x');
    const reboundY = cssNumber(style, '--project-qr-release-rebound-y');
    animation.current = element.animate([
      { scale: `${from.x} ${from.y}`, offset: 0 },
      { scale: `${compressedX} ${compressedY}`, offset: .28 },
      { scale: `${reboundX} ${reboundY}`, offset: .52 },
      { scale: `${1 + (compressedX - 1) * .3} ${1 + (compressedY - 1) * .3}`, offset: .72 },
      { scale: `${1 + (reboundX - 1) * .2} ${1 + (reboundY - 1) * .2}`, offset: .87 },
      { scale: '1 1', offset: 1 },
    ], {
      duration: cssDuration(style, '--project-qr-release-duration'),
      easing: style.getPropertyValue('--project-qr-release-ease').trim(),
    });
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    pointerId.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    suppressClick.current = false;
    pressIn(event.currentTarget);
    if (onLongPress) {
      const style = getComputedStyle(event.currentTarget);
      longPressOrigin.current = { x: event.clientX, y: event.clientY };
      longPressMove.current = cssNumber(style, '--project-qr-long-press-move');
      longPressTimer.current = window.setTimeout(() => {
        longPressTimer.current = null;
        suppressClick.current = true;
        onLongPress();
      }, cssDuration(style, '--project-qr-long-press-duration'));
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const origin = longPressOrigin.current;
    if (!origin || longPressTimer.current === null) return;
    if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > longPressMove.current) clearLongPress();
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (pointerId.current !== event.pointerId) return;
    pointerId.current = null;
    clearLongPress();
    release(event.currentTarget);
  };

  const handleClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    onClick?.(event);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.repeat || !['Enter', ' '].includes(event.key)) return;
    key.current = event.key;
    pressIn(event.currentTarget);
  };

  const handleKeyUp = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (key.current !== event.key) return;
    key.current = null;
    release(event.currentTarget);
  };

  const handleBlur = (event: ReactFocusEvent<HTMLButtonElement>) => {
    key.current = null;
    release(event.currentTarget);
  };

  return (
    <button
      type="button"
      {...props}
      className={className}
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onBlur={handleBlur}
    />
  );
}

export function ContactQrList({ items, orders, locale, hint, collapsed, interactive, flipped, onFlip }: ContactQrListProps) {
  const [bubble, setBubble] = useState<BubbleState | null>(null);
  const nonce = useRef(0);

  useEffect(() => {
    if (collapsed) setBubble(null);
  }, [collapsed]);

  const handleToggle = (event: ReactMouseEvent<HTMLButtonElement>, index: number) => {
    const wasFlipped = flipped === index;
    onFlip(wasFlipped ? null : index);
    if (wasFlipped) {
      setBubble(null);
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    nonce.current += 1;
    setBubble({ x: bounds.left + bounds.width / 2, y: bounds.top, nonce: nonce.current });
  };

  const handleLongPress = (index: number) => {
    window.open(items[index].url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className={styles.qrList}>
      {items.map((item, index) => {
        const isFlipped = flipped === index;
        return (
          <div
            key={item.src}
            className={styles.qrCard}
            data-project-object
            data-motion-order={orders[index]}
            data-qr-index={index}
            data-flipped={isFlipped ? 'true' : undefined}
          >
            <span className={styles.qrGlow} aria-hidden="true" />
            <SqueezeButton
              className={styles.qrBackdrop}
              aria-label={item.alt[locale]}
              aria-pressed={isFlipped}
              title={item.alt[locale]}
              onClick={interactive ? (event) => handleToggle(event, index) : undefined}
              onLongPress={interactive ? () => handleLongPress(index) : undefined}
            >
              <span className={styles.qrFlip} aria-hidden="true">
                <img className={`${styles.qrFace} ${styles.qrFaceIdle}`} src={item.src} alt="" draggable={false} />
                <img className={`${styles.qrFace} ${styles.qrFaceActive}`} src={item.src} alt="" draggable={false} />
              </span>
            </SqueezeButton>
            <span className={styles.qrIcon} aria-hidden="true">
              <img src={item.icon} alt="" draggable={false} />
            </span>
          </div>
        );
      })}
      {bubble && (
        <span
          key={bubble.nonce}
          className={styles.qrHint}
          role="status"
          style={{
            left: `clamp(var(--project-qr-hint-edge), ${bubble.x}px, calc(100vw - var(--project-qr-hint-edge)))`,
            top: `clamp(var(--project-qr-hint-top), ${bubble.y}px, calc(100vh - var(--project-qr-hint-edge)))`,
          }}
          onAnimationEnd={() => setBubble(null)}
        >
          {hint}
        </span>
      )}
    </div>
  );
}
