import * as THREE from 'three';
import { DitherPostProcessor } from '../postprocessing/dither/DitherPostProcessor';
import type { DitherStore } from '../postprocessing/dither/ditherSettings';
import { fsbgEffects } from '../effectRegistry';
import { getFSBGLayers, subscribeToFSBGLayers } from '../fsbgLayers';
import type { FSBGLayer } from '../fsbgLayers';
import { FSBG_SCENE_TRANSITION_MS } from '../types';
import type { FSBGEffectRuntime, FSBGQuality } from '../types';
import { BLEND_MODE_IDS } from './blendModes';
import type { FSBGBlendMode } from './blendModes';
import { fullscreenVertexShader } from './fullscreenVertex';
import blendFragment from './shaders/blend.frag?raw';
import presentFragment from './shaders/present.frag?raw';
import upscaleFragment from './shaders/upscale.frag?raw';

type LayerSlot = {
  id: number;
  effectName: string;
  blendMode: FSBGBlendMode;
  visible: boolean;
  ditherStore: DitherStore;
  runtime: FSBGEffectRuntime;
  dither: DitherPostProcessor;
  material: THREE.ShaderMaterial;
  scene: THREE.Scene;
  output: THREE.WebGLRenderTarget;
  source: THREE.WebGLRenderTarget | null;
  sourceWidth: number;
  sourceHeight: number;
  elapsed: number;
  previousTimestamp: number;
  frame: number;
  contentDirty: boolean;
  unsubscribe: () => void;
};

type OutgoingStack = {
  slots: LayerSlot[];
  a: THREE.WebGLRenderTarget;
  b: THREE.WebGLRenderTarget;
  startedAt: number;
};

function createEmptyTexture() {
  const texture = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createTarget(width: number, height: number) {
  const target = new THREE.WebGLRenderTarget(Math.max(1, width), Math.max(1, height), {
    depthBuffer: false,
    stencilBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
  target.texture.generateMipmaps = false;
  target.texture.colorSpace = THREE.NoColorSpace;
  return target;
}

// 单 WebGL 上下文内按顺序合成图层：每层独立渲染/dither，再按混合模式叠入图层栈。
export class FSBGCompositor {
  private readonly canvas: HTMLCanvasElement;
  private readonly host: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly quality: FSBGQuality;
  private readonly camera = new THREE.Camera();
  private readonly quadGeometry = new THREE.PlaneGeometry(2, 2);
  private readonly passScene = new THREE.Scene();
  private readonly passMesh: THREE.Mesh;

  private readonly blendMaterial: THREE.ShaderMaterial;
  private readonly copyMaterial: THREE.ShaderMaterial;
  private readonly presentMaterial: THREE.ShaderMaterial;

  private readonly stackA = createTarget(1, 1);
  private readonly stackB = createTarget(1, 1);
  private readonly emptyTexture = createEmptyTexture();

  private slots: LayerSlot[] = [];
  private outgoing: OutgoingStack | null = null;
  private currentStackTexture: THREE.Texture | null = null;
  private outgoingStackTexture: THREE.Texture | null = null;
  private hasPresented = false;
  private displayWidth = 1;
  private displayHeight = 1;
  private pixelRatio = 0;
  private compositeDirty = true;
  private animationFrame = 0;
  private disposed = false;

  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly resizeObserver: ResizeObserver;
  private readonly unsubscribeLayers: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.host = canvas.parentElement ?? canvas;
    this.quality = window.matchMedia('(pointer: coarse)').matches ? 'mobile' : 'desktop';
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: false,
      antialias: false,
      powerPreference: 'low-power',
    });
    this.renderer.setClearColor(0x050505, 1);

    this.blendMaterial = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertexShader,
      fragmentShader: blendFragment,
      uniforms: {
        uBase: { value: null },
        uLayer: { value: null },
        uMode: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.copyMaterial = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertexShader,
      fragmentShader: upscaleFragment,
      uniforms: { uSource: { value: null } },
      depthTest: false,
      depthWrite: false,
    });
    this.presentMaterial = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertexShader,
      fragmentShader: presentFragment,
      uniforms: {
        uStack: { value: null },
        uPrevious: { value: null },
        uMix: { value: 1 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.passMesh = new THREE.Mesh(this.quadGeometry, this.copyMaterial);
    this.passMesh.frustumCulled = false;
    this.passScene.add(this.passMesh);

    this.unsubscribeLayers = subscribeToFSBGLayers(() => this.syncSlots());
    this.syncSlots();

    this.resizeObserver = new ResizeObserver(() => this.applySize());
    this.resizeObserver.observe(this.host);
    window.addEventListener('resize', this.onWindowResize);
    window.visualViewport?.addEventListener('resize', this.onWindowResize);
    this.reducedMotion.addEventListener('change', this.onMotionPreferenceChange);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.requestDraw();
  }

  private syncSlots() {
    const { layers } = getFSBGLayers();
    const next: LayerSlot[] = [];
    let compositeChanged = false;

    for (const layer of layers) {
      const existing = this.slots.find((slot) => slot.id === layer.id);
      if (existing && existing.effectName === layer.effectName && existing.ditherStore === layer.dither) {
        if (existing.blendMode !== layer.blendMode) {
          existing.blendMode = layer.blendMode;
          compositeChanged = true;
        }
        if (existing.visible !== layer.visible) {
          existing.visible = layer.visible;
          // 隐藏期间不渲染；恢复时立即补一帧，并重置计时避免时间跳变。
          if (layer.visible) {
            existing.contentDirty = true;
            existing.previousTimestamp = 0;
          }
          compositeChanged = true;
        }
        next.push(existing);
        continue;
      }

      next.push(this.createSlot(layer));
    }

    const previous = this.slots;
    const removed = previous.filter((slot) => !next.includes(slot));

    // 仅图层结构变化才需要重算目标尺寸；纯混合模式切换只重新合成。
    const structural = next.length !== previous.length || next.some((slot, index) => slot !== previous[index]);
    this.slots = next;
    if (structural) {
      this.applySize(true);
      // 整栈替换做交叉溶解；部分槽位变化（调试增删层）直接释放。
      if (this.hasPresented && previous.length > 0 && removed.length === previous.length) {
        this.startTransition(removed);
      } else {
        removed.forEach((slot) => this.disposeSlot(slot));
      }
    }
    if (structural || compositeChanged) {
      this.compositeDirty = true;
      this.requestDraw();
    }
  }

  private startTransition(slots: LayerSlot[]) {
    this.finishTransition();
    this.outgoing = {
      slots,
      a: createTarget(this.displayWidth, this.displayHeight),
      b: createTarget(this.displayWidth, this.displayHeight),
      startedAt: performance.now(),
    };
    this.outgoingStackTexture = null;
  }

  private finishTransition() {
    if (!this.outgoing) return;
    this.outgoing.slots.forEach((slot) => this.disposeSlot(slot));
    this.outgoing.a.dispose();
    this.outgoing.b.dispose();
    this.outgoing = null;
    this.outgoingStackTexture = null;
  }

  private createSlot(layer: FSBGLayer): LayerSlot {
    const definition = fsbgEffects[layer.effectName];
    if (!definition) throw new Error(`Unknown FSBG effect: ${layer.effectName}`);

    const runtime = definition.createRuntime(this.quality);
    const material = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertexShader,
      fragmentShader: runtime.fragmentShader,
      uniforms: runtime.uniforms,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.quadGeometry, material);
    mesh.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(mesh);

    // 异步贴图就绪回调在槽位创建后才可能触发，需重新渲染该层。
    let slot: LayerSlot;
    const dither = new DitherPostProcessor(
      this.renderer,
      () => {
        slot.contentDirty = true;
        this.invalidate();
      },
      () => layer.dither.getState(),
    );

    slot = {
      id: layer.id,
      effectName: layer.effectName,
      blendMode: layer.blendMode,
      visible: layer.visible,
      ditherStore: layer.dither,
      runtime,
      dither,
      material,
      scene,
      output: createTarget(this.displayWidth, this.displayHeight),
      source: null,
      sourceWidth: this.displayWidth,
      sourceHeight: this.displayHeight,
      elapsed: 0,
      previousTimestamp: 0,
      frame: 0,
      contentDirty: true,
      unsubscribe: () => {},
    };
    slot.unsubscribe = layer.dither.subscribe(() => {
      slot.contentDirty = true;
      this.invalidate();
    });
    return slot;
  }

  private disposeSlot(slot: LayerSlot) {
    slot.unsubscribe();
    slot.dither.dispose();
    slot.runtime.dispose();
    slot.material.dispose();
    slot.output.dispose();
    slot.source?.dispose();
  }

  private computePixelRatio() {
    const devicePixelRatio = window.devicePixelRatio || 1;
    let maximum = 1;
    for (const slot of this.slots) maximum = Math.max(maximum, slot.runtime.quality.maxPixelRatio);
    return Math.min(devicePixelRatio, maximum);
  }

  private sizeSlot(slot: LayerSlot, width: number, height: number, pixelRatio: number) {
    const layerPixelRatio = Math.min(pixelRatio, slot.runtime.quality.maxPixelRatio);
    const sourceWidth = Math.max(1, Math.round(width * layerPixelRatio * slot.runtime.quality.renderScale));
    const sourceHeight = Math.max(1, Math.round(height * layerPixelRatio * slot.runtime.quality.renderScale));
    if (
      slot.sourceWidth !== sourceWidth
      || slot.sourceHeight !== sourceHeight
      || slot.output.width !== this.displayWidth
      || slot.output.height !== this.displayHeight
    ) {
      slot.contentDirty = true;
    }
    slot.sourceWidth = sourceWidth;
    slot.sourceHeight = sourceHeight;
    slot.output.setSize(this.displayWidth, this.displayHeight);
    slot.source?.setSize(sourceWidth, sourceHeight);
    slot.dither.setSize(this.displayWidth, this.displayHeight, sourceWidth, sourceHeight);
  }

  private applySize(force = false) {
    const bounds = this.host.getBoundingClientRect();
    const width = Math.round(bounds.width) || window.innerWidth;
    const height = Math.round(bounds.height) || window.innerHeight;
    if (!width || !height) return;

    const pixelRatio = this.computePixelRatio();
    const bufferWidth = Math.max(1, Math.round(width * pixelRatio));
    const bufferHeight = Math.max(1, Math.round(height * pixelRatio));
    if (!force && bufferWidth === this.displayWidth && bufferHeight === this.displayHeight && pixelRatio === this.pixelRatio) return;

    this.pixelRatio = pixelRatio;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.displayWidth = Math.max(1, Math.round(size.x));
    this.displayHeight = Math.max(1, Math.round(size.y));

    for (const slot of this.slots) this.sizeSlot(slot, width, height, pixelRatio);
    if (this.outgoing) {
      for (const slot of this.outgoing.slots) this.sizeSlot(slot, width, height, pixelRatio);
      this.outgoing.a.setSize(this.displayWidth, this.displayHeight);
      this.outgoing.b.setSize(this.displayWidth, this.displayHeight);
    }

    this.stackA.setSize(this.displayWidth, this.displayHeight);
    this.stackB.setSize(this.displayWidth, this.displayHeight);
    this.compositeDirty = true;
    this.invalidate();
  }

  private allSlots() {
    return this.outgoing ? [...this.slots, ...this.outgoing.slots] : this.slots;
  }

  private ensureSource(slot: LayerSlot) {
    if (!slot.source) slot.source = createTarget(slot.sourceWidth, slot.sourceHeight);
    return slot.source;
  }

  private renderSlot(slot: LayerSlot, now: number, animate: boolean) {
    if (animate) {
      const interval = 1000 / slot.runtime.quality.maxFps;
      const steps = Math.max(1, Math.floor((now - slot.previousTimestamp) / interval));
      slot.previousTimestamp += steps * interval;
      slot.elapsed += (steps * interval / 1000) * slot.runtime.timeScale;
    }

    const timeUniform = slot.runtime.uniforms.uTime;
    if (timeUniform) timeUniform.value = slot.elapsed;
    const resolutionUniform = slot.runtime.uniforms.uResolution;
    if (resolutionUniform?.value instanceof THREE.Vector2) {
      resolutionUniform.value.set(slot.sourceWidth, slot.sourceHeight);
    }

    slot.runtime.onElapsed?.(slot.elapsed);
    slot.runtime.onFrame?.({
      renderer: this.renderer,
      width: slot.sourceWidth,
      height: slot.sourceHeight,
      elapsed: slot.elapsed,
      frame: slot.frame++,
    });

    if (slot.ditherStore.getState().mode !== 'off') {
      slot.dither.render(slot.scene, this.camera, slot.elapsed, slot.output);
    } else {
      const source = this.ensureSource(slot);
      this.renderer.setRenderTarget(source);
      this.renderer.render(slot.scene, this.camera);
      this.passMesh.material = this.copyMaterial;
      this.copyMaterial.uniforms.uSource.value = source.texture;
      this.renderer.setRenderTarget(slot.output);
      this.renderer.render(this.passScene, this.camera);
    }

    this.renderer.setRenderTarget(null);
    slot.contentDirty = false;
    this.compositeDirty = true;
  }

  private present(current: THREE.Texture | null, previous: THREE.Texture | null, mix: number) {
    this.presentMaterial.uniforms.uStack.value = current ?? this.emptyTexture;
    this.presentMaterial.uniforms.uPrevious.value = previous ?? this.emptyTexture;
    this.presentMaterial.uniforms.uMix.value = mix;
    this.passMesh.material = this.presentMaterial;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.passScene, this.camera);
    this.hasPresented = true;
  }

  private composite(now: number, recompose: boolean) {
    if (recompose) {
      this.currentStackTexture = this.compositeStack(this.slots, this.stackA, this.stackB);
      this.outgoingStackTexture = this.outgoing
        ? this.compositeStack(this.outgoing.slots, this.outgoing.a, this.outgoing.b)
        : null;
    }

    if (!this.outgoing) {
      this.present(this.currentStackTexture, null, 1);
      return;
    }

    const progress = Math.min(1, (now - this.outgoing.startedAt) / FSBG_SCENE_TRANSITION_MS);
    this.present(this.currentStackTexture, this.outgoingStackTexture, progress);
    if (progress >= 1) this.finishTransition();
  }

  private compositeStack(slots: LayerSlot[], a: THREE.WebGLRenderTarget, b: THREE.WebGLRenderTarget): THREE.Texture | null {
    let first: LayerSlot | null = null;
    let base: THREE.WebGLRenderTarget | null = null;
    let visibleCount = 0;

    for (const slot of slots) {
      if (!slot.visible) continue;
      visibleCount += 1;
      if (!first) {
        first = slot;
        continue;
      }
      // 只有第二层出现时才需要把首层复制进栈缓冲。
      if (!base) {
        this.copyMaterial.uniforms.uSource.value = first.output.texture;
        this.passMesh.material = this.copyMaterial;
        this.renderer.setRenderTarget(a);
        this.renderer.render(this.passScene, this.camera);
        base = a;
      }
      const target: THREE.WebGLRenderTarget = base === a ? b : a;
      this.blendMaterial.uniforms.uBase.value = base.texture;
      this.blendMaterial.uniforms.uLayer.value = slot.output.texture;
      this.blendMaterial.uniforms.uMode.value = BLEND_MODE_IDS[slot.blendMode];
      this.passMesh.material = this.blendMaterial;
      this.renderer.setRenderTarget(target);
      this.renderer.render(this.passScene, this.camera);
      base = target;
    }

    return visibleCount ? (base ? base.texture : first!.output.texture) : null;
  }

  private renderDueSlots(slots: LayerSlot[], now: number, reduced: boolean) {
    let rendered = false;
    for (const slot of slots) {
      if (!slot.visible) continue;
      const interval = 1000 / slot.runtime.quality.maxFps;
      if (!slot.previousTimestamp) slot.previousTimestamp = now - interval;
      const due = !reduced && now - slot.previousTimestamp >= interval;
      if (!slot.contentDirty && !due) continue;
      this.renderSlot(slot, now, due);
      rendered = true;
    }
    return rendered;
  }

  private frameCallback = (now: number) => {
    this.animationFrame = 0;
    if (this.disposed || document.hidden) return;

    const reduced = this.reducedMotion.matches;
    let changed = this.compositeDirty;
    if (this.renderDueSlots(this.slots, now, reduced)) changed = true;
    if (this.outgoing && this.renderDueSlots(this.outgoing.slots, now, reduced)) changed = true;

    // 过渡期间即使没有新渲染也要逐帧推进 uMix。
    if (changed || this.outgoing) {
      this.composite(now, changed);
      this.compositeDirty = false;
    }

    if (!reduced || this.outgoing) this.requestDraw();
  };

  private requestDraw() {
    if (this.disposed || this.animationFrame || document.hidden) return;
    this.animationFrame = window.requestAnimationFrame(this.frameCallback);
  }

  private invalidate() {
    this.compositeDirty = true;
    this.requestDraw();
  }

  private readonly onWindowResize = () => this.applySize();

  private readonly onVisibilityChange = () => {
    if (document.hidden) {
      if (this.animationFrame) {
        window.cancelAnimationFrame(this.animationFrame);
        this.animationFrame = 0;
      }
      return;
    }
    this.requestDraw();
  };

  private readonly onMotionPreferenceChange = () => {
    if (this.reducedMotion.matches) {
      if (this.animationFrame) {
        window.cancelAnimationFrame(this.animationFrame);
        this.animationFrame = 0;
      }
      this.allSlots().forEach((slot) => { slot.contentDirty = true; });
    } else {
      const now = performance.now();
      this.allSlots().forEach((slot) => {
        slot.previousTimestamp = now - 1000 / slot.runtime.quality.maxFps;
      });
    }
    this.requestDraw();
  };

  dispose() {
    this.disposed = true;
    if (this.animationFrame) window.cancelAnimationFrame(this.animationFrame);
    this.animationFrame = 0;
    this.unsubscribeLayers();
    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.onWindowResize);
    window.visualViewport?.removeEventListener('resize', this.onWindowResize);
    this.reducedMotion.removeEventListener('change', this.onMotionPreferenceChange);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.finishTransition();
    this.slots.forEach((slot) => this.disposeSlot(slot));
    this.slots = [];
    this.emptyTexture.dispose();
    this.quadGeometry.dispose();
    this.blendMaterial.dispose();
    this.copyMaterial.dispose();
    this.presentMaterial.dispose();
    this.stackA.dispose();
    this.stackB.dispose();
    this.renderer.dispose();
    this.canvas.width = 1;
    this.canvas.height = 1;
  }
}
