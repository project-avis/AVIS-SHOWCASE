import { fsbgEffectNames } from './effectRegistry';
import { getFSBGLayers, replaceFSBGLayers } from './fsbgLayers';
import { getDitherPresets } from './postprocessing/dither/presets/ditherPresets';
import { FSBG_SCENE_TRANSITION_MS } from './types';

let switchingUntil = 0;
let lastPresetId = '';

// 全量替换 FSBG 图层栈；每层按 Normal 混合，保持旧的调用语义。
export function SwitchFSBGFX(...effectNames: string[]): void {
  if (!effectNames.length) throw new Error('SwitchFSBGFX requires at least one effect name.');
  replaceFSBGLayers(effectNames);
}

// 随机 effect + 预设；过渡期间忽略重复触发，避免交叉溶解被打断。
export function switchRandomFSBG(): void {
  const now = performance.now();
  if (now < switchingUntil) return;
  switchingUntil = now + FSBG_SCENE_TRANSITION_MS;

  const layers = getFSBGLayers().layers;
  const currentEffect = layers[layers.length - 1]?.effectName;
  const effectPool = fsbgEffectNames.filter((name) => name !== currentEffect);
  const effects = effectPool.length ? effectPool : fsbgEffectNames;
  const effectName = effects[Math.floor(Math.random() * effects.length)];

  const { presets } = getDitherPresets();
  const presetPool = presets.length > 1 ? presets.filter((preset) => preset.id !== lastPresetId) : presets;
  const preset = presetPool[Math.floor(Math.random() * presetPool.length)];

  replaceFSBGLayers([effectName]);
  if (!preset) return;
  getFSBGLayers().layers[0].dither.applyState(preset.state);
  lastPresetId = preset.id;
}

declare global {
  interface Window {
    SwitchFSBGFX: typeof SwitchFSBGFX;
  }
}

if (typeof window !== 'undefined') window.SwitchFSBGFX = SwitchFSBGFX;
