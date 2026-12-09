import rawConfig from './data/projectConfig.json';
import type { BookshelfItem, Project, ProjectConfig, ProjectMotionSettings, ShelfBoxDimensions, ShelfItemType } from './types';

const assets = import.meta.glob<string>('./data/projects/**/*', { eager: true, query: '?url', import: 'default' });

function resolveAsset(projectId: string, src: string, defaultFolder?: string) {
  if (/^(https?:|data:|blob:)/i.test(src)) return src;
  const relativePath = src.startsWith('./') || src.startsWith('bookshelf/') || src.startsWith('contact/')
    ? src.replace(/^\.\//, '')
    : defaultFolder ? `${defaultFolder}/${src}` : src;
  const asset = assets[`./data/projects/${projectId}/${relativePath}`];
  if (!asset) throw new Error(`Missing Project asset: ${projectId}/${src}`);
  return asset;
}

function resolveBookshelfItem(projectId: string, item: BookshelfItem): BookshelfItem {
  if (item.fileType !== 'image' && item.fileType !== 'video') throw new Error(`Invalid Project bookshelf fileType: ${item.fileType}`);
  if (item.itemType && !['CD', 'DVD', 'Book', 'Cartridge'].includes(item.itemType)) throw new Error(`Invalid Project bookshelf itemType: ${item.itemType}`);
  return {
    ...item,
    src: resolveAsset(projectId, item.src, 'bookshelf'),
    cover: item.cover ? resolveAsset(projectId, item.cover, 'bookshelf') : undefined,
  };
}

export const projectConfig: ProjectConfig = {
  ...rawConfig,
  projects: rawConfig.projects.map((project) => ({
    ...project,
    logo: resolveAsset(project.id, project.logo),
    bookshelf: {
      ...project.bookshelf,
      items: project.bookshelf.items.map((item) => resolveBookshelfItem(project.id, item as BookshelfItem)),
    },
    qr: project.qr.map((qr) => ({
      ...qr,
      src: resolveAsset(project.id, `contact/${qr.src}`),
      icon: resolveAsset(project.id, `contact/${qr.icon}`),
    })),
  })),
};

if (new Set(projectConfig.projects.map((project) => project.id)).size !== projectConfig.projects.length) {
  throw new Error('Project ids must be unique.');
}

function readCssTime(styles: CSSStyleDeclaration, name: string) {
  const value = styles.getPropertyValue(name).trim();
  const amount = Number.parseFloat(value);
  return value.endsWith('ms') ? amount : amount * 1000;
}

export function readProjectMotionSettings(): ProjectMotionSettings {
  const styles = getComputedStyle(document.documentElement);
  return {
    durationMs: readCssTime(styles, '--project-motion-duration'),
    staggerMs: readCssTime(styles, '--project-motion-stagger'),
    enterDelayMs: readCssTime(styles, '--project-motion-enter-delay'),
    distanceRatio: Number.parseFloat(styles.getPropertyValue('--project-motion-distance')),
    easing: styles.getPropertyValue('--project-motion-easing').trim(),
  };
}

function parseBookRatioTargets(value: string) {
  const targets = value.split(',').map((entry) => {
    const [ratioText, weightText, ...rest] = entry.split(':');
    const ratio = Number.parseFloat(ratioText);
    const weight = Number.parseFloat(weightText);
    if (rest.length || !Number.isFinite(ratio) || ratio <= 0 || !Number.isFinite(weight) || weight <= 0) {
      throw new Error(`Invalid bookshelf Book ratio target: ${entry.trim()}`);
    }
    return { ratio, weight };
  });
  return targets;
}

export function readShelfBoxDimensions(itemType: ShelfItemType): ShelfBoxDimensions {
  const styles = getComputedStyle(document.documentElement);
  const prefix = `--project-shelf-box-${itemType.toLowerCase()}-`;
  const read = (key: string) => Number.parseFloat(styles.getPropertyValue(`${prefix}${key}`));
  const dimensions: ShelfBoxDimensions = {
    heightMin: read('height-min'),
    heightMax: read('height-max'),
    widthMin: read('width-min'),
    widthMax: read('width-max'),
    depthMin: read('depth-min'),
    depthMax: read('depth-max'),
  };
  if (itemType === 'Book') {
    dimensions.bookRatios = {
      tau: read('ratio-tau'),
      spread: read('ratio-spread'),
      targets: parseBookRatioTargets(styles.getPropertyValue(`${prefix}ratio-list`)),
    };
  } else {
    dimensions.aspect = { min: read('aspect-min'), max: read('aspect-max') };
  }
  const { aspect, bookRatios } = dimensions;
  const baseValues = [dimensions.heightMin, dimensions.heightMax, dimensions.widthMin, dimensions.widthMax, dimensions.depthMin, dimensions.depthMax];
  if (baseValues.some((value) => !Number.isFinite(value) || value <= 0)
    || dimensions.heightMin > dimensions.heightMax
    || dimensions.widthMin > dimensions.widthMax
    || dimensions.depthMin > dimensions.depthMax
    || (aspect !== undefined && (!Number.isFinite(aspect.min) || !Number.isFinite(aspect.max) || aspect.min <= 0 || aspect.max <= 0 || aspect.min > aspect.max))
    || (bookRatios !== undefined && (!Number.isFinite(bookRatios.tau) || bookRatios.tau <= 0 || !Number.isFinite(bookRatios.spread) || bookRatios.spread < 0))) {
    throw new Error(`Invalid bookshelf dimensions for ${itemType}.`);
  }
  return dimensions;
}

export function readShelfSettings() {
  const styles = getComputedStyle(document.documentElement);
  const read = (key: string) => Number.parseFloat(styles.getPropertyValue(`--project-shelf-${key}`));
  return {
    randomness: read('randomness'),
    viewPitch: read('view-pitch-deg') * Math.PI / 180,
    itemGap: read('item-gap'),
    focusGap: read('focus-gap'),
    coverInset: read('cover-inset'),
    colorVariation: read('color-variation'),
    cameraCompensation: read('camera-compensation'),
    leanBaseBook: read('lean-base-book'),
    leanBaseCd: read('lean-base-cd'),
    leanBaseDvd: read('lean-base-dvd'),
    leanBaseCartridge: read('lean-base-cartridge'),
    leanTraitOffset: read('lean-trait-offset'),
    leanDirectionOffset: read('lean-direction-offset'),
    leanDirectionHalfLife: read('lean-direction-half-life'),
    leanDirectionFloor: read('lean-direction-floor'),
    leanChainOffset: read('lean-chain-offset'),
    leanRunPenalty: read('lean-run-penalty'),
    leanRunGrowth: read('lean-run-growth'),
    leanVerticalPenalty: read('lean-vertical-penalty'),
    leanVerticalGrowth: read('lean-vertical-growth'),
    leanMaxRatio: read('lean-max-ratio'),
    leanAngleMin: read('lean-angle-min-deg') * Math.PI / 180,
    leanAngleMax: read('lean-angle-max-deg') * Math.PI / 180,
    leanFallThreshold: read('lean-fall-threshold'),
    pileMaxBoxes: read('pile-max-boxes'),
    pileSplitExponent: read('pile-split-exponent'),
    pileOffset: read('pile-offset'),
    pileYaw: read('pile-yaw-deg') * Math.PI / 180,
    pileTilt: read('pile-tilt-deg') * Math.PI / 180,
    motionDuration: readCssTime(styles, '--project-shelf-motion-duration'),
    motionEasing: styles.getPropertyValue('--project-shelf-motion-easing').trim(),
    fallbackFont: styles.getPropertyValue('--project-shelf-spine-font').trim(),
    spineFontWeight: read('spine-font-weight'),
    spineFontFill: read('spine-font-fill'),
    coverFontSizeMin: read('cover-font-size-min'),
    coverFontSizeMax: read('cover-font-size-max'),
    bookCoverThickness: read('book-cover-thickness'),
    bookCoverOverhang: read('book-cover-overhang'),
    foilChance: read('book-foil-chance'),
    bookSpineArchAngleMin: read('book-spine-arch-angle-min-deg') * Math.PI / 180,
    bookSpineArchAngleMax: read('book-spine-arch-angle-max-deg') * Math.PI / 180,
    bookOutlineWidth: read('book-outline-width'),
    bookOutlineOpacity: read('book-outline-opacity'),
    bookOutlineBreathDuration: readCssTime(styles, '--project-shelf-book-outline-breath-duration'),
    bookOutlineBreathDepth: read('book-outline-breath-depth'),
    hoverTilt: read('hover-tilt-deg') * Math.PI / 180,
    sideLightIntensity: read('side-light-intensity'),
    environmentIntensity: read('environment-intensity'),
  };
}

export function readShelfFont(token: string) {
  if (!/^--[\w-]+$/.test(token)) return '';
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim();
}

const decodedImages = new Map<string, Promise<void>>();

export function prepareProjectImages(project: Project) {
  return Promise.all([project.logo, ...project.qr.flatMap((qr) => [qr.src, qr.icon])].map((src) => {
    let promise = decodedImages.get(src);
    if (!promise) {
      const image = new Image();
      image.src = src;
      promise = image.decode().catch(() => { decodedImages.delete(src); });
      decodedImages.set(src, promise);
    }
    return promise;
  }));
}
