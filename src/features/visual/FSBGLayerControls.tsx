import { useSyncExternalStore } from 'react';
import {
  addFSBGLayer,
  getFSBGLayers,
  removeFSBGLayer,
  selectFSBGLayer,
  setFSBGLayerBlendMode,
  setFSBGLayerEffect,
  subscribeToFSBGLayers,
  toggleFSBGLayerVisibility,
} from './fsbgLayers';
import { fsbgEffectNames } from './effectRegistry';
import { BLEND_MODE_OPTIONS } from './runtime/blendModes';
import type { FSBGBlendMode } from './runtime/blendModes';
import { DitherControls } from './postprocessing/dither/DitherControls';
import { DitherPresetPanel } from './postprocessing/dither/presets/DitherPresetPanel';
import styles from './FSBGLayerControls.module.css';

// 临时调试入口：图层栈、混合模式与逐层 dither，发布前移除。
export function FSBGLayerControls() {
  const { layers, selectedId } = useSyncExternalStore(subscribeToFSBGLayers, getFSBGLayers, getFSBGLayers);
  const selected = layers.find((layer) => layer.id === selectedId) ?? layers[layers.length - 1];

  return (
    <>
      <div className={styles.controls} role="group" aria-label="FSBG layers">
        <div className={styles.layerRow}>
          <span className={styles.caption}>Layers</span>
          {layers.map((layer, index) => (
            <button
              key={layer.id}
              type="button"
              className={styles.button}
              aria-pressed={layer.id === selected.id}
              aria-label={`Layer ${index + 1}: ${layer.effectName}`}
              onClick={() => selectFSBGLayer(layer.id)}
            >
              {index + 1}
            </button>
          ))}
          <button type="button" className={styles.button} aria-label="Add layer" onClick={addFSBGLayer}>+</button>
          <button
            type="button"
            className={styles.button}
            aria-label="Remove layer"
            disabled={layers.length === 1}
            onClick={() => removeFSBGLayer(selected.id)}
          >
            −
          </button>
          <button
            type="button"
            className={styles.button}
            aria-pressed={selected.visible}
            aria-label="Toggle layer visibility"
            onClick={() => toggleFSBGLayerVisibility(selected.id)}
          >
            {selected.visible ? 'Visible' : 'Hidden'}
          </button>
        </div>

        <div className={styles.optionRow}>
          <span className={styles.caption}>Effect</span>
          {fsbgEffectNames.map((name) => (
            <button
              key={name}
              type="button"
              className={styles.button}
              aria-pressed={selected.effectName === name}
              onClick={() => setFSBGLayerEffect(selected.id, name)}
            >
              {name}
            </button>
          ))}
        </div>

        <div className={styles.optionRow}>
          <span className={styles.caption}>Blend</span>
          <select
            className={styles.select}
            value={selected.blendMode}
            aria-label="Layer blend mode"
            onChange={(event) => setFSBGLayerBlendMode(selected.id, event.target.value as FSBGBlendMode)}
          >
            {BLEND_MODE_OPTIONS.map((entry) => (
              <option key={entry.mode} value={entry.mode}>{entry.label}</option>
            ))}
          </select>
        </div>

        <DitherControls store={selected.dither} />
      </div>
      <DitherPresetPanel store={selected.dither} />
    </>
  );
}
