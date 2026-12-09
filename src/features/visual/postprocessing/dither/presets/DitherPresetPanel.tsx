import { useState, useSyncExternalStore } from 'react';
import type { FormEvent } from 'react';
import type { DitherStore } from '../ditherSettings';
import {
  deleteDitherPreset,
  describeDitherState,
  getDitherPresets,
  saveDitherPreset,
  subscribeToDitherPresets,
} from './ditherPresets';
import styles from './DitherPresetPanel.module.css';

// 临时调试入口：保存/加载/删除后处理预设，发布前移除。
export function DitherPresetPanel({ store }: { store: DitherStore }) {
  const { presets } = useSyncExternalStore(subscribeToDitherPresets, getDitherPresets, getDitherPresets);
  const dither = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const [name, setName] = useState('');
  const canSave = dither.mode !== 'off';

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    saveDitherPreset(name, dither);
    setName('');
  };

  return (
    <aside className={styles.panel} aria-label="Dither presets">
      <span className={styles.caption}>Presets</span>
      <form className={styles.saveRow} onSubmit={handleSubmit}>
        <input
          className={styles.input}
          value={name}
          placeholder={describeDitherState(dither)}
          aria-label="Preset name"
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className={styles.button} aria-label="Save preset" disabled={!canSave}>
          Save
        </button>
      </form>
      {presets.length > 0 && (
        <div className={styles.list}>
          {presets.map((preset) => (
            <div key={preset.id} className={styles.item}>
              <button
                type="button"
                className={styles.load}
                aria-label={`Load preset ${preset.name}`}
                onClick={() => store.applyState(preset.state)}
              >
                <span className={styles.name}>{preset.name}</span>
                <span className={styles.mode}>{describeDitherState(preset.state)}</span>
              </button>
              <button
                type="button"
                className={styles.delete}
                aria-label={`Delete preset ${preset.name}`}
                onClick={() => deleteDitherPreset(preset.id)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
