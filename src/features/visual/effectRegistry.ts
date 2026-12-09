import { createBeneathOceanRuntime } from './runtime/effects/BeneathOceanEffect';
import { createCloudFlightRuntime } from './runtime/effects/CloudFlightEffect';
import { createMorningCommuteRuntime } from './runtime/effects/MorningCommuteEffect';
import type { FSBGEffectDefinition } from './types';

export const fsbgEffects: Record<string, FSBGEffectDefinition> = {
  BeneathOcean: {
    name: 'BeneathOcean',
    createRuntime: createBeneathOceanRuntime,
  },
  CloudFlight: {
    name: 'CloudFlight',
    createRuntime: createCloudFlightRuntime,
  },
  MorningCommute: {
    name: 'MorningCommute',
    createRuntime: createMorningCommuteRuntime,
  },
};

export const fsbgEffectNames = Object.keys(fsbgEffects);
