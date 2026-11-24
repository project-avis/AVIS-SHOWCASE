import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import effectConfig from '../../Effect/BeneathOcean/effect.json';
import fragmentShader from '../../Effect/BeneathOcean/main.shader?raw';

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

function color(value: number[]) {
  return new THREE.Vector3(value[0], value[1], value[2]);
}

export function BeneathOceanRenderer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;

    const controls = effectConfig.controls;
    const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    const quality = coarsePointer ? 'mobile' : 'desktop';
    const pixelRatioLimit = controls.maxPixelRatio[quality];
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: false, powerPreference: 'low-power' });
    } catch {
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.Camera();
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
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
      depthTest: false,
      depthWrite: false,
    });
    const geometry = new THREE.PlaneGeometry(2, 2);
    scene.add(new THREE.Mesh(geometry, material));
    renderer.setClearColor(0x050505, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioLimit));

    const drawingBufferSize = new THREE.Vector2();
    let previousWidth = 0;
    let previousHeight = 0;
    let previousPixelRatio = 0;
    const resize = () => {
      const bounds = host.getBoundingClientRect();
      const width = Math.round(bounds.width);
      const height = Math.round(bounds.height);
      const pixelRatio = Math.min(window.devicePixelRatio || 1, pixelRatioLimit);
      if (!width || !height || (width === previousWidth && height === previousHeight && pixelRatio === previousPixelRatio)) return;
      previousWidth = width;
      previousHeight = height;
      previousPixelRatio = pixelRatio;
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      renderer.getDrawingBufferSize(drawingBufferSize);
      material.uniforms.uResolution.value.copy(drawingBufferSize);
      renderer.render(scene, camera);
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    resize();

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let animationFrame = 0;
    let startTime = performance.now();
    const renderFrame = (now: number) => {
      material.uniforms.uTime.value = reducedMotion.matches ? 0 : ((now - startTime) / 1000) * controls.waveSpeed;
      renderer.render(scene, camera);
      if (!reducedMotion.matches) animationFrame = window.requestAnimationFrame(renderFrame);
    };
    const onMotionPreferenceChange = () => {
      window.cancelAnimationFrame(animationFrame);
      startTime = performance.now();
      renderFrame(startTime);
    };
    reducedMotion.addEventListener('change', onMotionPreferenceChange);
    if (reducedMotion.matches) renderer.render(scene, camera);
    else animationFrame = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
      reducedMotion.removeEventListener('change', onMotionPreferenceChange);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className="beneath-ocean-canvas" />;
}
