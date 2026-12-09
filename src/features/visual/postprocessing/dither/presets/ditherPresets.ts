import presetFile from './ditherPresets.json';
import type { DiffusionKernel, DitherMode, DitherState, HalftoneMethod } from '../ditherSettings';

export type DitherPreset = Readonly<{
  id: string;
  name: string;
  mode: Exclude<DitherMode, 'off'>;
  method: HalftoneMethod | null;
  state: DitherState;
  updatedAt: number;
}>;

export type DitherPresetsState = Readonly<{ presets: readonly DitherPreset[] }>;

const LEGACY_STORAGE_KEY = 'avis:debug:dither-presets:v1';
const ACTIVE_MODES = ['blue', 'bayer', 'halftone', 'diffusion'] as const;
const HALFTONE_METHODS = ['sdf', 'ascii', 'cmyk'] as const;
const DIFFUSION_KERNELS = ['floyd-steinberg', 'jarvis-judice-ninke', 'atkinson', 'werness'] as const;
const BAYER_RANK_LABELS = ['2×2', '4×4', '8×8', '16×16'] as const;
const DIFFUSION_KERNEL_LABELS: Record<DiffusionKernel, string> = {
  'floyd-steinberg': 'Floyd',
  'jarvis-judice-ninke': 'Jarvis',
  atkinson: 'Atkinson',
  werness: 'Werness',
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isTuple4 = (value: unknown) => Array.isArray(value) && value.length === 4 && value.every(isFiniteNumber);

function isActiveMode(value: unknown): value is Exclude<DitherMode, 'off'> {
  return typeof value === 'string' && (ACTIVE_MODES as readonly string[]).includes(value);
}

function isHalftoneMethod(value: unknown): value is HalftoneMethod {
  return typeof value === 'string' && (HALFTONE_METHODS as readonly string[]).includes(value);
}

function isDiffusionKernel(value: unknown): value is DiffusionKernel {
  return typeof value === 'string' && (DIFFUSION_KERNELS as readonly string[]).includes(value);
}

export function describeDitherState(state: DitherState) {
  switch (state.mode) {
    case 'blue': return 'Blue Noise';
    case 'bayer': return `Bayer ${BAYER_RANK_LABELS[state.bayer.rank] ?? ''}`.trim();
    case 'halftone': return `Halftone · ${state.halftone.method.toUpperCase()}`;
    case 'diffusion': return `Diffusion · ${DIFFUSION_KERNEL_LABELS[state.diffusion.kernel] ?? state.diffusion.kernel}`;
    default: return 'Off';
  }
}

// 文件可能被手动修改或来自旧版本；结构不完整时整条丢弃，避免把 undefined 写进 store。
function normalizePreset(raw: unknown): DitherPreset | null {
  if (!isRecord(raw)) return null;
  const { id, name, updatedAt, state } = raw;
  if (typeof id !== 'string' || !id || typeof name !== 'string' || !name.trim() || !isFiniteNumber(updatedAt)) return null;
  if (!isRecord(state) || !isActiveMode(state.mode)) return null;

  const { noise, bayer, halftone, diffusion } = state;
  if (!isRecord(noise) || !isRecord(bayer) || !isRecord(halftone) || !isRecord(diffusion)) return null;
  if (typeof state.followSourceColor !== 'boolean' || !isFiniteNumber(state.clampLow) || !isFiniteNumber(state.clampHigh)) return null;
  if (!isFiniteNumber(noise.tiling) || !isFiniteNumber(noise.exposureRaw) || !isFiniteNumber(noise.cutOff)) return null;
  if (!isFiniteNumber(bayer.rank) || !isTuple4(bayer.tilings) || !isFiniteNumber(bayer.exposureRaw) || !isFiniteNumber(bayer.cutOff)) return null;
  if (
    !isHalftoneMethod(halftone.method)
    || !isFiniteNumber(halftone.shape)
    || !isFiniteNumber(halftone.align)
    || !isFiniteNumber(halftone.tileSize)
    || !isFiniteNumber(halftone.exposureRaw)
    || !isFiniteNumber(halftone.lift)
    || typeof halftone.linearized !== 'boolean'
    || typeof halftone.applyLum !== 'boolean'
    || typeof halftone.tint !== 'string'
  ) return null;

  const { ascii } = halftone;
  if (!isRecord(ascii) || typeof ascii.text !== 'string' || !isFiniteNumber(ascii.fontSize) || !isTuple4(ascii.margins) || typeof ascii.inverse !== 'boolean') return null;
  if (
    !isDiffusionKernel(diffusion.kernel)
    || !isFiniteNumber(diffusion.exposureRaw)
    || !isFiniteNumber(diffusion.levels)
    || !isFiniteNumber(diffusion.times)
    || !isFiniteNumber(diffusion.tileSize)
    || typeof diffusion.temporal !== 'boolean'
    || !isFiniteNumber(diffusion.sparseness)
    || typeof diffusion.tint !== 'string'
  ) return null;

  return Object.freeze({
    id,
    name: name.trim(),
    mode: state.mode,
    method: state.mode === 'halftone' ? halftone.method : null,
    state: state as unknown as DitherState,
    updatedAt,
  });
}

function normalizePresets(raw: unknown): DitherPreset[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizePreset).filter((preset): preset is DitherPreset => preset !== null);
}

// 仅用于把旧版 localStorage 调参结果一次性迁移到文件。
function readLegacyPresets(): DitherPreset[] {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return [];
    return normalizePresets(JSON.parse(raw));
  } catch {
    return [];
  }
}

function persistPresets(presets: readonly DitherPreset[], clearLegacy = false) {
  if (!import.meta.env.DEV) return;
  void fetch('/__dither-presets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(presets),
  }).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (clearLegacy) localStorage.removeItem(LEGACY_STORAGE_KEY);
  }).catch((error: unknown) => {
    console.error('Unable to persist dither presets.', error);
  });
}

const filePresets = normalizePresets(presetFile);
const legacyPresets = filePresets.length ? [] : readLegacyPresets();
let currentState: DitherPresetsState = Object.freeze({
  presets: Object.freeze(filePresets.length ? filePresets : legacyPresets),
});
const listeners = new Set<() => void>();

if (!filePresets.length && legacyPresets.length) persistPresets(legacyPresets, true);

function setPresets(presets: readonly DitherPreset[]) {
  currentState = Object.freeze({ presets: Object.freeze([...presets]) });
  persistPresets(currentState.presets);
  listeners.forEach((listener) => listener());
}

export function subscribeToDitherPresets(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getDitherPresets() {
  return currentState;
}

export function saveDitherPreset(name: string, ditherState: DitherState) {
  if (ditherState.mode === 'off') return null;
  const preset = Object.freeze({
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: name.trim().slice(0, 32) || describeDitherState(ditherState),
    mode: ditherState.mode,
    method: ditherState.mode === 'halftone' ? ditherState.halftone.method : null,
    state: ditherState,
    updatedAt: Date.now(),
  });
  setPresets([preset, ...currentState.presets]);
  return preset;
}

export function deleteDitherPreset(id: string) {
  if (!currentState.presets.some((preset) => preset.id === id)) return;
  setPresets(currentState.presets.filter((preset) => preset.id !== id));
}
