import { createDitherStore } from './postprocessing/dither/ditherSettings';
import type { DitherStore } from './postprocessing/dither/ditherSettings';
import { fsbgEffects } from './effectRegistry';
import type { FSBGBlendMode } from './runtime/blendModes';

export type FSBGLayer = Readonly<{
  id: number;
  effectName: string;
  blendMode: FSBGBlendMode;
  visible: boolean;
  dither: DitherStore;
}>;

export type FSBGLayersState = Readonly<{
  layers: readonly FSBGLayer[];
  selectedId: number;
}>;

function requireEffect(name: string) {
  if (!Object.hasOwn(fsbgEffects, name)) throw new Error(`Unknown FSBG effect: ${name}`);
  return name;
}

let nextLayerId = 1;

function createLayer(effectName: string): FSBGLayer {
  return {
    id: nextLayerId++,
    effectName: requireEffect(effectName),
    blendMode: 'normal',
    visible: true,
    dither: createDitherStore(),
  };
}

// 初始栈在 SiteLayout 触发首次随机切换前只用于占位，不参与呈现淡入。
const initialLayer = createLayer('BeneathOcean');

let state: FSBGLayersState = Object.freeze({
  layers: Object.freeze([initialLayer]),
  selectedId: initialLayer.id,
});

const listeners = new Set<() => void>();

function update(next: Partial<FSBGLayersState>) {
  state = Object.freeze({ ...state, ...next });
  listeners.forEach((listener) => listener());
}

function updateLayer(id: number, next: (layer: FSBGLayer) => FSBGLayer) {
  const layers = state.layers.map((layer) => (layer.id === id ? next(layer) : layer));
  update({ layers: Object.freeze(layers) });
}

export function subscribeToFSBGLayers(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getFSBGLayers() {
  return state;
}

export function replaceFSBGLayers(effectNames: readonly string[]) {
  if (!effectNames.length) throw new Error('An FSBG stack requires at least one layer.');
  const names = effectNames.map(requireEffect);
  if (names.length === state.layers.length && names.every((name, index) => name === state.layers[index].effectName)) return;

  const layers = names.map(createLayer);
  update({ layers: Object.freeze(layers), selectedId: layers[layers.length - 1].id });
}

export function addFSBGLayer() {
  const selected = state.layers.find((layer) => layer.id === state.selectedId);
  const layer = createLayer(selected?.effectName ?? 'BeneathOcean');
  update({ layers: Object.freeze([...state.layers, layer]), selectedId: layer.id });
}

export function removeFSBGLayer(id: number) {
  if (state.layers.length <= 1) return;
  const index = state.layers.findIndex((layer) => layer.id === id);
  if (index < 0) return;
  const layers = state.layers.filter((layer) => layer.id !== id);
  const nextSelected = state.selectedId === id ? layers[Math.max(0, index - 1)].id : state.selectedId;
  update({ layers: Object.freeze(layers), selectedId: nextSelected });
}

export function selectFSBGLayer(id: number) {
  if (state.selectedId === id || !state.layers.some((layer) => layer.id === id)) return;
  update({ selectedId: id });
}

export function setFSBGLayerEffect(id: number, effectName: string) {
  const name = requireEffect(effectName);
  updateLayer(id, (layer) => (layer.effectName === name ? layer : { ...layer, effectName: name }));
}

export function setFSBGLayerBlendMode(id: number, blendMode: FSBGBlendMode) {
  updateLayer(id, (layer) => (layer.blendMode === blendMode ? layer : { ...layer, blendMode }));
}

export function toggleFSBGLayerVisibility(id: number) {
  updateLayer(id, (layer) => ({ ...layer, visible: !layer.visible }));
}
