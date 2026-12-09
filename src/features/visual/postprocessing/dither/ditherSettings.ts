export type DitherMode = 'off' | 'blue' | 'bayer' | 'halftone' | 'diffusion';
export type BayerRank = 0 | 1 | 2 | 3;
export type NoiseSetting = 'tiling' | 'exposureRaw' | 'cutOff';
export type BayerSetting = 'tiling' | 'exposureRaw' | 'cutOff';
export type HalftoneMethod = 'sdf' | 'ascii' | 'cmyk';
export type DiffusionKernel = 'floyd-steinberg' | 'jarvis-judice-ninke' | 'atkinson' | 'werness';
export type DiffusionSetting = 'exposureRaw' | 'levels' | 'times' | 'tileSize' | 'sparseness';
export type HalftoneShape = 0 | 1 | 2 | 3 | 4;
export type HalftoneAlign = 0 | 1 | 2;
export type HalftoneMargin = 0 | 1 | 2 | 3;
export type HalftoneSetting = 'tileSize' | 'exposureRaw';

type NoiseSettings = Readonly<{
  tiling: number;
  exposureRaw: number;
  cutOff: number;
}>;

type BayerSettings = Readonly<{
  rank: BayerRank;
  tilings: readonly [number, number, number, number];
  exposureRaw: number;
  cutOff: number;
}>;

type HalftoneAsciiSettings = Readonly<{
  text: string;
  fontSize: number;
  margins: readonly [number, number, number, number];
  inverse: boolean;
}>;

// 对应 Unity _Diffusion*：多轮迭代误差扩散，Levels 为量化档数。
export type DiffusionSettings = Readonly<{
  kernel: DiffusionKernel;
  exposureRaw: number;
  levels: number;
  times: number;
  tileSize: number;
  temporal: boolean;
  sparseness: number;
  tint: string;
}>;

type HalftoneSettings = Readonly<{
  method: HalftoneMethod;
  shape: HalftoneShape;
  align: HalftoneAlign;
  tileSize: number;
  exposureRaw: number;
  lift: number;
  linearized: boolean;
  applyLum: boolean;
  tint: string;
  ascii: HalftoneAsciiSettings;
}>;

export type DitherState = Readonly<{
  mode: DitherMode;
  followSourceColor: boolean;
  noise: NoiseSettings;
  bayer: BayerSettings;
  halftone: HalftoneSettings;
  diffusion: DiffusionSettings;
  clampLow: number;
  clampHigh: number;
}>;

export type DitherStore = Readonly<{
  getState: () => DitherState;
  applyState: (state: DitherState) => void;
  subscribe: (listener: () => void) => () => void;
  toggleDitherMode: (mode: Exclude<DitherMode, 'off'>) => void;
  toggleDitherSourceColor: () => void;
  setNoiseSetting: (key: NoiseSetting, value: number) => void;
  setBayerSetting: (key: BayerSetting, value: number) => void;
  setBayerRank: (rank: BayerRank) => void;
  setDiffusionKernel: (kernel: DiffusionKernel) => void;
  setDiffusionTint: (tint: string) => void;
  setDiffusionTemporal: (temporal: boolean) => void;
  setDiffusionSetting: (key: DiffusionSetting, value: number) => void;
  setHalftoneMethod: (method: HalftoneMethod) => void;
  setHalftoneShape: (shape: HalftoneShape) => void;
  setHalftoneAlign: (align: HalftoneAlign) => void;
  setHalftoneSetting: (key: HalftoneSetting, value: number) => void;
  setHalftoneLift: (value: number) => void;
  toggleHalftoneLinearized: () => void;
  toggleHalftoneApplyLum: () => void;
  setHalftoneTint: (tint: string) => void;
  setAsciiText: (text: string) => void;
  setAsciiFontSize: (value: number) => void;
  setAsciiMargin: (index: HalftoneMargin, value: number) => void;
  toggleAsciiInverse: () => void;
  setClampLow: (value: number) => void;
  setClampHigh: (value: number) => void;
}>;

const DEFAULT_NOISE: NoiseSettings = Object.freeze({ tiling: 10, exposureRaw: 0, cutOff: 0 });
// 各 Rank 默认 Tiling 保持约 512 个横向单元：2×2→256, 4×4→128, 8×8→64, 16×16→32。
const DEFAULT_BAYER_TILINGS: readonly [number, number, number, number] = Object.freeze([256, 128, 64, 32]);

const DEFAULT_DIFFUSION: DiffusionSettings = Object.freeze({
  kernel: 'floyd-steinberg',
  exposureRaw: 0,
  levels: 2,
  times: 2,
  tileSize: 2,
  temporal: true,
  sparseness: 4,
  tint: '#ffffff',
});

const DEFAULT_HALFTONE: HalftoneSettings = Object.freeze({
  method: 'sdf',
  shape: 0,
  align: 0,
  tileSize: 8,
  exposureRaw: 0,
  lift: 0,
  linearized: false,
  applyLum: true,
  tint: '#ffffff',
  ascii: Object.freeze({
    text: ' .:-=+*#%@',
    fontSize: 20,
    margins: Object.freeze([0, 0, 0, 0]) as readonly [number, number, number, number],
    inverse: false,
  }),
});

function createDefaultState(): DitherState {
  return Object.freeze({
    mode: 'off',
    followSourceColor: false,
    noise: DEFAULT_NOISE,
    bayer: Object.freeze({ rank: 3, tilings: DEFAULT_BAYER_TILINGS, exposureRaw: 0, cutOff: 0 }),
    halftone: DEFAULT_HALFTONE,
    diffusion: DEFAULT_DIFFUSION,
    clampLow: 0,
    clampHigh: 1,
  });
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const clampTiling = (value: number) => clamp(Math.round(value), 1, 256);
const clampExposure = (value: number) => clamp(value, -5, 5);
const clampUnit = (value: number) => clamp(value, 0, 1);

// 每层 FSBG 拥有独立实例；面板与渲染器只通过该 store 读写。
export function createDitherStore(): DitherStore {
  let state = createDefaultState();
  const listeners = new Set<() => void>();

  const update = (next: Partial<DitherState>) => {
    state = Object.freeze({ ...state, ...next });
    listeners.forEach((listener) => listener());
  };

  const updateHalftone = (next: Partial<HalftoneSettings>) => {
    update({ halftone: Object.freeze({ ...state.halftone, ...next }) });
  };

  const updateAscii = (next: Partial<HalftoneAsciiSettings>) => {
    updateHalftone({ ascii: Object.freeze({ ...state.halftone.ascii, ...next }) });
  };

  const store: DitherStore = {
    getState: () => state,
    // 预设加载：整体覆盖当前层参数（快照来自同一 store，已满足取值约束）。
    applyState: (next) => update(next),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    toggleDitherMode: (mode) => update({ mode: state.mode === mode ? 'off' : mode }),
    toggleDitherSourceColor: () => update({ followSourceColor: !state.followSourceColor }),

    setNoiseSetting: (key, value) => {
      const next = key === 'tiling' ? clampTiling(value)
        : key === 'exposureRaw' ? clampExposure(value)
          : clampUnit(value);
      update({ noise: Object.freeze({ ...state.noise, [key]: next }) });
    },

    setBayerSetting: (key, value) => {
      if (key === 'tiling') {
        const tilings = [...state.bayer.tilings] as [number, number, number, number];
        tilings[state.bayer.rank] = clampTiling(value);
        update({ bayer: Object.freeze({ ...state.bayer, tilings: Object.freeze(tilings) }) });
        return;
      }
      const next = key === 'exposureRaw' ? clampExposure(value) : clampUnit(value);
      update({ bayer: Object.freeze({ ...state.bayer, [key]: next }) });
    },

    setBayerRank: (rank) => update({ bayer: Object.freeze({ ...state.bayer, rank }) }),

    setDiffusionKernel: (kernel) => update({ diffusion: Object.freeze({ ...state.diffusion, kernel }) }),
    setDiffusionTint: (tint) => update({ diffusion: Object.freeze({ ...state.diffusion, tint }) }),
    setDiffusionTemporal: (temporal) => update({ diffusion: Object.freeze({ ...state.diffusion, temporal }) }),

    setDiffusionSetting: (key, value) => {
      const next = key === 'exposureRaw' ? clampExposure(value)
        : key === 'levels' ? clamp(Math.round(value), 2, 8)
          : key === 'times' ? clamp(Math.round(value), 1, 10)
            : key === 'sparseness' ? clamp(Math.round(value), 2, 5)
              : clamp(Math.round(value), 1, 8);
      update({ diffusion: Object.freeze({ ...state.diffusion, [key]: next }) });
    },

    setHalftoneMethod: (method) => updateHalftone({ method }),
    setHalftoneShape: (shape) => updateHalftone({ shape }),
    setHalftoneAlign: (align) => updateHalftone({ align }),

    setHalftoneSetting: (key, value) => {
      const next = key === 'tileSize' ? clamp(Math.round(value), 1, 99) : clampExposure(value);
      updateHalftone({ [key]: next });
    },

    setHalftoneLift: (value) => updateHalftone({ lift: clamp(value, 0, 0.9) }),

    toggleHalftoneLinearized: () => updateHalftone({ linearized: !state.halftone.linearized }),
    toggleHalftoneApplyLum: () => updateHalftone({ applyLum: !state.halftone.applyLum }),
    setHalftoneTint: (tint) => updateHalftone({ tint }),

    setAsciiText: (text) => updateAscii({ text: Array.from(text).slice(0, 64).join('') }),
    setAsciiFontSize: (value) => updateAscii({ fontSize: clamp(Math.round(value), 1, 100) }),

    setAsciiMargin: (index, value) => {
      const margins = [...state.halftone.ascii.margins] as [number, number, number, number];
      margins[index] = clamp(value, -0.45, 0.45);
      updateAscii({ margins: Object.freeze(margins) });
    },

    toggleAsciiInverse: () => updateAscii({ inverse: !state.halftone.ascii.inverse }),

    setClampLow: (value) => {
      const low = clampUnit(value);
      update({ clampLow: low, clampHigh: Math.max(state.clampHigh, low) });
    },

    setClampHigh: (value) => {
      const high = clampUnit(value);
      update({ clampHigh: high, clampLow: Math.min(state.clampLow, high) });
    },
  };

  return store;
}
