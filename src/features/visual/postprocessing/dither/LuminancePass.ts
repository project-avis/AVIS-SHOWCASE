import * as THREE from 'three';
import fullscreenVertexShader from './shaders/fullscreen.vert?raw';
import commonShader from './shaders/common.glsl?raw';
import luminanceShader from './shaders/luminance.frag?raw';

// 对应 Unity Lum Box Blur：把画面按 tile 降采样为平均亮度贴图。
export class LuminancePass {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly geometry = new THREE.PlaneGeometry(2, 2);
  private readonly material: THREE.ShaderMaterial;
  private target: THREE.WebGLRenderTarget | null = null;
  private targetKey = '';

  constructor() {
    this.material = new THREE.ShaderMaterial({
      vertexShader: fullscreenVertexShader,
      fragmentShader: `${commonShader}\n${luminanceShader}`,
      uniforms: {
        uSource: { value: null },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uLumSize: { value: new THREE.Vector2(1, 1) },
        uTileSize: { value: 8 },
        uSamples: { value: 8 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.scene.add(new THREE.Mesh(this.geometry, this.material));
  }

  render(
    renderer: THREE.WebGLRenderer,
    source: THREE.Texture,
    tileSize: number,
    width: number,
    height: number,
  ) {
    const tile = Math.max(1, Math.round(tileSize));
    const lumWidth = Math.max(1, Math.ceil(width / tile));
    const lumHeight = Math.max(1, Math.ceil(height / tile));
    const key = `${lumWidth}x${lumHeight}`;
    if (!this.target || key !== this.targetKey) {
      this.target?.dispose();
      this.target = new THREE.WebGLRenderTarget(lumWidth, lumHeight, {
        depthBuffer: false,
        stencilBuffer: false,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        format: THREE.RedFormat,
        type: THREE.UnsignedByteType,
      });
      this.target.texture.colorSpace = THREE.NoColorSpace;
      this.targetKey = key;
    }

    const uniforms = this.material.uniforms;
    uniforms.uSource.value = source;
    uniforms.uResolution.value.set(width, height);
    uniforms.uLumSize.value.set(lumWidth, lumHeight);
    uniforms.uTileSize.value = tile;
    uniforms.uSamples.value = Math.min(8, tile);

    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
    return this.target.texture;
  }

  dispose() {
    this.target?.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
