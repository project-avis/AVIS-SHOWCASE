import * as THREE from 'three';
import effectConfig from '../../Effect/BeneathOcean/effect.json';
import fragmentShader from '../../Effect/BeneathOcean/main.shader?raw';
import type { FSBGEffectRuntime, FSBGQuality } from '../../types';

function color(value: number[]) {
  return new THREE.Vector3(value[0], value[1], value[2]);
}

export function createBeneathOceanRuntime(quality: FSBGQuality): FSBGEffectRuntime {
  const controls = effectConfig.controls;

  return {
    fragmentShader,
    quality: {
      maxPixelRatio: controls.maxPixelRatio[quality],
      renderScale: controls.renderScale[quality],
      maxFps: controls.maxFps[quality],
    },
    timeScale: controls.waveSpeed,
    uniforms: {
      uTime: { value: 0 },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uRaySteps: { value: controls.raySteps[quality] },
      uWaveOctaves: { value: controls.waveOctaves[quality] },
      uFbmOctaves: { value: controls.fbmOctaves[quality] },
      uWaveAmplitude: { value: controls.waveAmplitude },
      uLightShaftIntensity: { value: controls.lightShaftIntensity },
      uBubbleIntensity: { value: controls.bubbleIntensity },
      uBubbleScale: { value: controls.bubbleScale },
      uVignetteIntensity: { value: controls.vignetteIntensity },
      uSeaColor: { value: color(controls.seaColor) },
      uHighlightColor: { value: color(controls.highlightColor) },
      uLightColor: { value: color(controls.lightColor) },
    },
    dispose: () => {},
  };
}
