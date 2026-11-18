import { useEffect, useState } from 'react';
import type { Locale } from '../../../app/types';
import styles from '../styles/GlobalPlayer.module.css';

const animation = {
  zhCharacterIntervalMs: 30,
  enCharacterIntervalMs: 24,
  scrambleDurationMs: 170,
  refreshIntervalMs: 20,
  latinPool: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@&%#*~',
  traditionalPool: '聲樂風雲夢遠憶時光華燦爛靜謐隱霧靈魂塵緣曉暮蒼穹瀾濤韻響轉輪萬歲歸處邊際燈飛鳥葉樹島嶼鐘離開見覺尋續變緩過盡厂又三下丈上丸久乞也亡凡刃千！，「」、。%*~',
};

function AnimatedText({ text, locale }: { text: string; locale: Locale }) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [display, setDisplay] = useState(reducedMotion ? text : '');

  useEffect(() => {
    if (reducedMotion || !text) return;
    const characters = Array.from(text);
    const pool = Array.from(locale === 'zh' ? animation.traditionalPool : animation.latinPool);
    const interval = locale === 'zh' ? animation.zhCharacterIntervalMs : animation.enCharacterIntervalMs;
    const startedAt = performance.now();
    let previousUpdate = -Infinity;
    let frame = 0;
    const update = (now: number) => {
      const elapsed = now - startedAt;
      if (elapsed - previousUpdate >= animation.refreshIntervalMs) {
        previousUpdate = elapsed;
        setDisplay(characters.map((character, index) => {
          const age = elapsed - index * interval;
          if (age < 0) return '';
          if (age >= animation.scrambleDurationMs || /\s/u.test(character)) return character;
          return pool[Math.floor(Math.random() * pool.length)];
        }).join(''));
      }
      if (elapsed < characters.length * interval + animation.scrambleDurationMs) {
        frame = requestAnimationFrame(update);
      } else {
        setDisplay(text);
      }
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [text, locale, reducedMotion]);

  return <span aria-hidden="true">{display}</span>;
}

export function AnimatedTrackTitle({ trackId, text, locale }: { trackId: string; text: string; locale: Locale }) {
  return (
    <span className={styles.currentTrackName} title={text} aria-label={text}>
      <AnimatedText key={`${trackId}:${locale}:${text}`} text={text} locale={locale} />
    </span>
  );
}
