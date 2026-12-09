import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { BookshelfItem, ShelfBoxDimensions, ShelfItemType } from './types';
import { readShelfBoxDimensions, readShelfFont, readShelfSettings } from './projectModel';
import { contactOffsetX, flushOffsetX, shelfCenterY } from './shelfContact';

type BoxFace = 'front' | 'spine' | 'edge';
type MaterialFactory = (color: string, face: BoxFace) => THREE.Material;
type TextFinish = 'ink' | 'gold' | 'silver';
type SpineLayout = 'center' | 'top' | 'big' | 'sideways';
type CoverLayout = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight' | 'topCenter' | 'bottomCenter';

export const boxMaterialFactories: Record<ShelfItemType, MaterialFactory> = {
  CD: (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false }),
  DVD: (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false }),
  Book: (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false }),
  Cartridge: (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false }),
};

type LoadedCover = { image: CanvasImageSource; width: number; height: number };
type LeanDirection = -1 | 0 | 1;
type BoxRecord = {
  group: THREE.Group;
  type: ShelfItemType;
  dimensions: ShelfBoxDimensions;
  width: number;
  height: number;
  depth: number;
  originalDepth: number;
  restRotation: THREE.Quaternion;
  baseRotation: THREE.Quaternion;
  leanDirection: LeanDirection;
  leanAngle: number;
  flat: boolean;
  restY: number;
  x: number;
  y: number;
  projectedWidth: number;
  projectedHalfHeight: number;
  outline: LineSegments2 | null;
};
type EntityPart = { index: number; x: number; y: number; halfWidth: number; halfHeight: number };
type ShelfEntity = { parts: EntityPart[]; minX: number; width: number; order: number; focused: boolean };

const SHELF_Y = 0;
const CAMERA_DISTANCE = 8;
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

const coverCache = new Map<string, Promise<LoadedCover>>();
const dimensionCache = new Map<ShelfItemType, ShelfBoxDimensions>();

export function randomGenerator(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (/^https?:/i.test(src)) image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to load bookshelf image: ${src}`));
    image.src = src;
    if (image.complete && image.naturalWidth > 0) resolve(image);
  });
}

function loadVideoFrame(src: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    const cleanup = () => {
      video.removeEventListener('loadeddata', drawFirstFrame);
      video.removeEventListener('error', fail);
      video.removeAttribute('src');
      video.load();
    };
    const fail = () => {
      cleanup();
      reject(new Error(`Unable to load first frame for bookshelf video: ${src}`));
    };
    const drawFirstFrame = () => {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      if (!context) {
        fail();
        return;
      }
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      cleanup();
      resolve(canvas);
    };
    video.addEventListener('loadeddata', drawFirstFrame, { once: true });
    video.addEventListener('error', fail, { once: true });
    video.src = src;
    video.load();
  });
}

function loadCover(item: BookshelfItem): Promise<LoadedCover> {
  const src = item.cover ?? item.src;
  const cacheKey = `${item.cover ? 'cover' : item.fileType}:${src}`;
  let pending = coverCache.get(cacheKey);
  if (!pending) {
    pending = (item.cover || item.fileType === 'image'
      ? loadImage(src)
      : loadVideoFrame(src)).then((image) => ({
      image,
      width: image instanceof HTMLImageElement ? image.naturalWidth : image.width,
      height: image instanceof HTMLImageElement ? image.naturalHeight : image.height,
    }));
    coverCache.set(cacheKey, pending);
  }
  return pending;
}

function selectItemType(item: BookshelfItem, weights: Partial<Record<ShelfItemType, number>>, random: () => number): ShelfItemType {
  if (item.itemType) return item.itemType;
  const entries = Object.entries(weights) as [ShelfItemType, number][];
  const validEntries = entries.filter(([, weight]) => Number.isFinite(weight) && weight > 0);
  const total = validEntries.reduce((sum, [, weight]) => sum + weight, 0);
  if (total <= 0) return 'Book';
  let selection = random() * total;
  for (const [type, weight] of validEntries) {
    selection -= weight;
    if (selection < 0) return type;
  }
  return validEntries.at(-1)?.[0] ?? 'Book';
}

function isShelfItemType(value: string): value is ShelfItemType {
  return value === 'CD' || value === 'DVD' || value === 'Book' || value === 'Cartridge';
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function bezierProgress(progress: number, easing: string) {
  const points = /cubic-bezier\(([^)]+)\)/.exec(easing)?.[1].split(',').map(Number);
  if (!points || points.length !== 4 || points.some((point) => !Number.isFinite(point))) return progress;
  const [x1, y1, x2, y2] = points;
  const sample = (t: number, first: number, second: number) => 3 * (1 - t) ** 2 * t * first + 3 * (1 - t) * t ** 2 * second + t ** 3;
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 12; iteration++) {
    const middle = (low + high) / 2;
    if (sample(middle, x1, x2) < progress) low = middle;
    else high = middle;
  }
  return sample((low + high) / 2, y1, y2);
}

function colorHex(red: number, green: number, blue: number) {
  return `#${[red, green, blue].map((value) => Math.round(clamp(value, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
}

function tintColor(image: CanvasImageSource, random: () => number, variation: number) {
  const sample = document.createElement('canvas');
  sample.width = 16;
  sample.height = 16;
  const context = sample.getContext('2d', { willReadFrequently: true });
  if (!context) return '#343434';
  try {
    context.drawImage(image, 0, 0, sample.width, sample.height);
    const pixels = context.getImageData(0, 0, sample.width, sample.height).data;
    let red = 0;
    let green = 0;
    let blue = 0;
    let count = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      const alpha = pixels[index + 3] / 255;
      red += pixels[index] * alpha;
      green += pixels[index + 1] * alpha;
      blue += pixels[index + 2] * alpha;
      count += alpha;
    }
    const offset = () => (random() * 2 - 1) * variation * 255;
    return colorHex(red / Math.max(count, 1) + offset(), green / Math.max(count, 1) + offset(), blue / Math.max(count, 1) + offset());
  } catch {
    return '#343434';
  }
}

function makeFrontTexture(cover: LoadedCover, color: string, ratio: number, insetRatio: number) {
  const canvas = document.createElement('canvas');
  canvas.height = 1024;
  canvas.width = Math.max(320, Math.round(canvas.height * ratio));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create bookshelf cover texture.');
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const inset = Math.round(Math.min(canvas.width, canvas.height) * insetRatio);
  const targetWidth = canvas.width - inset * 2;
  const targetHeight = canvas.height - inset * 2;
  const sourceRatio = cover.width / cover.height;
  const targetRatio = targetWidth / targetHeight;
  let sourceX = 0;
  let sourceY = 0;
  let sourceWidth = cover.width;
  let sourceHeight = cover.height;
  if (sourceRatio > targetRatio) {
    sourceWidth = cover.height * targetRatio;
    sourceX = (cover.width - sourceWidth) / 2;
  } else {
    sourceHeight = cover.width / targetRatio;
    sourceY = (cover.height - sourceHeight) / 2;
  }
  context.drawImage(cover.image, sourceX, sourceY, sourceWidth, sourceHeight, inset, inset, targetWidth, targetHeight);
  context.strokeStyle = 'rgba(255,255,255,.16)';
  context.lineWidth = Math.max(1, Math.round(canvas.height * .0015));
  context.strokeRect(inset / 2, inset / 2, canvas.width - inset, canvas.height - inset);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function isCjk(character: string) {
  return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(character);
}

function splitTitle(title: string) {
  const parts = title.split(/\s*[\/|｜]\s*/).map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 ? parts : [title];
}

function pickOne<T>(values: readonly T[], random: () => number) {
  return values[Math.min(values.length - 1, Math.floor(random() * values.length))];
}

function sampleBookRatio(sourceRatio: number, ratios: NonNullable<ShelfBoxDimensions['bookRatios']>, random: () => number) {
  const decay = 1 / (2 * ratios.tau * ratios.tau);
  const weights = ratios.targets.map((target) => target.weight * Math.exp(-((sourceRatio - target.ratio) ** 2) * decay));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let pick = random() * total;
  let ratio = ratios.targets[ratios.targets.length - 1].ratio;
  for (let index = 0; index < weights.length; index += 1) {
    pick -= weights[index];
    if (pick <= 0) {
      ratio = ratios.targets[index].ratio;
      break;
    }
  }
  return ratio * Math.exp(ratios.spread * (random() * 2 - 1));
}

function setTextFont(context: CanvasRenderingContext2D, size: number, weight: number, family: string) {
  context.font = `${weight} ${size}px ${family || 'sans-serif'}`;
}

function setTextOutline(context: CanvasRenderingContext2D, size: number, fill: string) {
  const value = Number.parseInt(fill.slice(1), 16);
  const linear = (shift: number) => {
    const channel = ((value >> shift) & 255) / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  };
  const luminance = .2126 * linear(16) + .7152 * linear(8) + .0722 * linear(0);
  context.strokeStyle = luminance > .1791 ? '#000000' : '#ffffff';
  context.lineWidth = Math.max(2, size * .09);
  context.lineJoin = 'round';
  context.miterLimit = 2;
}

function titleColor(finish: TextFinish, coverColor: string) {
  if (finish === 'gold') return '#d9b25f';
  if (finish === 'silver') return '#dfe5ea';
  return Number.parseInt(coverColor.slice(1), 16) > 0x777777 ? '#141414' : '#f1f0ec';
}

function makeTitleMaterial(texture: THREE.Texture, finish: TextFinish) {
  if (finish === 'ink') {
    return new THREE.MeshStandardMaterial({ map: texture, transparent: true, alphaTest: .02, roughness: .62, metalness: .04 });
  }
  return new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    alphaTest: .02,
    roughness: .27,
    metalness: 1,
    envMapIntensity: 1.6,
  });
}

function makeCoverTitleTexture(
  title: string,
  fontFamily: string,
  fontWeight: number,
  color: string,
  layout: CoverLayout,
  ratio: number,
  sizeRatio: number,
) {
  const canvas = document.createElement('canvas');
  canvas.height = 1024;
  canvas.width = Math.max(320, Math.round(canvas.height * ratio));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create bookshelf cover title texture.');
  const width = canvas.width;
  const height = canvas.height;
  const segments = splitTitle(title);
  context.fillStyle = color;
  const primarySize = height * sizeRatio;
  const secondarySize = primarySize * .64;
  const gap = primarySize * .35;
  const margin = Math.min(width, height) * .055;
  const lines = segments.slice(0, 2).map((segment, index) => ({
    text: segment,
    size: index === 0 ? primarySize : secondarySize,
  }));
  const totalHeight = lines.reduce((sum, line) => sum + line.size * 1.18, 0) + Math.max(0, lines.length - 1) * gap;
  const textAlign = layout.endsWith('Left') ? 'left' : layout.endsWith('Right') ? 'right' : 'center';
  const x = textAlign === 'left' ? margin : textAlign === 'right' ? width - margin : width / 2;
  let y = layout.startsWith('top') ? margin : height - margin - totalHeight;
  context.textAlign = textAlign;
  context.textBaseline = 'top';
  for (const line of lines) {
    setTextFont(context, line.size, fontWeight, fontFamily);
    setTextOutline(context, line.size, color);
    context.strokeText(line.text, x, y, width - margin * 2);
    context.fillText(line.text, x, y, width - margin * 2);
    y += line.size * 1.18 + gap;
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeSpineTitleTexture(
  title: string,
  fontFamily: string,
  fontFill: number,
  fontWeight: number,
  color: string,
  layout: SpineLayout,
  scale: number,
  ratio: number,
) {
  const canvas = document.createElement('canvas');
  canvas.height = 1536;
  canvas.width = Math.max(64, Math.round(canvas.height * ratio));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create bookshelf spine title texture.');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = color;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  // Glyph size follows the spine width so thick spines fill their thickness.
  const sizeScale = fontFill * scale * (layout === 'big' ? 1.55 : 1);
  if (layout === 'sideways') {
    let size = Math.min(canvas.width * sizeScale, canvas.width * 1.1);
    setTextFont(context, size, fontWeight, fontFamily);
    const maxLength = canvas.height * .9;
    const measured = context.measureText(title).width;
    if (measured > maxLength) {
      size *= maxLength / measured;
      setTextFont(context, size, fontWeight, fontFamily);
    }
    setTextOutline(context, size, color);
    context.save();
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(Math.PI / 2);
    context.strokeText(title, 0, 0, maxLength);
    context.fillText(title, 0, 0, maxLength);
    context.restore();
  } else {
    const segments = title.match(/[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu) ?? [];
    const segmentIsCjk = segments.map(isCjk);
    const gapUnits = .22;
    let advanceUnits = 0;
    let transitions = 0;
    segments.forEach((segment, index) => {
      advanceUnits += segmentIsCjk[index] ? 1.15 : Math.max(1.15, [...segment].length * .52);
      if (index > 0 && segmentIsCjk[index] !== segmentIsCjk[index - 1]) transitions += 1;
    });
    const size = Math.min(
      canvas.width * sizeScale,
      canvas.width * .92,
      canvas.height * .92 / Math.max(advanceUnits + transitions * gapUnits, .0001),
    );
    setTextFont(context, size, fontWeight, fontFamily);
    setTextOutline(context, size, color);
    const gap = size * gapUnits;
    let y = layout === 'top'
      ? canvas.height * .05
      : (canvas.height - size * advanceUnits - transitions * gap) / 2;
    segments.forEach((segment, index) => {
      if (index > 0 && segmentIsCjk[index] !== segmentIsCjk[index - 1]) y += gap;
      if (segmentIsCjk[index]) {
        const advance = size * 1.15;
        context.strokeText(segment, canvas.width / 2, y + advance / 2);
        context.fillText(segment, canvas.width / 2, y + advance / 2);
        y += advance;
        return;
      }
      const advance = Math.max(size * 1.15, [...segment].length * size * .52);
      context.save();
      context.translate(canvas.width / 2, y + advance / 2);
      context.rotate(Math.PI / 2);
      context.strokeText(segment.trim(), 0, 0, canvas.height * .9);
      context.fillText(segment.trim(), 0, 0, canvas.height * .9);
      context.restore();
      y += advance;
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createBookshelfScene(
  canvas: HTMLCanvasElement,
  items: BookshelfItem[],
  itemWeights: Partial<Record<ShelfItemType, number>>,
  fontTokens: string[],
  locale: 'en' | 'zh',
  seed: number,
  onFocusChange?: (index: number) => void,
  onActivate?: (index: number) => void,
) {
  const settings = readShelfSettings();
  const random = randomGenerator(seed);
  const pitchSin = Math.sin(settings.viewPitch);
  const pitchCos = Math.cos(settings.viewPitch);
  const baseYaw = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, Math.PI / 2);
  // Focus pose from A (cover normal on the sight line) and B (local Y ∥ YOZ).
  const coverTarget = new THREE.Vector3(0, pitchSin, pitchCos);
  const topTarget = new THREE.Vector3(0, pitchCos, -pitchSin);
  const focusRotation = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(
      new THREE.Vector3().crossVectors(topTarget, coverTarget),
      topTarget,
      coverTarget,
    ),
  );
  const axisScratch = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, .5, -.5, .01, 30);
  let cameraLookY = .5;
  let viewHalfHeight = .56;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  const sideLight = new THREE.DirectionalLight(0xffffff, settings.sideLightIntensity);
  sideLight.position.set(6, 5, 7);
  scene.add(sideLight);
  let environmentTarget: THREE.WebGLRenderTarget | null = null;
  const environmentCanvas = document.createElement('canvas');
  environmentCanvas.width = 256;
  environmentCanvas.height = 128;
  const environmentContext = environmentCanvas.getContext('2d');
  if (environmentContext) {
    const gradient = environmentContext.createLinearGradient(0, 0, 0, 128);
    gradient.addColorStop(0, '#0a1015');
    gradient.addColorStop(.55, '#3d4a56');
    gradient.addColorStop(1, '#080c10');
    environmentContext.fillStyle = gradient;
    environmentContext.fillRect(0, 0, 256, 128);
    const glow = environmentContext.createRadialGradient(196, 44, 0, 196, 44, 62);
    glow.addColorStop(0, 'rgba(255,255,255,.9)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    environmentContext.fillStyle = glow;
    environmentContext.fillRect(0, 0, 256, 128);
    const environmentSource = new THREE.CanvasTexture(environmentCanvas);
    environmentSource.mapping = THREE.EquirectangularReflectionMapping;
    environmentSource.colorSpace = THREE.SRGBColorSpace;
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    environmentTarget = pmremGenerator.fromEquirectangular(environmentSource);
    pmremGenerator.dispose();
    environmentSource.dispose();
    scene.environment = environmentTarget.texture;
    scene.environmentIntensity = settings.environmentIntensity;
  }
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const boxes: BoxRecord[] = [];
  let shelfEntities: ShelfEntity[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const outlineMaterials: LineMaterial[] = [];
  const textures: THREE.Texture[] = [];
  const hitMeshes: THREE.Mesh[] = [];
  let focusedIndex = -1;
  let cameraTargetX = 0;
  let animationFrame = 0;
  let destroyed = false;
  let readySettled = false;
  let resourcesDisposed = false;
  let lastTime = 0;
  let hoverLock = false;
  let lastPointer: { clientX: number; clientY: number } | null = null;
  let tapCandidate: { pointerId: number; index: number; x: number; y: number } | null = null;
  let captionTap: { pointerId: number; x: number; y: number } | null = null;
  let tiltYaw = 0;
  let tiltPitch = 0;
  let tiltTargetYaw = 0;
  let tiltTargetPitch = 0;
  let breathStart = 0;
  const tiltEuler = new THREE.Euler();
  const tiltQuaternion = new THREE.Quaternion();
  const fromX: number[] = [];
  const fromY: number[] = [];
  const toX: number[] = [];
  const toY: number[] = [];
  const fromRotation: THREE.Quaternion[] = [];
  const toRotation: THREE.Quaternion[] = [];
  let restLayoutX: number[] = [];
  let restLayoutY: number[] = [];
  let transitionSince = 0;
  let transitionSpan = 1;
  let transitionActive = false;
  let transitionReverse = false;

  const disposeResources = () => {
    if (resourcesDisposed) return;
    resourcesDisposed = true;
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    textures.forEach((texture) => texture.dispose());
    environmentTarget?.dispose();
    renderer.dispose();
  };

  const makeBox = async (item: BookshelfItem, index: number) => {
    const type = item.itemType && isShelfItemType(item.itemType)
      ? item.itemType
      : selectItemType(item, itemWeights, random);
    let dimensions = dimensionCache.get(type);
    if (!dimensions) {
      dimensions = readShelfBoxDimensions(type);
      dimensionCache.set(type, dimensions);
    }
    let cover: LoadedCover;
    try {
      cover = await loadCover(item);
    } catch (error) {
      console.error(error);
      const fallback = document.createElement('canvas');
      fallback.width = 1;
      fallback.height = 1;
      cover = { image: fallback, width: 1, height: 1 };
    }

    const heightScale = 1 + (random() - .5) * settings.randomness * .16;
    let height = clamp((dimensions.heightMin + random() * (dimensions.heightMax - dimensions.heightMin)) * heightScale, dimensions.heightMin, dimensions.heightMax);
    const depthSpread = dimensions.depthMin + Math.pow(random(), type === 'Book' ? 3.2 : 1.45) * (dimensions.depthMax - dimensions.depthMin);
    let width: number;
    let outerWidth = 0;
    if (type === 'Book') {
      if (!dimensions.bookRatios) throw new Error('Missing bookshelf Book ratio settings.');
      const ratio = sampleBookRatio(cover.width / Math.max(cover.height, 1), dimensions.bookRatios, random);
      // 比例约束外轮廓宽度（含书脊弧度）；宽度上下限命中时缩放高度保持比例。
      const fittedOuter = clamp(height * ratio, dimensions.widthMin, dimensions.widthMax);
      height = clamp(fittedOuter / ratio, dimensions.heightMin, dimensions.heightMax);
      outerWidth = clamp(height * ratio, dimensions.widthMin, dimensions.widthMax);
      width = outerWidth;
    } else {
      if (!dimensions.aspect) throw new Error(`Missing bookshelf aspect settings for ${type}.`);
      const aspect = clamp(cover.width / Math.max(cover.height, 1), dimensions.aspect.min, dimensions.aspect.max);
      width = clamp(height * aspect, dimensions.widthMin, dimensions.widthMax);
    }
    const color = tintColor(cover.image, random, settings.colorVariation * settings.randomness);
    const restRotation = baseYaw.clone();
    const group = new THREE.Group();
    group.quaternion.copy(restRotation);
    scene.add(group);

    const fontToken = fontTokens.length ? fontTokens[Math.floor(random() * fontTokens.length)] : '';
    const fontFamily = readShelfFont(fontToken) || settings.fallbackFont;
    if (fontFamily) await document.fonts.load(`${settings.spineFontWeight} 16px ${fontFamily}`);

    let recordWidth = width;
    let recordOutline: LineSegments2 | null = null;
    if (type === 'Book') {
      const boardThickness = Math.min(settings.bookCoverThickness, depthSpread * .24);
      const archAngleMin = clamp(settings.bookSpineArchAngleMin, .01, Math.PI);
      const archAngleMax = clamp(settings.bookSpineArchAngleMax, archAngleMin, Math.PI);
      // Thickness drives both arch likelihood and angle: thicker books arch more often but with a tighter arc.
      const thicknessRatio = clamp(
        (depthSpread - dimensions.depthMin) / Math.max(dimensions.depthMax - dimensions.depthMin, .0001),
        0,
        1,
      );
      let archAngle = 0;
      if (random() < thicknessRatio) {
        archAngle = archAngleMax - thicknessRatio * (archAngleMax - archAngleMin);
      }
      let archHalf = archAngle / 2;
      let archRadius = archAngle > 0 ? (depthSpread / 2) / Math.max(Math.sin(archHalf), .0001) : 0;
      let archCenter = archRadius * Math.cos(archHalf);
      let archBulge = archRadius * (1 - Math.cos(archHalf));
      if (outerWidth - archBulge < boardThickness * 2 + .001) {
        archAngle = 0;
        archHalf = 0;
        archRadius = 0;
        archCenter = 0;
        archBulge = 0;
      }
      const arched = archAngle > 0;
      width = outerWidth - archBulge;
      const overhang = Math.min(settings.bookCoverOverhang, width * .045, height * .045);
      const pageRadius = arched ? archRadius - boardThickness : 0;
      const shift = archBulge / 2;
      recordWidth = outerWidth;
      const boardMaterial = new THREE.MeshStandardMaterial({ color, roughness: .86, metalness: 0 });
      const pageMaterial = new THREE.MeshStandardMaterial({ color: 0xeee9dd, roughness: .92, metalness: 0 });
      materials.push(boardMaterial, pageMaterial);
      const outlinePositions: number[] = [];
      const addMesh = (partGeometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
        geometries.push(partGeometry);
        const part = new THREE.Mesh(partGeometry, material);
        part.position.set(x, y, z);
        part.userData.index = index;
        const edgesGeometry = new THREE.EdgesGeometry(partGeometry, 89);
        const edgePositions = edgesGeometry.attributes.position.array;
        for (let offset = 0; offset < edgePositions.length; offset += 3) {
          outlinePositions.push(edgePositions[offset] + x, edgePositions[offset + 1] + y, edgePositions[offset + 2] + z);
        }
        edgesGeometry.dispose();
        group.add(part);
        hitMeshes.push(part);
      };
      const addBoxPart = (partWidth: number, partHeight: number, partDepth: number, material: THREE.Material, x: number, y: number, z: number) => {
        addMesh(new THREE.BoxGeometry(partWidth, partHeight, partDepth), material, x, y, z);
      };

      if (arched) {
        const pageHeight = height - overhang * 2;
        const foreEdge = width - overhang;
        const cosHalf = Math.cos(archHalf);
        const sinHalf = Math.sin(archHalf);
        const spineEdge = archCenter - pageRadius * cosHalf;
        const notchCenter = archCenter + foreEdge;
        const pageShape = new THREE.Shape();
        pageShape.moveTo(spineEdge, -pageRadius * sinHalf);
        pageShape.lineTo(notchCenter - pageRadius * cosHalf, -pageRadius * sinHalf);
        pageShape.absarc(notchCenter, 0, pageRadius, Math.PI + archHalf, Math.PI - archHalf, true);
        pageShape.lineTo(spineEdge, pageRadius * sinHalf);
        pageShape.absarc(archCenter, 0, pageRadius, Math.PI - archHalf, Math.PI + archHalf, false);
        const pageGeometry = new THREE.ExtrudeGeometry(pageShape, { depth: pageHeight, bevelEnabled: false, curveSegments: 32 });
        pageGeometry.rotateX(Math.PI / 2);
        pageGeometry.translate(0, pageHeight / 2, 0);
        addMesh(pageGeometry, pageMaterial, shift - width / 2, 0, 0);

        const shellShape = new THREE.Shape();
        shellShape.moveTo(0, -depthSpread / 2);
        shellShape.absarc(archCenter, 0, archRadius, Math.PI + archHalf, Math.PI - archHalf, true);
        shellShape.lineTo(spineEdge, pageRadius * sinHalf);
        shellShape.absarc(archCenter, 0, pageRadius, Math.PI - archHalf, Math.PI + archHalf, false);
        const shellGeometry = new THREE.ExtrudeGeometry(shellShape, { depth: height, bevelEnabled: false, curveSegments: 32 });
        shellGeometry.rotateX(Math.PI / 2);
        shellGeometry.translate(0, height / 2, 0);
        addMesh(shellGeometry, boardMaterial, shift - width / 2, 0, 0);
      } else {
        addBoxPart(width - boardThickness - overhang, height - overhang * 2, depthSpread - boardThickness * 2, pageMaterial, shift + (boardThickness - overhang) / 2, 0, 0);
        addBoxPart(boardThickness, height, depthSpread, boardMaterial, shift - (width - boardThickness) / 2, 0, 0);
      }
      addBoxPart(width, height, boardThickness, boardMaterial, shift, 0, (depthSpread - boardThickness) / 2);
      addBoxPart(width, height, boardThickness, boardMaterial, shift, 0, -(depthSpread - boardThickness) / 2);

      const frontTexture = makeFrontTexture(cover, color, width / height, settings.coverInset);
      textures.push(frontTexture);
      const frontMaterial = new THREE.MeshStandardMaterial({ map: frontTexture, roughness: .82, metalness: 0 });
      materials.push(frontMaterial);
      const frontGeometry = new THREE.PlaneGeometry(width * .994, height * .994);
      geometries.push(frontGeometry);
      const front = new THREE.Mesh(frontGeometry, frontMaterial);
      front.position.set(shift, 0, depthSpread / 2 + .0012);
      group.add(front);

      const finishRoll = random();
      const finish: TextFinish = finishRoll < settings.foilChance * .62 ? 'gold'
        : finishRoll < settings.foilChance ? 'silver' : 'ink';
      const fill = titleColor(finish, color);
      const spineLayout = pickOne(['center', 'top', 'big', 'sideways'] as const, random);
      const coverLayout = pickOne(['topLeft', 'topRight', 'bottomLeft', 'bottomRight', 'topCenter', 'bottomCenter'] as const, random);
      const spineScale = .85 + random() * .45;
      const coverSizeRatio = settings.coverFontSizeMin
        + random() * Math.max(0, settings.coverFontSizeMax - settings.coverFontSizeMin);
      const title = item.title[locale];

      const coverTitleTexture = makeCoverTitleTexture(title, fontFamily, settings.spineFontWeight, fill, coverLayout, width / height, coverSizeRatio);
      textures.push(coverTitleTexture);
      const coverTitleMaterial = makeTitleMaterial(coverTitleTexture, finish);
      materials.push(coverTitleMaterial);
      const coverTitleGeometry = new THREE.PlaneGeometry(width * .998, height * .998);
      geometries.push(coverTitleGeometry);
      const coverTitle = new THREE.Mesh(coverTitleGeometry, coverTitleMaterial);
      coverTitle.position.set(shift, 0, depthSpread / 2 + .0024);
      group.add(coverTitle);

      const spineTitleTexture = makeSpineTitleTexture(
        title,
        fontFamily,
        settings.spineFontFill,
        settings.spineFontWeight,
        fill,
        spineLayout,
        spineScale,
        arched ? archRadius * archAngle / height : depthSpread / height,
      );
      textures.push(spineTitleTexture);
      const spineTitleMaterial = makeTitleMaterial(spineTitleTexture, finish);
      materials.push(spineTitleMaterial);
      if (arched) {
        const spineTitleGeometry = new THREE.CylinderGeometry(
          archRadius + .0015,
          archRadius + .0015,
          height * .98,
          32,
          1,
          true,
          Math.PI * 1.5 - archHalf,
          archAngle,
        );
        geometries.push(spineTitleGeometry);
        const spineTitle = new THREE.Mesh(spineTitleGeometry, spineTitleMaterial);
        spineTitle.position.set(shift - width / 2 + archCenter, 0, 0);
        group.add(spineTitle);
      } else {
        const spineTitleGeometry = new THREE.PlaneGeometry(depthSpread * .98, height * .98);
        geometries.push(spineTitleGeometry);
        const spineTitle = new THREE.Mesh(spineTitleGeometry, spineTitleMaterial);
        spineTitle.rotation.y = -Math.PI / 2;
        spineTitle.position.x = -width / 2 - .0012;
        group.add(spineTitle);
      }

      const outlineGeometry = new LineSegmentsGeometry();
      outlineGeometry.setPositions(outlinePositions);
      const outlineMaterial = new LineMaterial({
        color: pickOne(['#e8e1cd', '#d6e5e9', '#e6d7ca', '#dae5d6', '#e3dcea'], random),
        linewidth: settings.bookOutlineWidth,
        transparent: true,
        opacity: clamp(settings.bookOutlineOpacity, 0, 1),
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const sceneBounds = canvas.getBoundingClientRect();
      outlineMaterial.resolution.set(Math.max(sceneBounds.width, 1), Math.max(sceneBounds.height, 1));
      const outline = new LineSegments2(outlineGeometry, outlineMaterial);
      outline.visible = false;
      group.add(outline);
      geometries.push(outlineGeometry);
      materials.push(outlineMaterial);
      outlineMaterials.push(outlineMaterial);
      recordOutline = outline;
    } else {
      const geometry = new THREE.BoxGeometry(width, height, depthSpread);
      geometries.push(geometry);
      const faceMaterials = Array.from({ length: 6 }, (_, face) => {
        const material = boxMaterialFactories[type](color, face === 4 ? 'front' : face === 1 ? 'spine' : 'edge');
        materials.push(material);
        return material;
      });
      const body = new THREE.Mesh(geometry, faceMaterials);
      body.userData.index = index;
      body.userData.shelfItemType = type;
      group.add(body);
      hitMeshes.push(body);

      const frontTexture = makeFrontTexture(cover, color, width / height, settings.coverInset);
      textures.push(frontTexture);
      const frontMaterial = new THREE.MeshBasicMaterial({ map: frontTexture, toneMapped: false });
      materials.push(frontMaterial);
      const frontGeometry = new THREE.PlaneGeometry(width * .992, height * .992);
      geometries.push(frontGeometry);
      const front = new THREE.Mesh(frontGeometry, frontMaterial);
      front.position.z = depthSpread / 2 + .001;
      group.add(front);

      const spineTexture = makeSpineTitleTexture(item.title[locale], fontFamily, settings.spineFontFill, settings.spineFontWeight, titleColor('ink', color), 'center', 1, depthSpread / height);
      textures.push(spineTexture);
      const spineMaterial = new THREE.MeshBasicMaterial({ map: spineTexture, transparent: true, toneMapped: false, side: THREE.DoubleSide });
      materials.push(spineMaterial);
      const spineGeometry = new THREE.PlaneGeometry(depthSpread * .992, height * .992);
      geometries.push(spineGeometry);
      const spine = new THREE.Mesh(spineGeometry, spineMaterial);
      spine.rotation.y = -Math.PI / 2;
      spine.position.x = -width / 2 - .001;
      group.add(spine);
    }

    return {
      group,
      type,
      dimensions,
      width: recordWidth,
      height,
      depth: depthSpread,
      originalDepth: depthSpread,
      restRotation,
      baseRotation: restRotation.clone(),
      leanDirection: 0,
      leanAngle: 0,
      flat: false,
      restY: SHELF_Y + height / 2,
      x: 0,
      y: SHELF_Y + height / 2,
      projectedWidth: recordWidth,
      projectedHalfHeight: height / 2,
      outline: recordOutline,
    } satisfies BoxRecord;
  };

  const resize = () => {
    if (destroyed) return;
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    renderer.setSize(bounds.width, bounds.height, false);
    for (const outlineMaterial of outlineMaterials) {
      outlineMaterial.resolution.set(bounds.width, bounds.height);
    }
    const aspect = bounds.width / bounds.height;
    camera.left = -aspect * viewHalfHeight;
    camera.right = aspect * viewHalfHeight;
    camera.top = viewHalfHeight;
    camera.bottom = -viewHalfHeight;
    camera.updateProjectionMatrix();
    draw();
  };

  const draw = () => {
    if (!destroyed) renderer.render(scene, camera);
  };

  const positionCamera = () => {
    camera.position.set(cameraTargetX, cameraLookY + CAMERA_DISTANCE * pitchSin, CAMERA_DISTANCE * pitchCos);
    camera.lookAt(cameraTargetX, cameraLookY, 0);
  };

  const measureBox = (box: BoxRecord, rotation: THREE.Quaternion) => {
    const [axisX, axisY, axisZ] = axisScratch;
    axisX.set(1, 0, 0).applyQuaternion(rotation);
    axisY.set(0, 1, 0).applyQuaternion(rotation);
    axisZ.set(0, 0, 1).applyQuaternion(rotation);
    return {
      width: box.width * Math.abs(axisX.x) + box.height * Math.abs(axisY.x) + box.depth * Math.abs(axisZ.x),
      halfHeight: (box.width * Math.abs(axisX.y) + box.height * Math.abs(axisY.y) + box.depth * Math.abs(axisZ.y)) / 2,
      halfDepth: (box.width * Math.abs(axisX.z) + box.height * Math.abs(axisY.z) + box.depth * Math.abs(axisZ.z)) / 2,
    };
  };

  const makeEntity = (parts: EntityPart[], focused: boolean): ShelfEntity => {
    const minX = Math.min(...parts.map((part) => part.x - part.halfWidth));
    const maxX = Math.max(...parts.map((part) => part.x + part.halfWidth));
    return { parts, minX, width: maxX - minX, order: Math.min(...parts.map((part) => part.index)), focused };
  };

  const settleParts = (parts: EntityPart[]) => {
    const settled: EntityPart[] = [];
    [...parts].sort((a, b) => a.y - b.y).forEach((part) => {
      const height = part.halfHeight * 2;
      let bottom = SHELF_Y;
      for (let guard = 0; guard <= settled.length; guard += 1) {
        const supports = settled.filter((other) => Math.abs(other.x - part.x) < other.halfWidth + part.halfWidth - 1e-6
          && other.y + other.halfHeight > bottom + 1e-6
          && other.y - other.halfHeight < bottom + height - 1e-6);
        if (!supports.length) break;
        bottom = Math.max(...supports.map((other) => other.y + other.halfHeight));
      }
      settled.push({ ...part, y: bottom + part.halfHeight });
    });
    return settled;
  };

  const packEntities = (entities: ShelfEntity[], focusGap: number | null) => {
    const gaps = entities.slice(1).map((entity, index) => {
      const previous = entities[index];
      if (focusGap !== null && (entity.focused || previous.focused)) return settings.itemGap + focusGap;
      return settings.itemGap;
    });
    const totalWidth = entities.reduce((sum, entity) => sum + entity.width, 0)
      + gaps.reduce((sum, gap) => sum + gap, 0);
    let cursor = -totalWidth / 2;
    const xs = new Array<number>(boxes.length).fill(0);
    const ys = new Array<number>(boxes.length).fill(0);
    entities.forEach((entity, index) => {
      for (const part of entity.parts) {
        xs[part.index] = cursor + (part.x - entity.minX);
        ys[part.index] = part.y;
      }
      cursor += entity.width + (gaps[index] ?? 0);
    });
    return { xs, ys };
  };

  const computeFocusLayout = (focused: number) => {
    const focusedMeasure = measureBox(boxes[focused], focusRotation);
    const entities: ShelfEntity[] = [];
    for (const entity of shelfEntities) {
      const focusedPart = entity.parts.find((part) => part.index === focused);
      if (!focusedPart) {
        entities.push(entity);
        continue;
      }
      const focusedEntity = makeEntity([{
        index: focused,
        x: 0,
        y: SHELF_Y + focusedMeasure.halfHeight,
        halfWidth: focusedMeasure.width / 2,
        halfHeight: focusedMeasure.halfHeight,
      }], true);
      const restParts = entity.parts.filter((part) => part.index !== focused);
      if (!restParts.length) {
        entities.push(focusedEntity);
        continue;
      }
      if (boxes[focused].flat) {
        // 倾倒堆抽出 H 后受重力落位。
        const collapsed = settleParts(restParts);
        const residual = makeEntity(collapsed, false);
        const splitX = collapsed.reduce((low, part) => (part.y < low.y ? part : low)).x;
        if (focusedPart.x < splitX) entities.push(focusedEntity, residual);
        else entities.push(residual, focusedEntity);
        continue;
      }
      // 倚靠簇按被聚焦盒切开：左右两组各自保持刚性，分别向外推开。
      const focusedPosition = entity.parts.indexOf(focusedPart);
      const leftParts = entity.parts.slice(0, focusedPosition);
      const rightParts = entity.parts.slice(focusedPosition + 1);
      if (leftParts.length) entities.push(makeEntity(leftParts, false));
      entities.push(focusedEntity);
      if (rightParts.length) entities.push(makeEntity(rightParts, false));
    }
    return packEntities(entities, settings.focusGap);
  };

  const applyLayout = (xs: number[], ys: number[], focused: number) => {
    boxes.forEach((box, index) => {
      box.x = xs[index];
      box.y = ys[index];
      box.baseRotation.copy(index === focused ? focusRotation : box.restRotation);
      box.group.position.set(box.x, box.y, 0);
      box.group.quaternion.copy(box.baseRotation);
      const measured = measureBox(box, box.baseRotation);
      box.projectedWidth = measured.width;
      box.projectedHalfHeight = measured.halfHeight;
    });
  };

  const applyRestLayout = () => {
    const rest = packEntities(shelfEntities, null);
    restLayoutX = rest.xs;
    restLayoutY = rest.ys;
    boxes.forEach((box, index) => {
      fromX[index] = rest.xs[index];
      fromY[index] = rest.ys[index];
      toX[index] = rest.xs[index];
      toY[index] = rest.ys[index];
      fromRotation[index] = box.restRotation.clone();
      toRotation[index] = box.restRotation.clone();
    });
    applyLayout(rest.xs, rest.ys, -1);
    transitionActive = false;
  };

  const beginTransition = (xs: number[], ys: number[], focused: number) => {
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    boxes.forEach((box, index) => {
      fromX[index] = box.x;
      fromY[index] = box.y;
      fromRotation[index].copy(box.baseRotation);
      toX[index] = xs[index];
      toY[index] = ys[index];
      toRotation[index].copy(index === focused ? focusRotation : box.restRotation);
    });
    transitionReverse = focused < 0;
    transitionSince = performance.now();
    transitionSpan = reducedMotion ? .001 : Math.max(settings.motionDuration, 1);
    transitionActive = true;
    requestAnimation();
  };

  const transitionEase = (time: number) => {
    if (!transitionActive) return 1;
    const progress = clamp((time - transitionSince) / transitionSpan, 0, 1);
    if (progress >= 1) {
      transitionActive = false;
      return 1;
    }
    if (transitionReverse) return 1 - bezierProgress(1 - progress, settings.motionEasing);
    return bezierProgress(progress, settings.motionEasing);
  };

  const layoutBoxes = (time: number) => {
    const eased = transitionEase(time);
    boxes.forEach((box, index) => {
      box.x = fromX[index] + (toX[index] - fromX[index]) * eased;
      box.y = fromY[index] + (toY[index] - fromY[index]) * eased;
      box.baseRotation.slerpQuaternions(fromRotation[index], toRotation[index], eased);
      box.group.position.set(box.x, box.y, 0);
      box.group.quaternion.copy(box.baseRotation);
      const measured = measureBox(box, box.baseRotation);
      box.projectedWidth = measured.width;
      box.projectedHalfHeight = measured.halfHeight;
    });

    const bounds = canvas.getBoundingClientRect();
    const aspect = bounds.height > 0 ? bounds.width / bounds.height : 1;
    const visibleWidth = aspect * viewHalfHeight * 2;
    let desiredCameraX = 0;
    if (focusedIndex >= 0 && boxes[focusedIndex] && visibleWidth > 0) {
      const focusX = boxes[focusedIndex].x;
      const edgeRatio = clamp(Math.abs(focusX) / (visibleWidth / 2), 0, 1);
      const compensation = settings.cameraCompensation * Math.pow(1 - edgeRatio, 1.35);
      desiredCameraX = clamp(focusX * compensation, -visibleWidth * settings.cameraCompensation / 2, visibleWidth * settings.cameraCompensation / 2);
    }
    return desiredCameraX;
  };

  const animate = (time: number) => {
    animationFrame = 0;
    if (destroyed) return;
    const delta = lastTime ? Math.min(.05, (time - lastTime) / 1000) : .016;
    lastTime = time;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const progress = clamp(delta * 1000 / Math.max(settings.motionDuration, 1), 0, 1);
    const alpha = reducedMotion ? 1 : bezierProgress(progress, settings.motionEasing);
    const desiredCameraX = layoutBoxes(time);
    cameraTargetX += (desiredCameraX - cameraTargetX) * alpha;
    positionCamera();

    tiltYaw += (tiltTargetYaw - tiltYaw) * alpha;
    tiltPitch += (tiltTargetPitch - tiltPitch) * alpha;
    if (focusedIndex >= 0 && boxes[focusedIndex] && (tiltYaw !== 0 || tiltPitch !== 0)) {
      tiltQuaternion.setFromEuler(tiltEuler.set(tiltPitch, tiltYaw, 0, 'XYZ'));
      boxes[focusedIndex].group.quaternion.premultiply(tiltQuaternion);
    }

    const focusedBox = focusedIndex >= 0 ? boxes[focusedIndex] : undefined;
    const breathing = Boolean(focusedBox?.outline);
    if (focusedBox?.outline) {
      const duration = Math.max(settings.bookOutlineBreathDuration, 1);
      const phase = ((time - breathStart) % duration) / duration;
      const wave = .5 + .5 * Math.cos(phase * Math.PI * 2);
      focusedBox.outline.material.opacity = clamp(settings.bookOutlineOpacity, 0, 1)
        * (1 - clamp(settings.bookOutlineBreathDepth, 0, 1) * (1 - wave));
    }
    draw();

    const isMoving = transitionActive
      || Math.abs(cameraTargetX - desiredCameraX) > .001
      || Math.abs(tiltYaw - tiltTargetYaw) > .0005
      || Math.abs(tiltPitch - tiltTargetPitch) > .0005;
    if (isMoving) {
      animationFrame = requestAnimationFrame(animate);
    } else {
      if (hoverLock) {
        hoverLock = false;
        if (lastPointer) evaluatePointer(lastPointer);
      }
      if (breathing) requestAnimation();
    }
  };

  const requestAnimation = () => {
    if (!animationFrame && !destroyed) animationFrame = requestAnimationFrame(animate);
  };

  const setFocused = (nextIndex: number) => {
    if (focusedIndex === nextIndex) return;
    if (!boxes.length) {
      focusedIndex = -1;
      canvas.dataset.focusedItem = '';
      onFocusChange?.(-1);
      return;
    }
    focusedIndex = nextIndex;
    tiltYaw = 0;
    tiltPitch = 0;
    tiltTargetYaw = 0;
    tiltTargetPitch = 0;
    boxes.forEach((box, index) => {
      if (box.outline) box.outline.visible = index === nextIndex;
    });
    if (nextIndex >= 0) {
      if (boxes[nextIndex]?.outline) {
        breathStart = performance.now();
        boxes[nextIndex].outline.material.opacity = clamp(settings.bookOutlineOpacity, 0, 1);
      }
      const targets = computeFocusLayout(nextIndex);
      beginTransition(targets.xs, targets.ys, nextIndex);
    } else {
      beginTransition(restLayoutX, restLayoutY, -1);
    }
    canvas.dataset.focusedItem = nextIndex >= 0 ? String(nextIndex) : '';
    onFocusChange?.(nextIndex);
    requestAnimation();
  };

  const pointerWorld = (event: { clientX: number; clientY: number }) => {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    const ndcX = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    const ndcY = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
    return {
      x: camera.position.x + ndcX * camera.right,
      y: cameraLookY + ndcY * viewHalfHeight / pitchCos,
    };
  };

  const pick = (event: { clientX: number; clientY: number }) => {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return -1;
    pointer.set(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    return (raycaster.intersectObjects(hitMeshes, false)[0]?.object.userData.index as number | undefined) ?? -1;
  };

  const updateTilt = (event: { clientX: number; clientY: number }, hover: number) => {
    let yaw = 0;
    let pitch = 0;
    const box = focusedIndex >= 0 ? boxes[focusedIndex] : undefined;
    const world = pointerWorld(event);
    if (hover === focusedIndex && box && world && box.projectedWidth > 0) {
      yaw = clamp((world.x - box.x) / Math.max(box.projectedWidth / 2, .0001), -1, 1) * settings.hoverTilt;
      pitch = -clamp((world.y - (SHELF_Y + box.projectedHalfHeight)) / Math.max(box.projectedHalfHeight, .0001), -1, 1) * settings.hoverTilt;
    }
    if (Math.abs(yaw - tiltTargetYaw) > .0001 || Math.abs(pitch - tiltTargetPitch) > .0001) {
      tiltTargetYaw = yaw;
      tiltTargetPitch = pitch;
      requestAnimation();
    }
  };

  const evaluatePointer = (event: { clientX: number; clientY: number }) => {
    let hover = pick(event);
    if (hover < 0 && focusedIndex >= 0) {
      const box = boxes[focusedIndex];
      const world = pointerWorld(event);
      if (box && world && Math.abs(world.x - box.x) <= box.projectedWidth / 2) hover = focusedIndex;
    }
    updateTilt(event, hover);
    if (hover >= 0 && hover !== focusedIndex) {
      setFocused(hover);
      hoverLock = true;
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    lastPointer = { clientX: event.clientX, clientY: event.clientY };
    if (hoverLock) return;
    evaluatePointer(lastPointer);
  };
  const onPointerLeave = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    lastPointer = null;
    hoverLock = false;
    if (tiltTargetYaw !== 0 || tiltTargetPitch !== 0) {
      tiltTargetYaw = 0;
      tiltTargetPitch = 0;
      requestAnimation();
    }
  };
  const onPointerDown = (event: PointerEvent) => {
    const hit = pick(event);
    if (event.pointerType === 'touch') {
      // 触屏：首次点按进入 hover；已 hover 的盒等抬手再打开大图。
      if (hit >= 0 && hit === focusedIndex) {
        tapCandidate = { pointerId: event.pointerId, index: hit, x: event.clientX, y: event.clientY };
      } else {
        tapCandidate = null;
        setFocused(hit);
      }
      return;
    }
    if (hit >= 0) {
      onActivate?.(hit);
      return;
    }
    lastPointer = null;
    hoverLock = false;
    setFocused(-1);
  };
  const TAP_SLOP = 12;
  const onPointerUp = (event: PointerEvent) => {
    if (!tapCandidate || tapCandidate.pointerId !== event.pointerId) return;
    const candidate = tapCandidate;
    tapCandidate = null;
    if (Math.hypot(event.clientX - candidate.x, event.clientY - candidate.y) > TAP_SLOP) return;
    onActivate?.(candidate.index);
  };
  const onPointerCancel = (event: PointerEvent) => {
    if (tapCandidate?.pointerId === event.pointerId) tapCandidate = null;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    lastPointer = null;
    hoverLock = false;
    const next = focusedIndex < 0
      ? (event.key === 'ArrowRight' ? 0 : boxes.length - 1)
      : (focusedIndex + (event.key === 'ArrowRight' ? 1 : -1) + boxes.length) % boxes.length;
    setFocused(next);
  };
  // 点按画布外（背景、desc 窗、关注我们、灯箱等）清除展开。
  // desc 窗可滚动：按下先不清除，抬手时位移超出阈值才视为滚动。
  const onDocumentPointerDown = (event: PointerEvent) => {
    captionTap = null;
    if (event.target === canvas) return;
    lastPointer = null;
    hoverLock = false;
    tapCandidate = null;
    if (event.target instanceof Element && event.target.closest('[data-project-caption]')) {
      captionTap = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      return;
    }
    setFocused(-1);
  };
  const onDocumentPointerUp = (event: PointerEvent) => {
    if (!captionTap || captionTap.pointerId !== event.pointerId) return;
    const candidate = captionTap;
    captionTap = null;
    if (Math.hypot(event.clientX - candidate.x, event.clientY - candidate.y) > TAP_SLOP) return;
    setFocused(-1);
  };
  const onDocumentPointerCancel = (event: PointerEvent) => {
    if (captionTap?.pointerId === event.pointerId) captionTap = null;
  };

  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('keydown', onKeyDown);
  document.addEventListener('pointerdown', onDocumentPointerDown);
  document.addEventListener('pointerup', onDocumentPointerUp);
  document.addEventListener('pointercancel', onDocumentPointerCancel);
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);

  const buildShelfEntities = () => {
    const maxPileBoxes = Math.max(1, Math.floor(settings.pileMaxBoxes));
    const splitExponent = Math.max(0, settings.pileSplitExponent);
    const pileOffset = Math.max(0, settings.pileOffset);
    const entities: ShelfEntity[] = [];

    const splitPiles = (indices: number[]) => {
      const piles: number[][] = [];
      let pile: number[] = [];
      indices.forEach((index, position) => {
        pile.push(index);
        if (position === indices.length - 1) return;
        const rate = Math.pow(pile.length / maxPileBoxes, splitExponent);
        if (random() < rate) {
          piles.push(pile);
          pile = [];
        }
      });
      piles.push(pile);
      return piles;
    };

    const footprint = (index: number) => boxes[index].height * boxes[index].width;
    const yawRotation = new THREE.Quaternion();
    const tiltRotation = new THREE.Quaternion();
    const tiltAxis = new THREE.Vector3();

    const placePile = (indices: number[]) => {
      const parts: EntityPart[] = [];
      // 底面积大者在底层；同面积时厚度大者优先。
      const stack = [...indices].sort((a, b) =>
        footprint(b) - footprint(a) || boxes[b].depth - boxes[a].depth || a - b);
      const upperCount = stack.length - 1;
      let cursorY = SHELF_Y;
      let offsetSum = 0;
      stack.forEach((index, layer) => {
        const box = boxes[index];
        // 随手叠放：偏航 + 微倾；AABB 随姿态重算，层间仍按 AABB 相贴。
        yawRotation.setFromAxisAngle(AXIS_Y, (random() * 2 - 1) * settings.pileYaw);
        const tiltAngle = (random() * 2 - 1) * settings.pileTilt;
        const axisAngle = random() * Math.PI * 2;
        tiltAxis.set(Math.cos(axisAngle), 0, Math.sin(axisAngle));
        tiltRotation.setFromAxisAngle(tiltAxis, tiltAngle);
        box.restRotation.premultiply(yawRotation).premultiply(tiltRotation);
        const measured = measureBox(box, box.restRotation);
        let x = 0;
        if (layer > 0) {
          // 相对底层中心随机偏移，已累计偏移越大，下一层越反向修正。
          const remaining = upperCount - layer + 1;
          x = clamp((random() * 2 - 1) * pileOffset - offsetSum / remaining, -pileOffset, pileOffset);
          offsetSum += x;
        }
        const y = cursorY + measured.halfHeight;
        cursorY += measured.halfHeight * 2;
        box.restY = y;
        parts.push({ index, x, y, halfWidth: measured.width / 2, halfHeight: measured.halfHeight });
      });
      entities.push(makeEntity(parts, false));
    };

    const flattenBox = (index: number, direction: LeanDirection) => {
      const box = boxes[index];
      box.flat = true;
      box.leanAngle = Math.PI / 2;
      box.restRotation.setFromAxisAngle(AXIS_Z, direction === 1 ? -Math.PI / 2 : Math.PI / 2).multiply(baseYaw);
    };

    const collectLeaners = (from: number, direction: LeanDirection) => {
      const leaners: number[] = [];
      const step = direction === 1 ? -1 : 1;
      for (let index = from; index >= 0 && index < boxes.length; index += step) {
        const box = boxes[index];
        if (box.flat || box.leanDirection !== direction) break;
        leaners.push(index);
      }
      return leaners;
    };

    const runs: { start: number; end: number }[] = [];
    for (let start = 0; start < boxes.length; start += 1) {
      if (!boxes[start].flat) continue;
      let end = start;
      while (end + 1 < boxes.length && boxes[end + 1].flat) end += 1;
      runs.push({ start, end });
      start = end;
    }

    const piles: number[][] = [];
    runs.forEach(({ start, end }) => {
      const indices = Array.from({ length: end - start + 1 }, (_, offset) => start + offset);
      const leftLeaners = collectLeaners(start - 1, 1);
      const rightLeaners = collectLeaners(end + 1, -1);
      // 倚靠向堆的盒失去支撑，倒入堆中；索引按升序保存，供归并后切分。
      leftLeaners.forEach((index) => flattenBox(index, 1));
      rightLeaners.forEach((index) => flattenBox(index, -1));
      piles.push([...leftLeaners.reverse(), ...indices, ...rightLeaners]);
    });

    // 堆只允许留在两端：非端部堆沿较近一端吞并沿途所有盒。
    const pileOf = new Map<number, number>();
    piles.forEach((pile, id) => pile.forEach((index) => pileOf.set(index, id)));
    const alive = new Set(piles.map((_, id) => id));
    const pileOrder = piles.map((_, id) => id)
      .sort((a, b) => Math.min(...piles[a]) - Math.min(...piles[b]));
    pileOrder.forEach((id) => {
      if (!alive.has(id)) return;
      const pile = piles[id];
      const min = Math.min(...pile);
      const max = Math.max(...pile);
      const leftDistance = min;
      const rightDistance = boxes.length - 1 - max;
      if (leftDistance === 0 || rightDistance === 0) return;
      const toLeft = leftDistance <= rightDistance;
      const path = toLeft
        ? Array.from({ length: leftDistance }, (_, offset) => offset)
        : Array.from({ length: rightDistance }, (_, offset) => max + 1 + offset);
      path.forEach((index) => {
        const owner = pileOf.get(index);
        if (owner === undefined) {
          if (!boxes[index].flat) flattenBox(index, toLeft ? 1 : -1);
          pileOf.set(index, id);
          pile.push(index);
          return;
        }
        if (owner === id || !alive.has(owner)) return;
        const merged = piles[owner];
        merged.forEach((mergedIndex) => pileOf.set(mergedIndex, id));
        pile.push(...merged);
        piles[owner] = [];
        alive.delete(owner);
      });
    });

    // 归并完成后再切分，保证端部合并堆也满足单堆上限。
    pileOrder.forEach((id) => {
      if (!alive.has(id) || !piles[id].length) return;
      const indices = [...piles[id]].sort((a, b) => a - b);
      const split = indices.length < maxPileBoxes ? [indices] : splitPiles(indices);
      split.forEach((pile) => placePile(pile));
    });

    // 相邻 +1/-1 相互倚靠（tent）：更靠近货架中心的盒改为竖直，成为簇锚点。
    const centerIndex = (boxes.length - 1) / 2;
    for (let index = 0; index + 1 < boxes.length; index += 1) {
      if (pileOf.has(index) || pileOf.has(index + 1)) continue;
      const left = boxes[index];
      const right = boxes[index + 1];
      if (left.flat || right.flat) continue;
      if (left.leanDirection !== 1 || right.leanDirection !== -1) continue;
      const vertical = Math.abs(index - centerIndex) <= Math.abs(index + 1 - centerIndex) ? left : right;
      vertical.leanDirection = 0;
      vertical.leanAngle = 0;
      vertical.restRotation.copy(baseYaw);
    }

    // 隔一个竖直盒的 tent 变种 [右倚, 竖直, 左倚]：仅保留一个倚靠，打断 tent 观感。
    for (let index = 0; index + 2 < boxes.length; index += 1) {
      if (pileOf.has(index) || pileOf.has(index + 1) || pileOf.has(index + 2)) continue;
      const left = boxes[index];
      const middle = boxes[index + 1];
      const right = boxes[index + 2];
      if (left.flat || middle.flat || right.flat) continue;
      if (left.leanDirection !== 1 || middle.leanDirection !== 0 || right.leanDirection !== -1) continue;
      const vertical = Math.abs(index - centerIndex) <= Math.abs(index + 2 - centerIndex) ? left : right;
      vertical.leanDirection = 0;
      vertical.leanAngle = 0;
      vertical.restRotation.copy(baseYaw);
    }

    // 端部竖直盒并入邻盒的倚靠，同角度同方向贴合。
    // 仅允许朝货架内侧倚靠；朝外的倚靠链已在建立实体前整体倾倒。
    const joinEndLean = (endIndex: number, neighborIndex: number, inward: LeanDirection) => {
      const end = boxes[endIndex];
      const neighbor = boxes[neighborIndex];
      if (end.flat || neighbor.flat || end.leanDirection !== 0 || neighbor.leanDirection !== inward) return;
      if (pileOf.has(endIndex) || pileOf.has(neighborIndex)) return;
      end.leanDirection = neighbor.leanDirection;
      end.leanAngle = neighbor.leanAngle;
      end.restRotation.copy(neighbor.restRotation);
    };
    if (boxes.length > 1) {
      joinEndLean(0, 1, 1);
      joinEndLean(boxes.length - 1, boxes.length - 2, -1);
    }

    const poseX = new Array<number>(boxes.length).fill(0);
    const poseY = new Array<number>(boxes.length).fill(0);

    const placeLeanBox = (index: number, supportIndex: number) => {
      const box = boxes[index];
      const support = boxes[supportIndex];
      const halfDepth = box.depth / 2;
      const halfHeight = box.height / 2;
      const sameLean = box.leanDirection !== 0 && support.leanDirection === box.leanDirection;
      const flush = sameLean && box.leanAngle <= support.leanAngle;
      if (flush) {
        box.leanAngle = support.leanAngle;
        box.restRotation.setFromAxisAngle(AXIS_Z, (box.leanDirection === -1 ? 1 : -1) * box.leanAngle).multiply(baseYaw);
      }
      const y = SHELF_Y + shelfCenterY(halfDepth, halfHeight, box.leanAngle);
      const moving = { halfDepth, halfHeight, angle: box.leanAngle, direction: box.leanDirection, y };
      const fixed = {
        halfDepth: support.depth / 2,
        halfHeight: support.height / 2,
        angle: support.leanAngle,
        direction: support.leanDirection,
        y: poseY[supportIndex],
      };
      const offset = flush ? flushOffsetX(moving, fixed, box.leanAngle) : contactOffsetX(moving, fixed);
      poseX[index] = poseX[supportIndex] + offset;
      poseY[index] = y;
    };

    const placeCluster = (indices: number[]) => {
      let anchorPosition = indices.findIndex((index) => boxes[index].leanDirection === 0);
      // 端部并入后整簇可能没有竖直盒：按倚靠方向取最外侧盒作为地面锚点。
      if (anchorPosition < 0) {
        anchorPosition = boxes[indices[0]].leanDirection === 1 ? indices.length - 1 : 0;
      }
      const anchorIndex = indices[anchorPosition];
      const anchorBox = boxes[anchorIndex];
      poseX[anchorIndex] = 0;
      poseY[anchorIndex] = SHELF_Y + (anchorBox.leanDirection === 0
        ? anchorBox.height / 2
        : shelfCenterY(anchorBox.depth / 2, anchorBox.height / 2, anchorBox.leanAngle));
      for (let position = anchorPosition - 1; position >= 0; position -= 1) {
        placeLeanBox(indices[position], indices[position + 1]);
      }
      for (let position = anchorPosition + 1; position < indices.length; position += 1) {
        placeLeanBox(indices[position], indices[position - 1]);
      }
      const parts = indices.map((index) => {
        const box = boxes[index];
        const measured = measureBox(box, box.restRotation);
        box.restY = poseY[index];
        return {
          index,
          x: poseX[index],
          y: poseY[index],
          halfWidth: measured.width / 2,
          halfHeight: measured.halfHeight,
        };
      });
      entities.push(makeEntity(parts, false));
    };

    let cluster: number[] = [];
    const commitCluster = () => {
      if (cluster.length) placeCluster(cluster);
      cluster = [];
    };
    boxes.forEach((box, index) => {
      if (pileOf.has(index)) {
        commitCluster();
        return;
      }
      const previous = cluster[cluster.length - 1];
      if (previous !== undefined && index === previous + 1
        && (boxes[previous].leanDirection === 1 || box.leanDirection === -1)) {
        cluster.push(index);
        return;
      }
      commitCluster();
      cluster.push(index);
    });
    commitCluster();

    entities.sort((a, b) => a.order - b.order);
    shelfEntities = entities;
  };

  const resolveLeanStates = () => {
    const count = boxes.length;
    if (!count) return;
    const angleMin = Math.max(0, Math.min(settings.leanAngleMin, settings.leanAngleMax));
    const angleMax = Math.min(Math.PI / 2, Math.max(settings.leanAngleMin, settings.leanAngleMax));
    const angleSpan = Math.max(angleMax - angleMin, .0001);
    const angles = boxes.map(() => angleMin + random() * angleSpan);
    const angleRatio = angles.map((angle) => (angle - angleMin) / angleSpan);
    const fallThreshold = clamp(settings.leanFallThreshold, 0, 1);
    // 倒下阈值随离端部的相对位置缓慢抬升：两端为原阈值，货架正中才到 1（不可能倒下）。
    const middleDistance = Math.max((count - 1) / 2, .5);
    const fallThresholdAt = (index: number) => fallThreshold
      + (1 - fallThreshold) * Math.min(1, Math.min(index, count - 1 - index) / middleDistance);
    const baseChance = (type: ShelfItemType) => {
      if (type === 'Book') return settings.leanBaseBook;
      if (type === 'CD') return settings.leanBaseCd;
      if (type === 'DVD') return settings.leanBaseDvd;
      return settings.leanBaseCartridge;
    };
    const directionPass = (direction: 1 | -1) => {
      const leans = new Array<boolean>(count).fill(false);
      const order = Array.from({ length: count }, (_, index) => index);
      if (direction === -1) order.reverse();
      let runCount = 0;
      let verticalRun = 0;
      order.forEach((index, step) => {
        const box = boxes[index];
        const ratioMin = box.dimensions.heightMin / Math.max(box.dimensions.depthMax, .0001);
        const ratioMax = box.dimensions.heightMax / Math.max(box.dimensions.depthMin, .0001);
        const ratio = box.height / Math.max(box.depth, .0001);
        const trait = clamp((ratio - ratioMin) / Math.max(ratioMax - ratioMin, .0001), 0, 1) * settings.leanTraitOffset;
        const directionOffset = settings.leanDirectionOffset
          * Math.pow(.5, step / Math.max(settings.leanDirectionHalfLife, .001))
          + settings.leanDirectionFloor;
        const boost = runCount > 0 ? settings.leanChainOffset : 0;
        const penalty = runCount > 0
          ? settings.leanRunPenalty * Math.pow(Math.max(settings.leanRunGrowth, 1), runCount - 1)
          : 0;
        const verticalPenalty = verticalRun > 0
          ? settings.leanVerticalPenalty * Math.pow(Math.max(settings.leanVerticalGrowth, 1), verticalRun - 1)
          : 0;
        const chance = clamp(baseChance(box.type) + trait + directionOffset + boost - penalty - verticalPenalty, 0, 1);
        const leansNow = random() < chance;
        leans[index] = leansNow;
        const outward = direction === 1 ? index === count - 1 : index === 0;
        const fallsNow = leansNow && (outward || angleRatio[index] > fallThresholdAt(index));
        runCount = leansNow && !fallsNow ? runCount + 1 : 0;
        verticalRun = leansNow ? 0 : verticalRun + 1;
      });
      return leans;
    };
    const rightLeans = directionPass(1);
    const leftLeans = directionPass(-1);
    boxes.forEach((box, index) => {
      if (rightLeans[index] === leftLeans[index]) {
        box.leanDirection = 0;
        box.leanAngle = 0;
        box.flat = false;
        box.restRotation.copy(baseYaw);
        return;
      }
      const direction: LeanDirection = rightLeans[index] ? 1 : -1;
      const outward = direction === 1 ? index === count - 1 : index === 0;
      const flat = outward || angleRatio[index] > fallThresholdAt(index);
      box.leanDirection = direction;
      box.leanAngle = flat ? Math.PI / 2 : angles[index];
      box.flat = flat;
      const signedAngle = (direction === -1 ? 1 : -1) * (flat ? Math.PI / 2 : angles[index]);
      box.restRotation.setFromAxisAngle(AXIS_Z, signedAngle).multiply(baseYaw);
    });
    // 倾角不足以支撑倚靠时视为竖直：阈值取书脊侧面对角线与水平面夹角的余角。
    boxes.forEach((box, index) => {
      if (box.flat || box.leanDirection === 0) return;
      if (angles[index] < Math.atan2(box.depth, Math.max(box.height, .0001))) {
        box.leanDirection = 0;
        box.leanAngle = 0;
        box.restRotation.copy(baseYaw);
      }
    });

    const nonFlatCount = boxes.reduce((total, box) => total + (box.flat ? 0 : 1), 0);
    const leanLimit = Math.max(0, Math.floor(nonFlatCount * Math.max(0, settings.leanMaxRatio)));
    const candidates = boxes.flatMap((box, index) => (box.leanDirection !== 0 && !box.flat ? [{
      index,
      // 越靠序号中心权重越高，线性渐变。
      weight: 1 + (1 - Math.abs(index - (count - 1) / 2) / Math.max((count - 1) / 2, .5)),
    }] : []));
    for (let excess = candidates.length - leanLimit; excess > 0 && candidates.length; excess -= 1) {
      const totalWeight = candidates.reduce((total, candidate) => total + candidate.weight, 0);
      let pick = random() * totalWeight;
      let chosen = candidates.length - 1;
      for (let step = 0; step < candidates.length; step += 1) {
        pick -= candidates[step].weight;
        if (pick <= 0) {
          chosen = step;
          break;
        }
      }
      const [removed] = candidates.splice(chosen, 1);
      boxes[removed.index].leanDirection = 0;
      boxes[removed.index].leanAngle = 0;
      boxes[removed.index].restRotation.copy(baseYaw);
    }

    // 端部竖直盒是外侧倚靠链的唯一支撑：链上盒与端盒一起倾倒。
    const collapseEndLean = (endIndex: number, neighborIndex: number, outward: LeanDirection) => {
      const end = boxes[endIndex];
      const neighbor = boxes[neighborIndex];
      if (end.flat || neighbor.flat || end.leanDirection !== 0 || neighbor.leanDirection !== outward) return;
      const step = neighborIndex > endIndex ? 1 : -1;
      const fallen = [endIndex];
      for (let index = neighborIndex; index >= 0 && index < count; index += step) {
        const box = boxes[index];
        if (box.flat || box.leanDirection !== outward) break;
        fallen.push(index);
      }
      const signedAngle = outward === 1 ? -Math.PI / 2 : Math.PI / 2;
      fallen.forEach((index) => {
        const box = boxes[index];
        box.flat = true;
        box.leanDirection = outward;
        box.leanAngle = Math.PI / 2;
        box.restRotation.setFromAxisAngle(AXIS_Z, signedAngle).multiply(baseYaw);
      });
    };
    if (count > 1) {
      collapseEndLean(0, 1, -1);
      collapseEndLean(count - 1, count - 2, 1);
    }

    buildShelfEntities();
  };

  const ready = Promise.all(items.map(makeBox)).then((created) => {
    readySettled = true;
    if (destroyed) {
      created.forEach((box) => scene.remove(box.group));
      disposeResources();
      return;
    }
    boxes.push(...created);
    const aspect = canvas.clientHeight ? canvas.clientWidth / canvas.clientHeight : 1;
    const perItemBudget = (aspect / Math.max(1, boxes.length)) * .88;
    for (const box of boxes) {
      box.depth = Math.max(box.dimensions.depthMin, Math.min(box.depth, perItemBudget));
      box.group.scale.z = box.depth / box.originalDepth;
    }
    resolveLeanStates();
    const sampleRotation = new THREE.Quaternion();
    let maxTop = 0;
    let maxHalfDepth = 0;
    for (const box of boxes) {
      for (let step = 0; step <= 16; step += 1) {
        const t = step / 16;
        sampleRotation.slerpQuaternions(box.restRotation, focusRotation, t);
        const measured = measureBox(box, sampleRotation);
        const centerY = box.restY + (SHELF_Y + measured.halfHeight - box.restY) * t;
        maxTop = Math.max(maxTop, centerY + measured.halfHeight);
        maxHalfDepth = Math.max(maxHalfDepth, measured.halfDepth);
      }
    }
    cameraLookY = SHELF_Y + maxTop / 2;
    viewHalfHeight = Math.max(.2, maxTop / 2 * pitchCos + maxHalfDepth * Math.abs(pitchSin)) / .92;
    cameraTargetX = 0;
    positionCamera();
    applyRestLayout();
    resize();
  }).catch((error: unknown) => {
    readySettled = true;
    if (destroyed) disposeResources();
    throw error;
  });

  resize();
  return {
    ready,
    dispose: () => {
      destroyed = true;
      if (animationFrame) cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onDocumentPointerDown);
      document.removeEventListener('pointerup', onDocumentPointerUp);
      document.removeEventListener('pointercancel', onDocumentPointerCancel);
      boxes.forEach((box) => scene.remove(box.group));
      if (readySettled) disposeResources();
    },
  };
}
