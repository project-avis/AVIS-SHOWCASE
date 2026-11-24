import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import effectConfig from '../../Effect/BeneathOceanOptimized/effect.json';
import fragmentShader from '../../Effect/BeneathOceanOptimized/main.shader?raw';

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

export function BeneathOceanOptimizedRenderer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;

    const controls = effectConfig.controls;
    const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    const quality = coarsePointer ? 'mobile' : 'desktop';
    const pixelRatioLimit = controls.maxPixelRatio[quality];
    const renderScale = controls.renderScale[quality];
    const frameInterval = 1000 / controls.maxFps[quality];
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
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
    const getPixelRatio = () => Math.min(window.devicePixelRatio || 1, pixelRatioLimit) * renderScale;
    renderer.setPixelRatio(getPixelRatio());

    const drawingBufferSize = new THREE.Vector2();
    let previousWidth = 0;
    let previousHeight = 0;
    let previousPixelRatio = 0;
    const resize = () => {
      const bounds = host.getBoundingClientRect();
      const width = Math.round(bounds.width);
      const height = Math.round(bounds.height);
      const pixelRatio = getPixelRatio();
      if (!width || !height || (width === previousWidth && height === previousHeight && pixelRatio === previousPixelRatio)) return;
      previousWidth = width;
      previousHeight = height;
      previousPixelRatio = pixelRatio;
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      renderer.getDrawingBufferSize(drawingBufferSize);
      material.uniforms.uResolution.value.copy(drawingBufferSize);
      if (reducedMotion.matches) {
        material.uniforms.uTime.value = 0;
        renderer.render(scene, camera);
      }
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    resize();

    let animationFrame = 0;
    let previousTimestamp = 0;
    let elapsed = 0;
    const draw = (time: number) => {
      material.uniforms.uTime.value = time;
      renderer.render(scene, camera);
    };
    const scheduleFrame = () => {
      if (animationFrame || document.hidden || reducedMotion.matches) return;
      animationFrame = window.requestAnimationFrame(renderFrame);
    };
    const stopAnimation = () => {
      if (!animationFrame) return;
      window.cancelAnimationFrame(animationFrame);
      animationFrame = 0;
    };
    const renderFrame = (now: number) => {
      animationFrame = 0;
      if (document.hidden || reducedMotion.matches) return;
      if (!previousTimestamp) previousTimestamp = now - frameInterval;
      const delta = now - previousTimestamp;
      if (delta < frameInterval) {
        scheduleFrame();
        return;
      }
      const steps = Math.floor(delta / frameInterval);
      previousTimestamp += steps * frameInterval;
      elapsed += (steps * frameInterval / 1000) * controls.waveSpeed;
      draw(elapsed);
      scheduleFrame();
    };
    const startAnimation = () => {
      previousTimestamp = 0;
      scheduleFrame();
    };
    const onMotionPreferenceChange = () => {
      stopAnimation();
      if (reducedMotion.matches) draw(0);
      else startAnimation();
    };
    const onVisibilityChange = () => {
      if (document.hidden) stopAnimation();
      else if (!reducedMotion.matches) startAnimation();
    };
    reducedMotion.addEventListener('change', onMotionPreferenceChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (reducedMotion.matches) draw(0);
    else startAnimation();

    return () => {
      stopAnimation();
      resizeObserver.disconnect();
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
      reducedMotion.removeEventListener('change', onMotionPreferenceChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className="beneath-ocean-canvas" />;
}
