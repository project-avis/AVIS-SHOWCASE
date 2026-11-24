import type { ComponentType, CSSProperties } from 'react';

export type FSBGEffectName = string;

export type FSBGEffectDefinition = {
  name: FSBGEffectName;
  Component: ComponentType;
  blendMode: NonNullable<CSSProperties['mixBlendMode']>;
  opacity: number;
};
