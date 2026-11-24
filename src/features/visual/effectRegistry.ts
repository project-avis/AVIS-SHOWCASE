import { lazy } from 'react';
import type { FSBGEffectDefinition } from './types';

const BeneathOceanRenderer = lazy(() => import('./runtime/renderers/BeneathOceanRenderer').then((module) => ({ default: module.BeneathOceanRenderer })));
const BeneathOceanOptimizedRenderer = lazy(() => import('./runtime/renderers/BeneathOceanOptimizedRenderer').then((module) => ({ default: module.BeneathOceanOptimizedRenderer })));

export const fsbgEffects: Record<string, FSBGEffectDefinition> = {
  BeneathOcean: {
    name: 'BeneathOcean',
    Component: BeneathOceanRenderer,
    blendMode: 'normal',
    opacity: 1,
  },
  BeneathOceanOptimized: {
    name: 'BeneathOceanOptimized',
    Component: BeneathOceanOptimizedRenderer,
    blendMode: 'normal',
    opacity: 1,
  },
};
