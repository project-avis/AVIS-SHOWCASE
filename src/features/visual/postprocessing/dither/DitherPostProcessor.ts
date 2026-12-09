import * as THREE from 'three';
import { LuminancePass } from './LuminancePass';
import { BlueNoiseEffect } from './effects/BlueNoiseEffect';
import { BayerEffect } from './effects/BayerEffect';
import { HalftoneSdfEffect } from './effects/HalftoneSdfEffect';
import { HalftoneAsciiEffect } from './effects/HalftoneAsciiEffect';
import { HalftoneCmykEffect } from './effects/HalftoneCmykEffect';
import { DiffusionEffect } from './effects/DiffusionEffect';
import type { DitherEffect } from './effects/DitherEffect';
import type { DitherState } from './ditherSettings';

type EffectKey = 'blue' | 'bayer' | 'sdf' | 'ascii' | 'cmyk' | 'diffusion';

function resolveEffectKey(state: DitherState): EffectKey {
  if (state.mode === 'halftone') return state.halftone.method;
  return state.mode as EffectKey;
}

export class DitherPostProcessor {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly geometry = new THREE.PlaneGeometry(2, 2);
  private readonly placeholder = new THREE.MeshBasicMaterial({ visible: false });
  private readonly mesh: THREE.Mesh;
  private readonly luminancePass = new LuminancePass();
  private readonly effects = new Map<EffectKey, DitherEffect>();
  private readonly onReady: () => void;
  private readonly getState: () => DitherState;
  private target: THREE.WebGLRenderTarget | null = null;
  private width: number;
  private height: number;
  private sourceWidth: number;
  private sourceHeight: number;

  constructor(renderer: THREE.WebGLRenderer, onTextureReady: () => void, getState: () => DitherState) {
    this.renderer = renderer;
    this.onReady = onTextureReady;
    this.getState = getState;
    this.mesh = new THREE.Mesh(this.geometry, this.placeholder);
    this.scene.add(this.mesh);

    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.width = Math.max(1, size.x);
    this.height = Math.max(1, size.y);
    this.sourceWidth = this.width;
    this.sourceHeight = this.height;
  }

  setSize(width: number, height: number, sourceWidth = width, sourceHeight = height) {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.sourceWidth = Math.max(1, Math.floor(sourceWidth));
    this.sourceHeight = Math.max(1, Math.floor(sourceHeight));
    this.target?.setSize(this.sourceWidth, this.sourceHeight);
  }

  // 渲染源场景并交给当前 effect；输出写入 outputTarget（null 为画布）。返回 false 表示 dither 关闭。
  render(scene: THREE.Scene, camera: THREE.Camera, time: number, outputTarget: THREE.WebGLRenderTarget | null = null) {
    const state = this.getState();
    if (state.mode === 'off') return false;

    const effect = this.ensureEffect(resolveEffectKey(state));
    const sourceTarget = this.ensureTarget();

    this.renderer.setRenderTarget(sourceTarget);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);

    const luminance = effect.requiresLuminance
      ? this.luminancePass.render(
        this.renderer,
        sourceTarget.texture,
        effect.luminanceTileSize(state),
        this.width,
        this.height,
      )
      : null;

    const frame = {
      source: sourceTarget.texture,
      luminance,
      width: this.width,
      height: this.height,
      time,
    };
    effect.update(state, frame);
    effect.render(this.renderer, state, frame);

    this.mesh.material = effect.material;
    this.renderer.setRenderTarget(outputTarget);
    this.renderer.render(this.scene, this.camera);
    return true;
  }

  private ensureEffect(key: EffectKey) {
    const cached = this.effects.get(key);
    if (cached) return cached;
    const effect = this.createEffect(key);
    this.effects.set(key, effect);
    return effect;
  }

  private createEffect(key: EffectKey): DitherEffect {
    switch (key) {
      case 'blue': return new BlueNoiseEffect(this.onReady);
      case 'bayer': return new BayerEffect(this.onReady);
      case 'sdf': return new HalftoneSdfEffect();
      case 'ascii': return new HalftoneAsciiEffect(this.onReady);
      case 'cmyk': return new HalftoneCmykEffect();
      case 'diffusion': return new DiffusionEffect();
    }
  }

  private ensureTarget() {
    if (!this.target) {
      this.target = new THREE.WebGLRenderTarget(this.sourceWidth, this.sourceHeight, {
        depthBuffer: false,
        stencilBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });
      this.target.texture.colorSpace = THREE.NoColorSpace;
    }
    return this.target;
  }

  dispose() {
    this.effects.forEach((effect) => effect.dispose());
    this.effects.clear();
    this.luminancePass.dispose();
    this.target?.dispose();
    this.placeholder.dispose();
    this.geometry.dispose();
  }
}
