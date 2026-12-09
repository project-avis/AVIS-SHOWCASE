import * as THREE from 'three';
import asciiShader from '../shaders/halftone/ascii.frag?raw';
import { HalftoneEffect, combineHalftoneShader } from './HalftoneEffect';
import { buildAsciiAtlas } from './asciiAtlas';
import type { AsciiAtlas } from './asciiAtlas';
import type { DitherState } from '../ditherSettings';

export class HalftoneAsciiEffect extends HalftoneEffect {
  private atlas: AsciiAtlas | null = null;
  private atlasKey = '';
  private readonly onReady: () => void;

  constructor(onReady: () => void) {
    super(combineHalftoneShader(asciiShader), {
      uLuminance: { value: null },
      uAtlas: { value: null },
      uLookup: { value: null },
      uRows: { value: 1 },
      uMargin: { value: new THREE.Vector4() },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uTileSize: { value: 8 },
      uAlign: { value: 0 },
      uExposure: { value: 1 },
      uApplyLum: { value: 1 },
      uClampLow: { value: 0 },
      uClampHigh: { value: 1 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
    });
    this.onReady = onReady;

    // Canvas 不会等待 webfont；加载完成后重建图集，避免永久缓存回退字体。
    void document.fonts.load('16px "Pixel"').then(() => {
      this.atlasKey = '';
      this.onReady();
    });
  }

  protected updateEffect(state: DitherState) {
    const { text, fontSize, inverse, margins } = state.halftone.ascii;
    const key = `${text}|${fontSize}|${inverse}|${state.halftone.linearized}`;
    if (key !== this.atlasKey) {
      this.disposeAtlas();
      this.atlas = buildAsciiAtlas(text, fontSize, inverse, state.halftone.linearized);
      this.atlasKey = key;
      const uniforms = this.material.uniforms;
      uniforms.uAtlas.value = this.atlas.texture;
      uniforms.uLookup.value = this.atlas.lookup;
      uniforms.uRows.value = this.atlas.rows;
    }
    this.material.uniforms.uMargin.value.set(margins[0], margins[1], margins[2], margins[3]);
  }

  dispose() {
    super.dispose();
    this.disposeAtlas();
  }

  private disposeAtlas() {
    this.atlas?.texture.dispose();
    this.atlas?.lookup.dispose();
    this.atlas = null;
  }
}
