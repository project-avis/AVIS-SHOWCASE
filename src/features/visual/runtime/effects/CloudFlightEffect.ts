import * as THREE from 'three';
import effectConfig from '../../Effect/CloudFlight/effect.json';
import fragmentShader from '../../Effect/CloudFlight/main.shader?raw';
import type { FSBGEffectRuntime, FSBGQuality } from '../../types';

const NOISE_SIZE = 256;

function mulberry32(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// 固定种子的 256x256 RGBA 随机图：n3D 依赖双线性插值采样，无需 mipmap。
function createNoiseTexture() {
  const random = mulberry32(0x5eedc10d);
  const data = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.floor(random() * 256);

  const texture = new THREE.DataTexture(data, NOISE_SIZE, NOISE_SIZE, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

type ModeUniforms = {
  uModeA: THREE.IUniform<number>;
  uModeB: THREE.IUniform<number>;
  uMorph: THREE.IUniform<number>;
};

function createModeCycle(pool: readonly number[], intervalMin: number, intervalMax: number, duration: number) {
  if (!pool.length) throw new Error('CloudFlight requires at least one arrangement mode.');

  const randomInterval = () => intervalMin + Math.random() * (intervalMax - intervalMin);
  let current = pool[0];
  let next = current;
  let morph = 0;
  let transitionStart = 0;
  let transitionEnd = 0;
  let nextSwitch = randomInterval();

  return (elapsed: number, uniforms: ModeUniforms) => {
    if (transitionEnd > 0) {
      if (elapsed >= transitionEnd) {
        current = next;
        morph = 0;
        transitionEnd = 0;
        nextSwitch = elapsed + randomInterval();
      } else {
        const progress = (elapsed - transitionStart) / duration;
        morph = progress * progress * (3 - 2 * progress);
      }
    } else if (elapsed >= nextSwitch) {
      let candidate = pool[Math.floor(Math.random() * pool.length)];
      while (candidate === current && pool.length > 1) candidate = pool[Math.floor(Math.random() * pool.length)];
      next = candidate;
      morph = 0;
      transitionStart = elapsed;
      transitionEnd = elapsed + duration;
    }

    uniforms.uModeA.value = current;
    uniforms.uModeB.value = next;
    uniforms.uMorph.value = morph;
  };
}

export function createCloudFlightRuntime(quality: FSBGQuality): FSBGEffectRuntime {
  const controls = effectConfig.controls;
  const noise = createNoiseTexture();
  const modeUniforms: ModeUniforms = {
    uModeA: { value: controls.modePool[0] },
    uModeB: { value: controls.modePool[0] },
    uMorph: { value: 0 },
  };
  const updateModes = createModeCycle(controls.modePool, controls.intervalMin, controls.intervalMax, controls.transitionDuration);

  return {
    fragmentShader,
    quality: {
      maxPixelRatio: controls.maxPixelRatio[quality],
      renderScale: controls.renderScale[quality],
      maxFps: controls.maxFps[quality],
    },
    timeScale: controls.timeScale,
    uniforms: {
      uTime: { value: 0 },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uNoise: { value: noise },
      uRaySteps: { value: controls.raySteps[quality] },
      uModeA: modeUniforms.uModeA,
      uModeB: modeUniforms.uModeB,
      uMorph: modeUniforms.uMorph,
    },
    onElapsed: (elapsed) => updateModes(elapsed, modeUniforms),
    dispose: () => noise.dispose(),
  };
}
