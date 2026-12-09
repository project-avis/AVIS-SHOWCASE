import type * as THREE from 'three';

export const FSBG_SCENE_TRANSITION_MS = 1000;

export type FSBGQuality = 'desktop' | 'mobile';

export type FSBGEffectQuality = {
  maxPixelRatio: number;
  renderScale: number;
  maxFps: number;
};

export type FSBGFrameContext = {
  renderer: THREE.WebGLRenderer;
  width: number;
  height: number;
  elapsed: number;
  frame: number;
};

export type FSBGEffectRuntime = {
  fragmentShader: string;
  uniforms: Record<string, THREE.IUniform>;
  quality: FSBGEffectQuality;
  timeScale: number;
  onElapsed?: (elapsed: number) => void;
  onFrame?: (context: FSBGFrameContext) => void;
  dispose: () => void;
};

export type FSBGEffectDefinition = {
  name: string;
  createRuntime: (quality: FSBGQuality) => FSBGEffectRuntime;
};
