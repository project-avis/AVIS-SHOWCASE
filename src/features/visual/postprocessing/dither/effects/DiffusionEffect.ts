import * as THREE from 'three';
import fullscreenVertexShader from '../shaders/fullscreen.vert?raw';
import diffuseShader from '../shaders/diffusion/diffuse.frag?raw';
import quantizeShader from '../shaders/diffusion/quantize.frag?raw';
import finalShader from '../shaders/diffusion/final.frag?raw';
import { DitherEffect, combineShaders } from './DitherEffect';
import type { EffectFrame } from './DitherEffect';
import type { DiffusionKernel, DitherState } from '../ditherSettings';
import { exposurePower } from './exposure';

const MAX_TAPS = 24;

type Kernel = Readonly<{
  dirX: readonly number[];
  dirY: readonly number[];
  weights: readonly number[];
}>;

// 对应 Unity DitherHelper.DiffusionModes；dir 表示误差传播方向。
const KERNELS: Record<DiffusionKernel, Kernel> = {
  'floyd-steinberg': {
    dirX: [1, -1, 0, 1],
    dirY: [0, 1, 1, 1],
    weights: [7 / 16, 3 / 16, 5 / 16, 1 / 16],
  },
  'jarvis-judice-ninke': {
    dirX: [1, 2, -2, -1, 0, 1, 2, -2, -1, 0, 1, 2],
    dirY: [0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2],
    weights: [7, 5, 3, 5, 7, 5, 3, 1, 3, 5, 3, 1].map((weight) => weight / 48),
  },
  atkinson: {
    dirX: [1, 2, -1, 0, 1, 0],
    dirY: [0, 0, 1, 1, 1, 2],
    weights: [1 / 8, 1 / 8, 1 / 8, 1 / 8, 1 / 8, 1 / 8],
  },
  werness: {
    dirX: [-2, -1, 0, 1, 2, -2, -1, 0, 1, 2, -2, -1, 1, 2, -2, -1, 0, 1, 2, -2, -1, 0, 1, 2],
    dirY: [-2, -2, -2, -2, -2, -1, -1, -1, -1, -1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2],
    weights: [1, 4, 7, 4, 1, 4, 16, 26, 16, 4, 7, 26, 26, 7, 4, 16, 26, 16, 4, 1, 4, 7, 4, 1].map((weight) => weight / 232),
  },
};

// 多轮迭代误差扩散：误差贴图跨帧保留，每帧按 Times 迭代（Unity Diffusion Pass）。
export class DiffusionEffect extends DitherEffect {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly geometry = new THREE.PlaneGeometry(2, 2);
  private readonly quad: THREE.Mesh;
  private readonly diffuseMaterial: THREE.ShaderMaterial;
  private readonly quantizeMaterial: THREE.ShaderMaterial;
  private stateTargetA: THREE.WebGLRenderTarget | null = null;
  private stateTargetB: THREE.WebGLRenderTarget | null = null;
  private diffusedTarget: THREE.WebGLRenderTarget | null = null;
  private targetKey = '';
  private kernelKey: DiffusionKernel | null = null;
  private frameIndex = 0;

  constructor() {
    super(combineShaders(finalShader), {
      uDiffusion: { value: null },
      uSource: { value: null },
      uFollowSource: { value: 0 },
      uClampLow: { value: 0 },
      uClampHigh: { value: 1 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
    }, { requiresLuminance: true });

    this.quad = new THREE.Mesh(this.geometry, this.material);
    this.scene.add(this.quad);

    this.diffuseMaterial = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertexShader,
      fragmentShader: diffuseShader,
      uniforms: {
        uError: { value: null },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uDirX: { value: new Float32Array(MAX_TAPS) },
        uDirY: { value: new Float32Array(MAX_TAPS) },
        uWeights: { value: new Float32Array(MAX_TAPS) },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.quantizeMaterial = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertexShader,
      fragmentShader: quantizeShader,
      uniforms: {
        uDiffused: { value: null },
        uPrev: { value: null },
        uLuminance: { value: null },
        uExposure: { value: 1 },
        uLevels: { value: 2 },
        uTemporal: { value: 0 },
        uSparseness: { value: 4 },
        uFrame: { value: 0 },
        uGridSize: { value: new THREE.Vector2(1, 1) },
      },
      depthTest: false,
      depthWrite: false,
    });
  }

  luminanceTileSize(state: DitherState) {
    return state.diffusion.tileSize;
  }

  update(state: DitherState, frame: EffectFrame) {
    const uniforms = this.material.uniforms;
    uniforms.uSource.value = frame.source;
    uniforms.uFollowSource.value = state.followSourceColor ? 1 : 0;
    uniforms.uClampLow.value = state.clampLow;
    uniforms.uClampHigh.value = state.clampHigh;
    const tint = Number.parseInt(state.diffusion.tint.slice(1), 16);
    uniforms.uTint.value.set(((tint >> 16) & 255) / 255, ((tint >> 8) & 255) / 255, (tint & 255) / 255);
  }

  render(renderer: THREE.WebGLRenderer, state: DitherState, frame: EffectFrame) {
    const tile = Math.max(1, Math.round(state.diffusion.tileSize));
    const width = Math.max(1, Math.ceil(frame.width / tile));
    const height = Math.max(1, Math.ceil(frame.height / tile));
    this.ensureTargets(renderer, width, height);

    if (this.kernelKey !== state.diffusion.kernel) {
      this.writeKernel(KERNELS[state.diffusion.kernel]);
      this.kernelKey = state.diffusion.kernel;
    }

    const sparseness = Math.max(2, Math.min(5, Math.round(state.diffusion.sparseness)));
    const quantizeUniforms = this.quantizeMaterial.uniforms;
    quantizeUniforms.uLuminance.value = frame.luminance;
    quantizeUniforms.uExposure.value = exposurePower(state.diffusion.exposureRaw);
    quantizeUniforms.uLevels.value = state.diffusion.levels;
    quantizeUniforms.uTemporal.value = state.diffusion.temporal ? 1 : 0;
    quantizeUniforms.uSparseness.value = sparseness;
    quantizeUniforms.uFrame.value = this.frameIndex % (sparseness * sparseness);
    quantizeUniforms.uGridSize.value.set(width, height);
    this.frameIndex += 1;

    const diffuseUniforms = this.diffuseMaterial.uniforms;
    diffuseUniforms.uTexel.value.set(1 / width, 1 / height);

    let prev = this.stateTargetA!;
    let next = this.stateTargetB!;
    const times = Math.max(1, Math.min(10, Math.round(state.diffusion.times)));
    for (let i = 0; i < times; i++) {
      diffuseUniforms.uError.value = prev.texture;
      this.quad.material = this.diffuseMaterial;
      renderer.setRenderTarget(this.diffusedTarget);
      renderer.render(this.scene, this.camera);

      quantizeUniforms.uDiffused.value = this.diffusedTarget!.texture;
      quantizeUniforms.uPrev.value = prev.texture;
      this.quad.material = this.quantizeMaterial;
      renderer.setRenderTarget(next);
      renderer.render(this.scene, this.camera);
      [prev, next] = [next, prev];
    }
    this.stateTargetA = prev;
    this.stateTargetB = next;

    this.quad.material = this.material;
    renderer.setRenderTarget(null);
    this.material.uniforms.uDiffusion.value = prev.texture;
  }

  private ensureTargets(renderer: THREE.WebGLRenderer, width: number, height: number) {
    const key = `${width}x${height}`;
    if (this.stateTargetA && key === this.targetKey) return;
    this.targetKey = key;
    this.stateTargetA?.dispose();
    this.stateTargetB?.dispose();
    this.diffusedTarget?.dispose();
    this.stateTargetA = this.createTarget(width, height);
    this.stateTargetB = this.createTarget(width, height);
    this.diffusedTarget = this.createTarget(width, height);

    // 新贴图内容是未定义的；Temporal 会沿用“上一帧”的像素，必须先清零。
    const previousColor = renderer.getClearColor(new THREE.Color());
    const previousAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    for (const target of [this.stateTargetA, this.stateTargetB, this.diffusedTarget]) {
      renderer.setRenderTarget(target);
      renderer.clear(true, false, false);
    }
    renderer.setClearColor(previousColor, previousAlpha);
    renderer.setRenderTarget(null);
  }

  private createTarget(width: number, height: number) {
    const target = new THREE.WebGLRenderTarget(width, height, {
      depthBuffer: false,
      stencilBuffer: false,
      format: THREE.RGFormat,
      type: THREE.HalfFloatType,
      // 误差贴图存的是二值/多档量化结果，线性过滤会把黑白插值成灰色蠕虫并制造大尺度漂移。
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    target.texture.colorSpace = THREE.NoColorSpace;
    return target;
  }

  private writeKernel(kernel: Kernel) {
    const uniforms = this.diffuseMaterial.uniforms;
    const dirX = uniforms.uDirX.value as Float32Array;
    const dirY = uniforms.uDirY.value as Float32Array;
    const weights = uniforms.uWeights.value as Float32Array;
    dirX.fill(0);
    dirY.fill(0);
    weights.fill(0);
    kernel.dirX.forEach((value, index) => { dirX[index] = value; });
    kernel.dirY.forEach((value, index) => { dirY[index] = value; });
    kernel.weights.forEach((value, index) => { weights[index] = value; });
  }

  dispose() {
    super.dispose();
    this.stateTargetA?.dispose();
    this.stateTargetB?.dispose();
    this.diffusedTarget?.dispose();
    this.diffuseMaterial.dispose();
    this.quantizeMaterial.dispose();
    this.geometry.dispose();
  }
}
