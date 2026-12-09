import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { Locale } from '../../app/types';
import styles from './ProjectContainer.module.css';
import type { ProjectText } from './types';

type RichTag = 'b' | 'i' | 't' | 'color' | 'br';
type RichElement = { tag: RichTag; color?: string; children: RichNode[] };
type RichNode = string | RichElement;

const TAG_PATTERN = /<(\/?)(br|b|i|t|color)(?:\s*=\s*([^<>\s]+))?\s*\/?>/gi;
const COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function parseRichText(source: string) {
  const root: RichNode[] = [];
  const stack: RichElement[] = [];
  let cursor = 0;
  const append = (node: RichNode) => {
    (stack.at(-1)?.children ?? root).push(node);
  };

  for (const match of source.matchAll(TAG_PATTERN)) {
    const start = match.index ?? 0;
    if (start > cursor) append(source.slice(cursor, start));
    cursor = start + match[0].length;
    const tag = match[2].toLowerCase() as RichTag;
    if (tag === 'br') {
      if (!match[1]) append({ tag, children: [] });
      continue;
    }
    if (match[1]) {
      for (let depth = stack.length - 1; depth >= 0; depth -= 1) {
        if (stack[depth].tag === tag) {
          stack.length = depth;
          break;
        }
      }
      continue;
    }
    const element: RichElement = {
      tag,
      color: tag === 'color' && match[3] && COLOR_PATTERN.test(match[3]) ? match[3] : undefined,
      children: [],
    };
    append(element);
    stack.push(element);
  }
  if (cursor < source.length) append(source.slice(cursor));
  return root;
}

function renderNodes(nodes: RichNode[]): ReactNode[] {
  return nodes.map((node, index) => {
    if (typeof node === 'string') return node;
    const children = renderNodes(node.children);
    switch (node.tag) {
      case 'b': return <strong key={index} className={styles.captionStrong}>{children}</strong>;
      case 'i': return <em key={index}>{children}</em>;
      case 't': return <span key={index} className={styles.captionTitle}>{children}</span>;
      case 'color': return <span key={index} style={node.color ? { color: node.color } : undefined}>{children}</span>;
      case 'br': return <br key={index} />;
    }
  });
}

type ProjectCaptionProps = { caption?: ProjectText; locale: Locale };

export function ProjectCaption({ caption, locale }: ProjectCaptionProps) {
  const text = caption?.[locale] ?? '';
  const boxRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (boxRef.current) boxRef.current.scrollTop = 0;
  }, [text]);
  return (
    <div className={styles.captionRegion} data-project-caption aria-hidden={text ? undefined : true}>
      <p ref={boxRef} className={styles.captionBox} data-visible={text ? 'true' : undefined}>
        <span className={styles.captionText}>{renderNodes(parseRichText(text))}</span>
      </p>
    </div>
  );
}
