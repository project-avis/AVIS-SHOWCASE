import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, FocusEvent } from 'react';
import type { Locale } from '../../../app/types';
import vinylRecord from '../assets/vinyl-record.png';
import { useGlobalPlayer } from '../hooks/useGlobalPlayer';
import styles from '../styles/GlobalPlayer.module.css';
import { SeekBar } from './SeekBar';
import { AnimatedTrackTitle } from './AnimatedTrackTitle';
import { PlayerActionButton } from './PlayerActionButton';

type GlobalPlayerProps = { locale: Locale };

function formatTime(seconds: number) {
  const safeSeconds = Number.isFinite(seconds) ? Math.floor(seconds) : 0;
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${minutes}:${remainder.toString().padStart(2, '0')}`;
}

function RepeatIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="m17 2 4 4-4 4" />
      <path d="M3 11V9a3 3 0 0 1 3-3h15" />
      <path d="m7 22-4-4 4-4" />
      <path d="M21 13v2a3 3 0 0 1-3 3H3" />
    </svg>
  );
}

function DiceIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8" cy="8" r=".8" fill="currentColor" />
      <circle cx="16" cy="8" r=".8" fill="currentColor" />
      <circle cx="12" cy="12" r=".8" fill="currentColor" />
      <circle cx="8" cy="16" r=".8" fill="currentColor" />
      <circle cx="16" cy="16" r=".8" fill="currentColor" />
    </svg>
  );
}

function VolumeIcon({ muted }: { muted: boolean }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z" />{muted ? <path d="m16 9 5 6m0-6-5 6" /> : <><path d="M15 9a5 5 0 0 1 0 6" /><path d="M18 6a9 9 0 0 1 0 12" /></>}</svg>;
}

export function GlobalPlayer({ locale }: GlobalPlayerProps) {
  const {
    audioRef,
    currentTrack,
    isPlaying,
    isRepeating,
    volume,
    currentTime,
    duration,
    togglePlayback,
    toggleRepeat,
    playRandomTrack,
    setVolume,
    canPlayRandomTrack,
    seek,
    previewSeek,
    cancelSeekPreview,
  } = useGlobalPlayer();
  const [expanded, setExpanded] = useState(true);
  const playerRef = useRef<HTMLElement>(null);
  const trackTitle = currentTrack?.title[locale] ?? '';

  useEffect(() => {
    const collapseOnOutsidePointer = (event: PointerEvent) => {
      if (playerRef.current && !playerRef.current.contains(event.target as Node)) setExpanded(false);
    };
    document.addEventListener('pointerdown', collapseOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', collapseOnOutsidePointer);
  }, []);

  const handleFocusLeave = (event: FocusEvent<HTMLElement>) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    requestAnimationFrame(() => {
      if (playerRef.current && !playerRef.current.contains(document.activeElement)) setExpanded(false);
    });
  };

  const handleVinylClick = () => {
    if (!expanded) { setExpanded(true); return; }
    togglePlayback();
  };

  const handleVolumeChange = (event: ChangeEvent<HTMLInputElement>) => setVolume(event.currentTarget.valueAsNumber / 100);

  return (
    <footer ref={playerRef} className={`${styles.globalPlayer}${expanded ? '' : ` ${styles.isCollapsed}`}`} aria-label={locale === 'en' ? 'Music player' : '音乐播放器'} onBlurCapture={handleFocusLeave}>
      <button
        className={`${styles.vinylButton}${isPlaying ? ` ${styles.isPlaying}` : ''}`}
        type="button"
        aria-label={isPlaying ? (locale === 'en' ? 'Pause music' : '暂停播放') : (locale === 'en' ? 'Play music' : '开始播放')}
        onClick={handleVinylClick}
      >
        <img className={styles.vinylImage} src={vinylRecord} alt="" draggable="false" />
      </button>

      <div className={styles.playerContent}>
        <div className={styles.progressMeta}>
          <span className={styles.timeProgress}>{formatTime(currentTime)} / {formatTime(duration)}</span>
        </div>
        <SeekBar
          time={currentTime}
          duration={duration}
          label={locale === 'en' ? 'Playback progress' : '播放进度'}
          disabled={!currentTrack || duration <= 0}
          onPreview={previewSeek}
          onCommit={seek}
          onCancel={cancelSeekPreview}
        />
        <div className={styles.trackRow}>
          <AnimatedTrackTitle trackId={currentTrack?.id ?? ''} text={trackTitle} locale={locale} />
          <div className={styles.playerActions}>
            <label className={styles.volumeControl} title={locale === 'en' ? 'Volume' : '音量'}>
              <span className={styles.volumeIcon}><VolumeIcon muted={volume === 0} /></span>
              <input className={styles.volumeSlider} type="range" min={0} max={100} step={1} value={Math.round(volume * 100)} style={{ '--volume': `${volume * 100}%` } as CSSProperties} aria-label={locale === 'en' ? 'Volume' : '音量'} onChange={handleVolumeChange} />
            </label>
            <PlayerActionButton icon={<RepeatIcon />} label={locale === 'en' ? 'Repeat' : '循环'} onClick={toggleRepeat} persistent active={isRepeating} />
            <PlayerActionButton icon={<DiceIcon />} label={locale === 'en' ? 'Random' : '随机'} onClick={playRandomTrack} disabled={!currentTrack || !canPlayRandomTrack} />
          </div>
        </div>
      </div>
      <audio ref={audioRef} preload="auto" />
    </footer>
  );
}
