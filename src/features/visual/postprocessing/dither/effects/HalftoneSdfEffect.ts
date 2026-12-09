import * as THREE from 'three';
import sdfShader from '../shaders/halftone/sdf.frag?raw';
import { HalftoneEffect, combineHalftoneShader } from './HalftoneEffect';
import type { DitherState } from '../ditherSettings';

export class HalftoneSdfEffect extends HalftoneEffect {
  constructor() {
    super(combineHalftoneShader(sdfShader), {
      uLuminance: { value: null },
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

  protected updateEffect(state: DitherState) {
    this.material.uniforms.uShape.value = state.halftone.shape;
  }
}
