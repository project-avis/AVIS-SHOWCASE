import rawConfig from './data/projectConfig.json';
import type { Project, ProjectConfig, ProjectMedia, ProjectMotionSettings } from './types';

const assets = import.meta.glob<string>('./data/projects/**/*', { eager: true, query: '?url', import: 'default' });

function resolveAsset(projectId: string, src: string) {
  if (/^https?:\/\//i.test(src)) return src;
  const asset = assets[`./data/projects/${projectId}/${src}`];
  if (!asset) throw new Error(`Missing Project asset: ${projectId}/${src}`);
  return asset;
}

function resolveMedia(projectId: string, media: { type: string; src: string; caption: ProjectMedia['caption'] }): ProjectMedia {
  if (media.type !== 'image' && media.type !== 'video') throw new Error(`Invalid Project media type: ${media.type}`);
  return { ...media, type: media.type, src: resolveAsset(projectId, media.src) };
}

export const projectConfig: ProjectConfig = {
  ...rawConfig,
  projects: rawConfig.projects.map((project) => ({
    ...project,
    logo: resolveAsset(project.id, project.logo),
    bookshelf: project.bookshelf.map((media) => resolveMedia(project.id, media)),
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
