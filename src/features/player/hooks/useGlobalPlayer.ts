import { useCallback, useEffect, useRef, useState } from 'react';
import { autoplayTracks } from '../data/autoplayTracks';
import type { AutoplayTrack } from '../data/autoplayTracks';
import { useRuntimeController } from '../../../app/runtime/RuntimeContext';

function chooseRandomTrack(excludeId?: string) {
  const choices = excludeId
    ? autoplayTracks.filter((track) => track.id !== excludeId)
    : autoplayTracks;
  if (choices.length === 0) return null;
  return choices[Math.floor(Math.random() * choices.length)];
}

export function useGlobalPlayer() {
  const runtime = useRuntimeController();
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const resumePlaybackRef = useRef(false);
  const playRequestRef = useRef(0);
  const volumeRef = useRef(1);
  const fadeFrameRef = useRef<number | null>(null);
  const currentTrackRef = useRef<AutoplayTrack | null>(null);
  const isPlayingRef = useRef(false);
  const repeatRef = useRef(false);
  const previewTimeRef = useRef<number | null>(null);
  const pendingSeekRef = useRef(false);
  const [currentTrack, setCurrentTrack] = useState<AutoplayTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRepeating, setIsRepeating] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [previewTime, setPreviewTime] = useState<number | null>(null);
  const [volume, setVolumeState] = useState(1);

  const updatePlaying = useCallback((playing: boolean) => {
    isPlayingRef.current = playing;
    setIsPlaying(playing);
  }, []);

  const ensureAudioGraph = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || typeof AudioContext === 'undefined') return null;
    if (gainNodeRef.current && audioContextRef.current) {
      return { context: audioContextRef.current, gain: gainNodeRef.current };
    }
    const context = new AudioContext();
    const source = context.createMediaElementSource(audio);
    const gain = context.createGain();
    gain.gain.value = volumeRef.current;
    source.connect(gain);
    gain.connect(context.destination);
    audio.volume = 1;
    audioContextRef.current = context;
    gainNodeRef.current = gain;
    return { context, gain };
  }, []);

  const setOutputVolume = useCallback((value: number) => {
    if (gainNodeRef.current) gainNodeRef.current.gain.value = value;
    else if (audioRef.current) audioRef.current.volume = value;
  }, []);

  const getOutputVolume = useCallback(() => gainNodeRef.current?.gain.value ?? audioRef.current?.volume ?? 1, []);

  const play = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !currentTrackRef.current) return;
    resumePlaybackRef.current = true;
    if (runtime.isSuspended()) return;
    const request = ++playRequestRef.current;
    try {
      const graph = ensureAudioGraph();
      setOutputVolume(0);
      if (graph?.context.state === 'suspended') await graph.context.resume();
      await audio.play();
      if (request !== playRequestRef.current) return;
      if (runtime.isSuspended()) {
        audio.pause();
        updatePlaying(false);
        return;
      }
      updatePlaying(true);
      const startedAt = performance.now();
      const fadeIn = (now: number) => {
        const progress = Math.min((now - startedAt) / 900, 1);
        setOutputVolume(volumeRef.current * progress);
        if (progress < 1) fadeFrameRef.current = requestAnimationFrame(fadeIn);
        else fadeFrameRef.current = null;
      };
      fadeFrameRef.current = requestAnimationFrame(fadeIn);
    } catch {
      if (request !== playRequestRef.current) return;
      setOutputVolume(volumeRef.current);
      resumePlaybackRef.current = false;
      updatePlaying(false);
    }
  }, [ensureAudioGraph, runtime, setOutputVolume, updatePlaying]);

  const loadTrack = useCallback((track: AutoplayTrack, shouldPlay: boolean) => {
    const audio = audioRef.current;
    if (!audio) return;
    playRequestRef.current += 1;
    resumePlaybackRef.current = shouldPlay;
    currentTrackRef.current = track;
    setCurrentTrack(track);
    setCurrentTime(0);
    setDuration(0);
    previewTimeRef.current = null;
    pendingSeekRef.current = false;
    setPreviewTime(null);
    audio.pause();
    setOutputVolume(volumeRef.current);
    audio.src = track.src;
    audio.load();
    if (shouldPlay) void play();
    else updatePlaying(false);
  }, [play, setOutputVolume, updatePlaying]);

  const fadeSwitchTrack = useCallback((track: AutoplayTrack) => {
    const audio = audioRef.current;
    if (!audio || !isPlayingRef.current) {
      loadTrack(track, isPlayingRef.current);
      return;
    }

    if (fadeFrameRef.current !== null) cancelAnimationFrame(fadeFrameRef.current);
    const request = ++playRequestRef.current;
    resumePlaybackRef.current = true;
    const startingVolume = getOutputVolume();
    const fadeOutStartedAt = performance.now();
    const fadeOut = (now: number) => {
      if (request !== playRequestRef.current) return;
      const progress = Math.min((now - fadeOutStartedAt) / 900, 1);
      setOutputVolume(startingVolume * (1 - progress));
      if (progress < 1) {
        fadeFrameRef.current = requestAnimationFrame(fadeOut);
        return;
      }

      audio.pause();
      currentTrackRef.current = track;
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(0);
      audio.src = track.src;
      audio.load();
      setOutputVolume(0);
      const graph = ensureAudioGraph();
      const startIncoming = () => audio.play().then(() => {
        if (request !== playRequestRef.current) return;
        const fadeInStartedAt = performance.now();
        const fadeIn = (frameTime: number) => {
          if (request !== playRequestRef.current) return;
          const fadeProgress = Math.min((frameTime - fadeInStartedAt) / 900, 1);
          setOutputVolume(volumeRef.current * fadeProgress);
          if (fadeProgress < 1) fadeFrameRef.current = requestAnimationFrame(fadeIn);
          else {
            setOutputVolume(volumeRef.current);
            fadeFrameRef.current = null;
          }
        };
        fadeFrameRef.current = requestAnimationFrame(fadeIn);
      }).catch(() => {
        if (request === playRequestRef.current) updatePlaying(false);
      });
      if (graph?.context.state === 'suspended') void graph.context.resume().then(startIncoming);
      else void startIncoming();
    };
    fadeFrameRef.current = requestAnimationFrame(fadeOut);
  }, [ensureAudioGraph, getOutputVolume, loadTrack, setOutputVolume, updatePlaying]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const updateTime = () => {
      if (previewTimeRef.current !== null || pendingSeekRef.current || audio.seeking) return;
      setCurrentTime(audio.currentTime || 0);
    };
    const finishSeek = () => {
      if (audio.seeking) return;
      pendingSeekRef.current = false;
      updateTime();
    };
    const updateDuration = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    const advanceTrack = () => {
      if (repeatRef.current) {
        audio.currentTime = 0;
        void play();
        return;
      }
      const nextTrack = chooseRandomTrack(currentTrackRef.current?.id);
      if (nextTrack) loadTrack(nextTrack, true);
      else {
        audio.currentTime = 0;
        void play();
      }
    };

    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audio.volume = 1;
    audio.loop = repeatRef.current;
    audio.addEventListener('timeupdate', updateTime);
    audio.addEventListener('seeked', finishSeek);
    audio.addEventListener('loadedmetadata', updateDuration);
    audio.addEventListener('durationchange', updateDuration);
    audio.addEventListener('ended', advanceTrack);

    const firstTrack = chooseRandomTrack();
    if (firstTrack) loadTrack(firstTrack, true);

    return () => {
      audio.removeEventListener('timeupdate', updateTime);
      audio.removeEventListener('seeked', finishSeek);
      audio.removeEventListener('loadedmetadata', updateDuration);
      audio.removeEventListener('durationchange', updateDuration);
      audio.removeEventListener('ended', advanceTrack);
      if (fadeFrameRef.current !== null) cancelAnimationFrame(fadeFrameRef.current);
      fadeFrameRef.current = null;
      audio.pause();
      playRequestRef.current += 1;
      resumePlaybackRef.current = false;
      audio.removeAttribute('src');
      audio.load();
      currentTrackRef.current = null;
      updatePlaying(false);
    };
  }, [loadTrack, play, updatePlaying]);

  useEffect(() => {
    const syncSuspension = () => {
      const audio = audioRef.current;
      if (!audio) return;
      if (runtime.isSuspended()) {
        playRequestRef.current += 1;
        if (fadeFrameRef.current !== null) cancelAnimationFrame(fadeFrameRef.current);
        fadeFrameRef.current = null;
        resumePlaybackRef.current = resumePlaybackRef.current || !audio.paused;
        audio.pause();
        previewTimeRef.current = null;
        setPreviewTime(null);
        setCurrentTime(audio.currentTime || 0);
        updatePlaying(false);
      } else if (resumePlaybackRef.current) {
        void play();
      }
    };
    if (runtime.isSuspended()) syncSuspension();
    return runtime.subscribe(syncSuspension);
  }, [runtime, play, updatePlaying]);

  const togglePlayback = () => {
    const audio = audioRef.current;
    if (!audio || !currentTrackRef.current || runtime.isSuspended()) return;
    if (isPlayingRef.current) {
      resumePlaybackRef.current = false;
      playRequestRef.current += 1;
      if (fadeFrameRef.current !== null) cancelAnimationFrame(fadeFrameRef.current);
      fadeFrameRef.current = null;
      audio.pause();
      setOutputVolume(volumeRef.current);
      updatePlaying(false);
    } else {
      void play();
    }
  };

  const toggleRepeat = () => {
    const repeat = !repeatRef.current;
    repeatRef.current = repeat;
    if (audioRef.current) audioRef.current.loop = repeat;
    setIsRepeating(repeat);
  };

  const playRandomTrack = () => {
    const nextTrack = chooseRandomTrack(currentTrackRef.current?.id);
    if (nextTrack) fadeSwitchTrack(nextTrack);
  };

  const setVolume = (value: number) => {
    if (!Number.isFinite(value)) return;
    const nextVolume = Math.max(0, Math.min(value, 1));
    volumeRef.current = nextVolume;
    setOutputVolume(nextVolume);
    setVolumeState(nextVolume);
  };

  const seek = useCallback((time: number) => {
    const audio = audioRef.current;
    previewTimeRef.current = null;
    setPreviewTime(null);
    if (!audio || !Number.isFinite(time) || !Number.isFinite(audio.duration)) return;
    const target = Math.max(0, Math.min(time, audio.duration));
    // Keep the requested position visible until the media element confirms the seek.
    pendingSeekRef.current = true;
    setCurrentTime(target);
    try {
      audio.currentTime = target;
      if (!audio.seeking) {
        pendingSeekRef.current = false;
        setCurrentTime(audio.currentTime);
      }
    } catch {
      pendingSeekRef.current = false;
      setCurrentTime(audio.currentTime || 0);
    }
  }, []);

  const previewSeek = useCallback((time: number) => {
    if (!Number.isFinite(time)) return;
    const duration = audioRef.current?.duration;
    if (duration === undefined || !Number.isFinite(duration)) return;
    const target = Math.max(0, Math.min(time, duration));
    previewTimeRef.current = target;
    setPreviewTime(target);
  }, []);

  const cancelSeekPreview = useCallback(() => {
    previewTimeRef.current = null;
    setPreviewTime(null);
    if (!pendingSeekRef.current && audioRef.current) setCurrentTime(audioRef.current.currentTime || 0);
  }, []);

  return {
    audioRef,
    currentTrack,
    isPlaying,
    isRepeating,
    volume,
    currentTime: previewTime ?? currentTime,
    duration,
    togglePlayback,
    toggleRepeat,
    playRandomTrack,
    setVolume,
    canPlayRandomTrack: autoplayTracks.some((track) => track.id !== currentTrack?.id),
    seek,
    previewSeek,
    cancelSeekPreview,
  };
}
