import * as THREE from 'three';
import bayerShader from '../shaders/bayer.frag?raw';
import bayer2Url from '../textures/Bayer2.png';
import bayer4Url from '../textures/Bayer4.png';
import bayer8Url from '../textures/Bayer8.png';
import bayer16Url from '../textures/Bayer16.png';
import { DitherEffect, combineShaders } from './DitherEffect';
import type { EffectFrame } from './DitherEffect';
import { createPatternTexture } from './patternTexture';
import { exposurePower } from './exposure';
import type { DitherState } from '../ditherSettings';

const BAYER_LEVELS = [4, 16, 64, 256] as const;
const BAYER_SIZES = [2, 4, 8, 16] as const;

export class BayerEffect extends DitherEffect {
  private readonly textures: THREE.Texture[];

  constructor(onReady: () => void) {
    const textures = [bayer2Url, bayer4Url, bayer8Url, bayer16Url]
      .map((url, index) => createPatternTexture(url, BAYER_SIZES[index], onReady));
    super(combineShaders(bayerShader), {
      uSource: { value: null },
      uBayer: { value: textures[3] },
      uAspect: { value: 1 },
      uTiling: { value: 32 },
      uExposure: { value: 1 },
      uCutOff: { value: 0 },
      uLevels: { value: 256 },
      uClampLow: { value: 0 },
      uClampHigh: { value: 1 },
      uFollowSource: { value: 0 },
    });
    this.textures = textures;
  }

  update(state: DitherState, frame: EffectFrame) {
    const { rank } = state.bayer;
    const uniforms = this.material.uniforms;
    uniforms.uSource.value = frame.source;
    uniforms.uBayer.value = this.textures[rank];
    uniforms.uAspect.value = frame.width / frame.height;
    uniforms.uTiling.value = state.bayer.tilings[rank];
    uniforms.uExposure.value = exposurePower(state.bayer.exposureRaw);
    uniforms.uCutOff.value = state.bayer.cutOff;
    uniforms.uLevels.value = BAYER_LEVELS[rank];
    uniforms.uClampLow.value = state.clampLow;
    uniforms.uClampHigh.value = state.clampHigh;
    uniforms.uFollowSource.value = state.followSourceColor ? 1 : 0;
  }

  dispose() {
    super.dispose();
    this.textures.forEach((texture) => texture.dispose());
  }
}
