import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { RuntimeContext } from './RuntimeContext';
import { createOrientationController } from './createOrientationController';
import styles from './OrientationBoundary.module.css';

export function OrientationBoundary({ children }: { children: ReactNode }) {
  const runtime = useMemo(createOrientationController, []);
  const suspended = useSyncExternalStore(runtime.subscribe, runtime.isSuspended);
  const overlayRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (suspended) {
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      overlayRef.current?.focus({ preventScroll: true });
    } else {
      overlayRef.current?.blur();
      if (previousFocus.current?.isConnected) previousFocus.current.focus({ preventScroll: true });
      previousFocus.current = null;
    }
  }, [suspended]);

  return (
    <RuntimeContext.Provider value={runtime}>
      <div className={styles.content} inert={suspended} data-suspended={suspended}>
        {children}
      </div>
      <div
        ref={overlayRef}
        className={styles.overlay}
        data-visible={suspended}
        role="dialog"
        aria-modal={suspended ? true : undefined}
        aria-labelledby="orientation-message"
        aria-hidden={!suspended}
        tabIndex={-1}
      >
        <div className={styles.message} id="orientation-message">
          <p className={styles.messageZh} lang="zh-CN">请横屏获得最佳体验</p>
          <p className={styles.messageEn} lang="en">Please rotate your device for the best experience</p>
        </div>
      </div>
    </RuntimeContext.Provider>
  );
}
