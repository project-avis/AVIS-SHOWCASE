import * as THREE from 'three';
import blueNoiseShader from '../shaders/blueNoise.frag?raw';
import blueNoiseUrl from '../textures/BlueNoise.png';
import { DitherEffect, combineShaders } from './DitherEffect';
import type { EffectFrame } from './DitherEffect';
import { createPatternTexture } from './patternTexture';
import { exposurePower } from './exposure';
import type { DitherState } from '../ditherSettings';

export class BlueNoiseEffect extends DitherEffect {
  private readonly texture: THREE.Texture;

  constructor(onReady: () => void) {
    const texture = createPatternTexture(blueNoiseUrl, 128, onReady);
    super(combineShaders(blueNoiseShader), {
      uSource: { value: null },
      uNoise: { value: texture },
      uAspect: { value: 1 },
      uTiling: { value: 10 },
      uExposure: { value: 1 },
      uCutOff: { value: 0 },
      uClampLow: { value: 0 },
      uClampHigh: { value: 1 },
      uFollowSource: { value: 0 },
    });
    this.texture = texture;
  }

  update(state: DitherState, frame: EffectFrame) {
    const uniforms = this.material.uniforms;
    uniforms.uSource.value = frame.source;
    uniforms.uAspect.value = frame.width / frame.height;
    uniforms.uTiling.value = state.noise.tiling;
    uniforms.uExposure.value = exposurePower(state.noise.exposureRaw);
    uniforms.uCutOff.value = state.noise.cutOff;
    uniforms.uClampLow.value = state.clampLow;
    uniforms.uClampHigh.value = state.clampHigh;
    uniforms.uFollowSource.value = state.followSourceColor ? 1 : 0;
  }

  dispose() {
    super.dispose();
    this.texture.dispose();
  }
}
