import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import styles from '../styles/GlobalPlayer.module.css';

type SeekBarProps = {
  time: number;
  duration: number;
  label: string;
  disabled: boolean;
  onPreview: (time: number) => void;
  onCommit: (time: number) => void;
  onCancel: () => void;
};

export function SeekBar({ time, duration, label, disabled, onPreview, onCommit, onCancel }: SeekBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    // React maps range onChange to continuous input; native change commits on release.
    const commit = () => onCommit(input.valueAsNumber);
    input.addEventListener('change', commit);
    return () => input.removeEventListener('change', commit);
  }, [onCommit]);

  const progress = duration > 0 ? time / duration * 100 : 0;
  return (
    <input
      ref={inputRef}
      className={styles.seekBar}
      type="range"
      min={0}
      max={Math.max(duration, 1)}
      step={0.1}
      value={Math.min(time, duration || 0)}
      style={{ '--progress': `${progress}%` } as CSSProperties}
      aria-label={label}
      disabled={disabled}
      onChange={(event) => onPreview(event.currentTarget.valueAsNumber)}
      onPointerCancel={onCancel}
      onBlur={onCancel}
    />
  );
}
