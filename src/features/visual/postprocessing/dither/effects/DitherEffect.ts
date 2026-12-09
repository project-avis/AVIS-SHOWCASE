import * as THREE from 'three';
import fullscreenVertexShader from '../shaders/fullscreen.vert?raw';
import commonShader from '../shaders/common.glsl?raw';
import type { DitherState } from '../ditherSettings';

export type EffectFrame = {
  source: THREE.Texture;
  luminance: THREE.Texture | null;
  width: number;
  height: number;
  time: number;
};

type DitherEffectOptions = {
  requiresLuminance?: boolean;
};

export function combineShaders(...shaders: string[]) {
  return [commonShader, ...shaders].join('\n');
}

export abstract class DitherEffect {
  readonly material: THREE.ShaderMaterial;
  readonly requiresLuminance: boolean;

  constructor(
    fragmentShader: string,
    uniforms: Record<string, THREE.IUniform>,
    options: DitherEffectOptions = {},
  ) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertexShader,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
    });
    this.requiresLuminance = options.requiresLuminance ?? false;
  }

  abstract update(state: DitherState, frame: EffectFrame): void;

  // 多 pass 效果在最终合成前执行内部渲染。
  render(_renderer: THREE.WebGLRenderer, _state: DitherState, _frame: EffectFrame): void {}

  // 亮度图单元尺寸；默认跟随半色调 Tile。
  luminanceTileSize(state: DitherState): number {
    return state.halftone.tileSize;
  }

  dispose() {
    this.material.dispose();
  }
}
