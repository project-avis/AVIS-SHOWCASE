import * as THREE from 'three';

const COLUMNS = 8;
const MAX_CHARS = 64;
const LOOKUP_SIZE = 1024;
const FALLBACK_FONT_FAMILY = '"Pixel", Helvetica, Arial, sans-serif';

function resolveFontFamily() {
  const value = getComputedStyle(document.documentElement).getPropertyValue('--font-family-pixel').trim();
  return value || FALLBACK_FONT_FAMILY;
}

export type AsciiAtlas = {
  texture: THREE.CanvasTexture;
  lookup: THREE.DataTexture;
  rows: number;
};

// 生成 8 列字符图集，并按单元内像素覆盖率（Unity CalculateCharBrightness）排序。
export function buildAsciiAtlas(
  text: string,
  fontSize: number,
  inverse: boolean,
  linearized: boolean,
): AsciiAtlas {
  const chars = Array.from(text).slice(0, MAX_CHARS);
  if (chars.length === 0) chars.push(' ');
  const rows = Math.ceil(chars.length / COLUMNS);

  const canvas = document.createElement('canvas');
  canvas.width = COLUMNS * fontSize;
  canvas.height = rows * fontSize;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('2D canvas unavailable for the halftone atlas.');

  context.fillStyle = '#000';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#fff';
  context.font = `${fontSize}px ${resolveFontFamily()}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  chars.forEach((char, index) => {
    const column = index % COLUMNS;
    const row = Math.floor(index / COLUMNS);
    context.fillText(
      char,
      column * fontSize + fontSize / 2,
      row * fontSize + fontSize / 2,
    );
  });

  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const brightness = chars.map((_, index) => {
    const column = index % COLUMNS;
    const row = Math.floor(index / COLUMNS);
    let total = 0;
    for (let y = 0; y < fontSize; y += 1) {
      for (let x = 0; x < fontSize; x += 1) {
        const offset = ((row * fontSize + y) * canvas.width + column * fontSize + x) * 4;
        if (pixels.data[offset + 3] === 0) continue;
        total += (
          pixels.data[offset] * 0.299
          + pixels.data[offset + 1] * 0.587
          + pixels.data[offset + 2] * 0.114
        ) / 255;
      }
    }
    return total / (fontSize * fontSize);
  });

  const sorted = brightness
    .map((value, index) => ({ value, index }))
    .sort((a, b) => a.value - b.value);
  const order = sorted.map((entry) => entry.index);
  const thresholds = sorted.map((entry) => entry.value);

  if (inverse) {
    const data = pixels.data;
    for (let offset = 0; offset < data.length; offset += 4) {
      data[offset] = 255 - data[offset];
      data[offset + 1] = 255 - data[offset + 1];
      data[offset + 2] = 255 - data[offset + 2];
    }
    context.putImageData(pixels, 0, 0);
  }

  // 阈值查找烘焙成 1D 纹理，避免逐像素扫描 64 个字形。
  const lookupData = new Uint8Array(LOOKUP_SIZE * 4);
  for (let bin = 0; bin < LOOKUP_SIZE; bin += 1) {
    const lum = (bin + 0.5) / LOOKUP_SIZE;
    let index = chars.length - 1;
    for (let i = 0; i < chars.length; i += 1) {
      index = i;
      const threshold = linearized ? (i + 1) / chars.length : thresholds[i];
      if (lum < threshold) break;
    }
    lookupData[bin * 4] = order[index];
    lookupData[bin * 4 + 3] = 255;
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  // 字形图集会被压缩到 tile 大小的单元格，点采样会丢失细笔画，故缩小走 mipmap。
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.NoColorSpace;

  const lookup = new THREE.DataTexture(
    lookupData,
    LOOKUP_SIZE,
    1,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  lookup.minFilter = THREE.NearestFilter;
  lookup.magFilter = THREE.NearestFilter;
  lookup.generateMipmaps = false;
  lookup.colorSpace = THREE.NoColorSpace;
  lookup.needsUpdate = true;

  return { texture, lookup, rows };
}
