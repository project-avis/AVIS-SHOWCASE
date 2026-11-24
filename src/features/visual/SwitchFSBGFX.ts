import { fsbgEffects } from './effectRegistry';

let activeEffectNames: readonly string[] = ['BeneathOceanOptimized'];
const listeners = new Set<() => void>();

export function SwitchFSBGFX(...effectNames: string[]): void {
  if (!effectNames.length) throw new Error('SwitchFSBGFX requires at least one effect name.');

  const unknownEffects = effectNames.filter((name) => !Object.hasOwn(fsbgEffects, name));
  if (unknownEffects.length) throw new Error(`Unknown FSBG effect: ${unknownEffects.join(', ')}`);

  if (activeEffectNames.length === effectNames.length && activeEffectNames.every((name, index) => name === effectNames[index])) return;
  activeEffectNames = Object.freeze([...effectNames]);
  listeners.forEach((listener) => listener());
}

export const subscribeToFSBGFX = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const getActiveFSBGFX = () => activeEffectNames;

declare global {
  interface Window {
    SwitchFSBGFX: typeof SwitchFSBGFX;
  }
}

if (typeof window !== 'undefined') window.SwitchFSBGFX = SwitchFSBGFX;
