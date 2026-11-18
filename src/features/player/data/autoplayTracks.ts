import type { Locale } from '../../../app/types';

export type AutoplayTrack = {
  id: string;
  src: string;
  title: Record<Locale, string>;
};

const audioFiles = import.meta.glob<string>('../audio/autoplay/*.mp3', {
  eager: true,
  import: 'default',
  query: '?url',
});

export const autoplayTracks: AutoplayTrack[] = Object.entries(audioFiles)
  .flatMap(([path, src]) => {
    const fileName = path.slice(path.lastIndexOf('/') + 1);
    const match = /^(\d+)-(.+?)-(.+)\.mp3$/iu.exec(fileName);
    if (!match) return [];

    return [{
      id: fileName,
      src,
      title: { zh: match[2], en: match[3] },
    }];
  })
  .sort((a, b) => a.id.localeCompare(b.id, 'zh-CN'));
