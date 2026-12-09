import * as THREE from 'three';
import { DitherEffect, combineShaders } from './DitherEffect';
import type { EffectFrame } from './DitherEffect';
import { exposurePower } from './exposure';
import halftoneCommonShader from '../shaders/halftone/common.glsl?raw';
import type { DitherState } from '../ditherSettings';

export function combineHalftoneShader(effectShader: string) {
  return combineShaders(halftoneCommonShader, effectShader);
}

function tintColor(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

export abstract class HalftoneEffect extends DitherEffect {
  constructor(fragmentShader: string, uniforms: Record<string, THREE.IUniform>) {
    super(
      fragmentShader,
      { uSource: { value: null }, uFollowSource: { value: 0 }, uLift: { value: 0 }, ...uniforms },
      { requiresLuminance: true },
    );
  }

  update(state: DitherState, frame: EffectFrame) {
    const uniforms = this.material.uniforms;
    uniforms.uSource.value = frame.source;
    uniforms.uFollowSource.value = state.followSourceColor ? 1 : 0;
    uniforms.uLuminance.value = frame.luminance;
    uniforms.uResolution.value.set(frame.width, frame.height);
    uniforms.uTileSize.value = state.halftone.tileSize;
    uniforms.uAlign.value = state.halftone.align;
    uniforms.uExposure.value = exposurePower(state.halftone.exposureRaw);
    uniforms.uLift.value = state.halftone.lift;
    uniforms.uApplyLum.value = state.halftone.applyLum ? 1 : 0;
    uniforms.uClampLow.value = state.clampLow;
    uniforms.uClampHigh.value = state.clampHigh;
    const tint = tintColor(state.halftone.tint);
    uniforms.uTint.value.set(tint[0], tint[1], tint[2]);
    this.updateEffect(state, frame);
  }

  protected abstract updateEffect(state: DitherState, frame: EffectFrame): void;
}
