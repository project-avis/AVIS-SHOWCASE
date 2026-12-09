import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EventLightbox } from '../event/EventLightbox';
import type { Bookshelf, BookshelfItem } from './types';
import { createBookshelfScene, randomGenerator } from './bookshelfScene';
import { ProjectCaption } from './ProjectCaption';
import styles from './ProjectContainer.module.css';

type BookshelfEffectProps = { bookshelf: Bookshelf; locale: 'en' | 'zh' };

function shuffleItems(items: BookshelfItem[], seed: number) {
  const random = randomGenerator(seed);
  const shuffled = items.slice();
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  return shuffled;
}

export function BookshelfEffect({ bookshelf, locale }: BookshelfEffectProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [preview, setPreview] = useState<{ src: string; alt: string } | null>(null);
  const seed = useRef((Date.now() ^ Math.floor(Math.random() * 0x100000000)) >>> 0).current;
  const items = useMemo(() => shuffleItems(bookshelf.items, seed), [bookshelf.items, seed]);

  const openPreview = useCallback((index: number) => {
    const item = items[index];
    const src = item?.cover ?? (item?.fileType === 'image' ? item.src : undefined);
    if (!src || !item) return;
    setPreview({ src, alt: item.title[locale] });
  }, [items, locale]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || items.length === 0) return;
    let disposed = false;
    let scene: ReturnType<typeof createBookshelfScene> | undefined;
    try {
      scene = createBookshelfScene(canvas, items, bookshelf.itemTypes, bookshelf.fonts ?? [], locale, seed, setFocusedIndex, openPreview);
      void scene.ready.catch((cause: unknown) => {
        if (!disposed) {
          console.error('Unable to initialize the Project bookshelf.', cause);
          setError(true);
        }
      });
    } catch (cause) {
      console.error('Unable to initialize the Project bookshelf.', cause);
      setError(true);
    }
    return () => {
      disposed = true;
      scene?.dispose();
    };
  }, [bookshelf.fonts, bookshelf.itemTypes, items, locale, openPreview, seed]);

  useEffect(() => {
    setFocusedIndex(-1);
    setPreview(null);
  }, [items, locale]);

  const focusedItem = focusedIndex >= 0 ? items[focusedIndex] : undefined;

  return (
    <>
      <main className={styles.bookshelfEffectContainer} aria-label={locale === 'en' ? 'Project showcase' : '企划展示'}>
        {items.length > 0 && <canvas
          ref={canvasRef}
          className={styles.bookshelfCanvas}
          aria-label={locale === 'en' ? 'Interactive 3D collection. Hover or use the arrow keys to inspect covers.' : '互动 3D 收藏展示。悬停或使用方向键查看封面。'}
          tabIndex={0}
          data-render-error={error || undefined}
        />}
      </main>
      <ProjectCaption caption={focusedItem?.caption} locale={locale} />
      {preview && <EventLightbox src={preview.src} alt={preview.alt} locale={locale} onClose={() => setPreview(null)} />}
    </>
  );
}
