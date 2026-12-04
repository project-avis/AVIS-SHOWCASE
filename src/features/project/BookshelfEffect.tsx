import { useEffect, useRef, useState } from 'react';
import type { Bookshelf } from './types';
import { createBookshelfScene } from './bookshelfScene';
import styles from './ProjectContainer.module.css';

type BookshelfEffectProps = { bookshelf: Bookshelf; locale: 'en' | 'zh' };

export function BookshelfEffect({ bookshelf, locale }: BookshelfEffectProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState(false);
  const seed = useRef(Date.now()).current;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || bookshelf.items.length === 0) return;
    let disposed = false;
    let scene: ReturnType<typeof createBookshelfScene> | undefined;
    try {
      scene = createBookshelfScene(canvas, bookshelf.items, bookshelf.itemTypes, bookshelf.fonts ?? [], locale, seed);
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
  }, [bookshelf, locale, seed]);

  return (
    <main className={styles.bookshelfEffectContainer} aria-label={locale === 'en' ? 'Project showcase' : '企划展示'}>
      {bookshelf.items.length > 0 && <canvas
        ref={canvasRef}
        className={styles.bookshelfCanvas}
        aria-label={locale === 'en' ? 'Interactive 3D collection. Hover or use the arrow keys to inspect covers.' : '互动 3D 收藏展示。悬停或使用方向键查看封面。'}
        tabIndex={0}
        data-render-error={error || undefined}
      />}
    </main>
  );
}
