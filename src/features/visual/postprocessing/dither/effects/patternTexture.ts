import * as THREE from 'three';

// 占位 canvas 必须与真实贴图同尺寸：WebGL2 texStorage2D 会按首次上传的图像固定存储大小，
// 之后换入更大的图像会 texSubImage2D 失败并一直保留占位内容。
function createPlaceholder(size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = 'rgb(128, 128, 128)';
    context.fillRect(0, 0, size, size);
  }
  return canvas;
}

export function createPatternTexture(url: string, size: number, onReady: () => void) {
  const texture = new THREE.Texture<HTMLCanvasElement | HTMLImageElement>(createPlaceholder(size));
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  new THREE.TextureLoader().load(url, (loaded) => {
    texture.image = loaded.image;
    texture.needsUpdate = true;
    onReady();
  });
  return texture;
}
