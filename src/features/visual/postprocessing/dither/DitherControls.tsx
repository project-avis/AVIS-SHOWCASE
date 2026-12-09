import { useSyncExternalStore } from 'react';
import styles from './DitherControls.module.css';
import type {
  BayerRank,
  DiffusionKernel,
  DiffusionSettings,
  DitherMode,
  DitherState,
  DitherStore,
  HalftoneAlign,
  HalftoneMargin,
  HalftoneMethod,
  HalftoneShape,
} from './ditherSettings';

const MODES: { mode: Exclude<DitherMode, 'off'>; label: string }[] = [
  { mode: 'blue', label: 'Blue Noise' },
  { mode: 'bayer', label: 'Bayer' },
  { mode: 'halftone', label: 'Halftone' },
  { mode: 'diffusion', label: 'Diffusion' },
];

const KERNELS: { kernel: DiffusionKernel; label: string }[] = [
  { kernel: 'floyd-steinberg', label: 'Floyd' },
  { kernel: 'jarvis-judice-ninke', label: 'Jarvis' },
  { kernel: 'atkinson', label: 'Atkinson' },
  { kernel: 'werness', label: 'Werness' },
];

const RANKS: { rank: BayerRank; label: string }[] = [
  { rank: 0, label: '2×2' },
  { rank: 1, label: '4×4' },
  { rank: 2, label: '8×8' },
  { rank: 3, label: '16×16' },
];

const METHODS: { method: HalftoneMethod; label: string }[] = [
  { method: 'sdf', label: 'SDF' },
  { method: 'ascii', label: 'ASCII' },
  { method: 'cmyk', label: 'CMYK' },
];

const SHAPES: { shape: HalftoneShape; label: string }[] = [
  { shape: 0, label: 'Circle' },
  { shape: 1, label: 'Hexagon' },
  { shape: 2, label: 'Hexagram' },
  { shape: 3, label: 'Square' },
  { shape: 4, label: 'Heart' },
];

const ALIGNS: { align: HalftoneAlign; label: string }[] = [
  { align: 0, label: 'Quad' },
  { align: 1, label: 'Hex' },
  { align: 2, label: 'Staggered' },
];

const MARGINS: { index: HalftoneMargin; label: string }[] = [
  { index: 0, label: 'L' },
  { index: 1, label: 'T' },
  { index: 2, label: 'R' },
  { index: 3, label: 'B' },
];

type SliderRowProps = {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
};

function SliderRow({ label, min, max, step, value, format, onChange }: SliderRowProps) {
  return (
    <label className={styles.row}>
      <span className={styles.label}>{label}</span>
      <input
        type="range"
        className={styles.slider}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className={styles.value}>{format(value)}</span>
    </label>
  );
}

type ToggleProps = {
  label: string;
  active: boolean;
  onClick: () => void;
};

function Toggle({ label, active, onClick }: ToggleProps) {
  return (
    <button
      type="button"
      className={styles.button}
      aria-pressed={active}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

const integer = (value: number) => String(Math.round(value));
const decimal = (value: number) => value.toFixed(2);

function NoisePanel({
  store,
  mode,
  noise,
  bayer,
}: {
  store: DitherStore;
  mode: Exclude<DitherMode, 'off' | 'halftone' | 'diffusion'>;
  noise: DitherState['noise'];
  bayer: DitherState['bayer'];
}) {
  if (mode === 'bayer') {
    return (
      <>
        <div className={styles.rankRow} role="group" aria-label="Bayer rank">
          {RANKS.map((entry) => (
            <button
              key={entry.rank}
              type="button"
              className={`${styles.button} ${styles.rankButton}`}
              aria-pressed={bayer.rank === entry.rank}
              onClick={() => store.setBayerRank(entry.rank)}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <SliderRow
          label="Tiling" min={1} max={256} step={1}
          value={bayer.tilings[bayer.rank]} format={integer}
          onChange={(value) => store.setBayerSetting('tiling', value)}
        />
        <SliderRow
          label="Exposure" min={-5} max={5} step={0.01}
          value={bayer.exposureRaw} format={decimal}
          onChange={(value) => store.setBayerSetting('exposureRaw', value)}
        />
        <SliderRow
          label="Cut Off" min={0} max={1} step={0.001}
          value={bayer.cutOff} format={decimal}
          onChange={(value) => store.setBayerSetting('cutOff', value)}
        />
      </>
    );
  }

  return (
    <>
      <SliderRow
        label="Tiling" min={1} max={256} step={1}
        value={noise.tiling} format={integer}
        onChange={(value) => store.setNoiseSetting('tiling', value)}
      />
      <SliderRow
        label="Exposure" min={-5} max={5} step={0.01}
        value={noise.exposureRaw} format={decimal}
        onChange={(value) => store.setNoiseSetting('exposureRaw', value)}
      />
      <SliderRow
        label="Cut Off" min={0} max={1} step={0.001}
        value={noise.cutOff} format={decimal}
        onChange={(value) => store.setNoiseSetting('cutOff', value)}
      />
    </>
  );
}

function HalftonePanel({ store, halftone }: { store: DitherStore; halftone: DitherState['halftone'] }) {
  const { ascii } = halftone;

  return (
    <>
      <div className={styles.choiceRow} role="group" aria-label="Halftone method">
        {METHODS.map((entry) => (
          <button
            key={entry.method}
            type="button"
            className={styles.button}
            aria-pressed={halftone.method === entry.method}
            onClick={() => store.setHalftoneMethod(entry.method)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {halftone.method !== 'ascii' && (
        <div className={styles.shapeRow} role="group" aria-label="Halftone shape">
          {SHAPES.map((entry) => (
            <button
              key={entry.shape}
              type="button"
              className={`${styles.button} ${styles.rankButton}`}
              aria-pressed={halftone.shape === entry.shape}
              onClick={() => store.setHalftoneShape(entry.shape)}
            >
              {entry.label}
            </button>
          ))}
        </div>
      )}

      {halftone.method === 'ascii' && (
        <>
          <label className={styles.textRow}>
            <span className={styles.label}>Text</span>
            <textarea
              className={styles.textarea}
              value={ascii.text}
              rows={2}
              maxLength={64}
              spellCheck={false}
              aria-label="Halftone characters"
              onChange={(event) => store.setAsciiText(event.target.value)}
            />
          </label>
          <SliderRow
            label="Font" min={1} max={100} step={1}
            value={ascii.fontSize} format={integer}
            onChange={store.setAsciiFontSize}
          />
          <div className={styles.marginRow}>
            {MARGINS.map((entry) => (
              <label key={entry.index} className={styles.marginCell}>
                <span>{entry.label}</span>
                <input
                  type="range"
                  className={styles.slider}
                  min={-0.45} max={0.45} step={0.01}
                  value={ascii.margins[entry.index]}
                  aria-label={`${entry.label} margin`}
                  onChange={(event) => store.setAsciiMargin(entry.index, Number(event.target.value))}
                />
              </label>
            ))}
          </div>
        </>
      )}

      <div className={styles.choiceRow}>
        <span className={styles.rowLabel}>Grid</span>
        {ALIGNS.map((entry) => (
          <button
            key={entry.align}
            type="button"
            className={styles.button}
            aria-pressed={halftone.align === entry.align}
            onClick={() => store.setHalftoneAlign(entry.align)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      <SliderRow
        label="Tile" min={1} max={99} step={1}
        value={halftone.tileSize} format={integer}
        onChange={(value) => store.setHalftoneSetting('tileSize', value)}
      />
      <SliderRow
        label="Exposure" min={-5} max={5} step={0.01}
        value={halftone.exposureRaw} format={decimal}
        onChange={(value) => store.setHalftoneSetting('exposureRaw', value)}
      />
      <SliderRow
        label="Lift" min={0} max={0.9} step={0.01}
        value={halftone.lift} format={decimal}
        onChange={store.setHalftoneLift}
      />

      <div className={styles.toggleRow}>
        <Toggle label="Apply Lum" active={halftone.applyLum} onClick={store.toggleHalftoneApplyLum} />
        {halftone.method === 'ascii' && (
          <>
            <Toggle label="Linearized" active={halftone.linearized} onClick={store.toggleHalftoneLinearized} />
            <Toggle label="Inverse" active={ascii.inverse} onClick={store.toggleAsciiInverse} />
          </>
        )}
      </div>

      <label className={styles.colorRow}>
        <span className={styles.label}>Tint</span>
        <input
          type="color"
          className={styles.colorInput}
          value={halftone.tint}
          aria-label="Halftone tint"
          onChange={(event) => store.setHalftoneTint(event.target.value)}
        />
      </label>
    </>
  );
}

function DiffusionPanel({ store, diffusion }: { store: DitherStore; diffusion: DiffusionSettings }) {
  return (
    <>
      <div className={styles.rankRow} role="group" aria-label="Diffusion kernel">
        {KERNELS.map((entry) => (
          <button
            key={entry.kernel}
            type="button"
            className={`${styles.button} ${styles.rankButton}`}
            aria-pressed={diffusion.kernel === entry.kernel}
            onClick={() => store.setDiffusionKernel(entry.kernel)}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <SliderRow
        label="Exposure" min={-5} max={5} step={0.01}
        value={diffusion.exposureRaw} format={decimal}
        onChange={(value) => store.setDiffusionSetting('exposureRaw', value)}
      />
      <SliderRow
        label="Levels" min={2} max={8} step={1}
        value={diffusion.levels} format={integer}
        onChange={(value) => store.setDiffusionSetting('levels', value)}
      />
      <SliderRow
        label="Times" min={1} max={10} step={1}
        value={diffusion.times} format={integer}
        onChange={(value) => store.setDiffusionSetting('times', value)}
      />
      <div className={styles.toggleRow}>
        <Toggle
          label="Temporal"
          active={diffusion.temporal}
          onClick={() => store.setDiffusionTemporal(!diffusion.temporal)}
        />
      </div>
      {diffusion.temporal && (
        <SliderRow
          label="Sparseness" min={2} max={5} step={1}
          value={diffusion.sparseness} format={integer}
          onChange={(value) => store.setDiffusionSetting('sparseness', value)}
        />
      )}
      <SliderRow
        label="Tile" min={1} max={8} step={1}
        value={diffusion.tileSize} format={integer}
        onChange={(value) => store.setDiffusionSetting('tileSize', value)}
      />
      <label className={styles.colorRow}>
        <span className={styles.label}>Tint</span>
        <input
          type="color"
          className={styles.colorInput}
          value={diffusion.tint}
          aria-label="Diffusion tint"
          onChange={(event) => store.setDiffusionTint(event.target.value)}
        />
      </label>
    </>
  );
}

export function DitherControls({ store }: { store: DitherStore }) {
  const { mode, followSourceColor, noise, bayer, halftone, diffusion, clampLow, clampHigh } =
    useSyncExternalStore(store.subscribe, store.getState, store.getState);

  return (
    <div className={styles.controls} role="group" aria-label="Layer dither">
      <div className={styles.modeRow}>
        {MODES.map((entry) => (
          <button
            key={entry.mode}
            type="button"
            className={styles.button}
            aria-pressed={mode === entry.mode}
            onClick={() => store.toggleDitherMode(entry.mode)}
          >
            {entry.label}
          </button>
        ))}
        <button
          type="button"
          className={styles.button}
          aria-pressed={followSourceColor}
          onClick={store.toggleDitherSourceColor}
        >
          Source Color
        </button>
      </div>

      {mode !== 'off' && (
        <div className={styles.panel}>
          {mode === 'halftone' ? (
            <HalftonePanel store={store} halftone={halftone} />
          ) : mode === 'diffusion' ? (
            <DiffusionPanel store={store} diffusion={diffusion} />
          ) : (
            <NoisePanel store={store} mode={mode} noise={noise} bayer={bayer} />
          )}
          <SliderRow
            label="Darkest" min={0} max={1} step={0.01}
            value={clampLow} format={decimal}
            onChange={store.setClampLow}
          />
          <SliderRow
            label="Brightest" min={0} max={1} step={0.01}
            value={clampHigh} format={decimal}
            onChange={store.setClampHigh}
          />
        </div>
      )}
    </div>
  );
}
