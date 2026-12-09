import * as THREE from 'three';
import cmykShader from '../shaders/halftone/cmyk.frag?raw';
import { HalftoneEffect, combineHalftoneShader } from './HalftoneEffect';
import type { EffectFrame } from './DitherEffect';
import type { DitherState } from '../ditherSettings';

export class HalftoneCmykEffect extends HalftoneEffect {
  constructor() {
    super(combineHalftoneShader(cmykShader), {
      uLuminance: { value: null },
      uTime: { value: 0 },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uTileSize: { value: 8 },
      uAlign: { value: 0 },
      uShape: { value: 0 },
      uExposure: { value: 1 },
      uApplyLum: { value: 1 },
      uClampLow: { value: 0 },
      uClampHigh: { value: 1 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
    });
  }

  protected updateEffect(state: DitherState, frame: EffectFrame) {
    const uniforms = this.material.uniforms;
    uniforms.uSource.value = frame.source;
    uniforms.uTime.value = frame.time;
    uniforms.uShape.value = state.halftone.shape;
  }
}
