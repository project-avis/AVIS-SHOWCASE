import * as THREE from 'three';
import effectConfig from '../../Effect/MorningCommute/effect.json';
import commonShader from '../../Effect/MorningCommute/common.shader?raw';
import bufferAShader from '../../Effect/MorningCommute/bufferA.shader?raw';
import bufferBShader from '../../Effect/MorningCommute/bufferB.shader?raw';
import bufferCShader from '../../Effect/MorningCommute/bufferC.shader?raw';
import imageShader from '../../Effect/MorningCommute/main.shader?raw';
import blueNoiseUrl from '../../Effect/MorningCommute/BlueNoise.png';
import type { FSBGEffectRuntime, FSBGFrameContext, FSBGQuality } from '../../types';
import { fullscreenVertexShader } from '../fullscreenVertex';

const NOISE_SIZE = 128;

// 占位尺寸必须与真实贴图一致：WebGL2 的 texStorage2D 在首次上传时固定存储大小。
function createBlueNoiseTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = NOISE_SIZE;
  canvas.height = NOISE_SIZE;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = 'rgb(128, 128, 128)';
    context.fillRect(0, 0, NOISE_SIZE, NOISE_SIZE);
  }

  const texture = new THREE.Texture<HTMLCanvasElement | HTMLImageElement>(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;

  new THREE.TextureLoader().load(blueNoiseUrl, (loaded) => {
    texture.image = loaded.image;
    texture.needsUpdate = true;
  });
  return texture;
}

// 中间 pass 保存距离与颜色，半浮点精度足够，避免 RGBA8 截断误差。
function createTarget(width: number, height: number) {
  const target = new THREE.WebGLRenderTarget(width, height, {
    depthBuffer: false,
    stencilBuffer: false,
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
  target.texture.generateMipmaps = false;
  target.texture.colorSpace = THREE.NoColorSpace;
  return target;
}

type Targets = {
  a: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  b: THREE.WebGLRenderTarget;
  c: THREE.WebGLRenderTarget;
};

export function createMorningCommuteRuntime(quality: FSBGQuality): FSBGEffectRuntime {
  const controls = effectConfig.controls;
  const resolution = new THREE.Vector2(1, 1);
  const noise = createBlueNoiseTexture();

  const passAUniforms = {
    uTime: { value: 0 },
    uResolution: { value: resolution },
    uPrev: { value: null as THREE.Texture | null },
    uBlueNoise: { value: noise },
    uFrame: { value: 0 },
    uRaySteps: { value: controls.raySteps[quality] },
    uSunIntensity: { value: controls.sunIntensity },
  };
  const passBUniforms = {
    uTime: { value: 0 },
    uResolution: { value: resolution },
    uPassA: { value: null as THREE.Texture | null },
    uShadowSteps: { value: controls.shadowSteps[quality] },
  };
  const passCUniforms = {
    uResolution: { value: resolution },
    uPassA: { value: null as THREE.Texture | null },
  };
  const imageUniforms = {
    uTime: { value: 0 },
    uResolution: { value: resolution },
    uPassB: { value: null as THREE.Texture | null },
    uPassC: { value: null as THREE.Texture | null },
    uLightRayIntensity: { value: controls.lightRayIntensity },
    uBrightness: { value: controls.brightness },
  };

  const createMaterial = (passShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({
    vertexShader: fullscreenVertexShader,
    fragmentShader: `${commonShader}\n${passShader}`,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });
  const passAMaterial = createMaterial(bufferAShader, passAUniforms);
  const passBMaterial = createMaterial(bufferBShader, passBUniforms);
  const passCMaterial = createMaterial(bufferCShader, passCUniforms);

  const quadScene = new THREE.Scene();
  const quadCamera = new THREE.Camera();
  const quadGeometry = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(quadGeometry, passAMaterial);
  quad.frustumCulled = false;
  quadScene.add(quad);

  let targets: Targets | null = null;
  let targetWidth = 0;
  let targetHeight = 0;
  let aIndex = 0;

  const clearTarget = (renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) => {
    const previousTarget = renderer.getRenderTarget();
    const previousColor = renderer.getClearColor(new THREE.Color());
    const previousAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.setClearColor(previousColor, previousAlpha);
    renderer.setRenderTarget(previousTarget);
  };

  const ensureTargets = (renderer: THREE.WebGLRenderer, width: number, height: number): Targets => {
    if (targets && targetWidth === width && targetHeight === height) return targets;
    if (targets) {
      targets.a.forEach((target) => target.dispose());
      targets.b.dispose();
      targets.c.dispose();
    }
    targets = {
      a: [createTarget(width, height), createTarget(width, height)],
      b: createTarget(width, height),
      c: createTarget(width, height),
    };
    targetWidth = width;
    targetHeight = height;
    aIndex = 0;
    targets.a.forEach((target) => clearTarget(renderer, target));
    clearTarget(renderer, targets.b);
    clearTarget(renderer, targets.c);
    return targets;
  };

  const onFrame = ({ renderer, width, height, elapsed, frame }: FSBGFrameContext) => {
    const active = ensureTargets(renderer, width, height);
    const readA = active.a[aIndex];
    const writeA = active.a[aIndex ^ 1];

    passAUniforms.uTime.value = elapsed;
    passAUniforms.uPrev.value = readA.texture;
    passAUniforms.uFrame.value = frame;
    quad.material = passAMaterial;
    renderer.setRenderTarget(writeA);
    renderer.render(quadScene, quadCamera);

    passBUniforms.uTime.value = elapsed;
    passBUniforms.uPassA.value = writeA.texture;
    quad.material = passBMaterial;
    renderer.setRenderTarget(active.b);
    renderer.render(quadScene, quadCamera);

    passCUniforms.uPassA.value = writeA.texture;
    quad.material = passCMaterial;
    renderer.setRenderTarget(active.c);
    renderer.render(quadScene, quadCamera);

    imageUniforms.uPassB.value = active.b.texture;
    imageUniforms.uPassC.value = active.c.texture;

    aIndex ^= 1;
  };

  return {
    fragmentShader: `${commonShader}\n${imageShader}`,
    quality: {
      maxPixelRatio: controls.maxPixelRatio[quality],
      renderScale: controls.renderScale[quality],
      maxFps: controls.maxFps[quality],
    },
    timeScale: controls.timeScale,
    uniforms: imageUniforms,
    onFrame,
    dispose: () => {
      targets?.a.forEach((target) => target.dispose());
      targets?.b.dispose();
      targets?.c.dispose();
      passAMaterial.dispose();
      passBMaterial.dispose();
      passCMaterial.dispose();
      quadGeometry.dispose();
      noise.dispose();
    },
  };
}
