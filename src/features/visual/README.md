# Visual effects

`FSBGLayer` is the bottom full-viewport layer. `ContentLayer` is its sibling above it and contains the existing page UI. Set `--fsbg-opacity` and `--content-layer-opacity` independently in `src/styles/tokens.css` or on `:root`. `window.SwitchFSBGFX(...names)` replaces the active effect stack; arguments are ordered bottom to top, so the first name is the lowest layer.

## Layer stack

One shared WebGL2 canvas and renderer composites the whole background. Each layer owns an effect runtime, an independent dither store and a blend mode. Layers render into their own display-resolution targets, dither runs per layer before blending, and the targets are combined bottom-to-top in a ping-pong layer stack with 27 Photoshop-style modes ported from the Unity project's `BlendLibrary.hlsl` (`Normal` through `Luminosity`, including the HSL modes). The final stack is presented opaque over `#050505`.

Per-layer quality (`maxFps`, `renderScale`, `maxPixelRatio`) still applies: only layers whose interval elapsed or whose content changed re-render, and the stack recomposites only when at least one layer rendered. The canvas pixel ratio is capped by the highest `maxPixelRatio` in the current stack. The home page randomly switches effect + persisted dither preset on entry and on `pointerdown` inside the Home tab, cross-dissolving the old stack into the new one over 1 second; the `FSBGLayerControls`, `DitherControls` and preset panel components remain in the codebase but are not mounted. Hidden layers stop rendering and are skipped by the composite (all hidden clears the canvas to the background color).

## Effect packages

Each directory under `Effect/` is a self-contained effect package. `effect.json` declares the effect's layer types, sources, opacity, blend mode, post-processing order and controls. A registered runtime factory consumes the package; file extensions and folder names are organizational only. This repository implements BeneathOcean, CloudFlight and MorningCommute; the image, video, GIF and generic post-processing manifest forms below define the package convention for adding those renderers and passes.

Suggested package layout (include only directories used by that effect):

```text
Effect/<EffectName>/
├── effect.json
├── main.shader                 # optional primary shader
├── HLSL/                       # optional HLSL sources
├── GLSL/                       # optional GLSL sources
├── Textures/                   # shader texture maps
├── Images/                     # image layers
├── Videos/                     # video layers and optional posters
├── Gifs/                       # animated image layers
└── PostProcessing/             # ordered post-process shader passes
```

Example manifest with shader, texture, post-processing and tunable controls:

```json
{
  "name": "BeneathOcean",
  "type": "shader",
  "layers": [
    { "id": "ocean", "type": "shader", "source": "main.shader", "opacity": 1, "blendMode": "normal" },
    { "id": "caustics", "type": "image", "source": "Textures/caustics.webp", "opacity": 0.35, "blendMode": "screen" }
  ],
  "postProcessing": [
    { "id": "grade", "source": "PostProcessing/color-grade.shader", "uniforms": { "strength": 0.2 } }
  ],
  "controls": {
    "waveSpeed": { "default": 0.5, "min": 0, "max": 2, "step": 0.05 },
    "raySteps": { "desktop": 16, "mobile": 10 },
    "renderScale": { "desktop": 0.25, "mobile": 0.25 },
    "maxPixelRatio": { "desktop": 1.5, "mobile": 1.2 },
    "maxFps": { "desktop": 30, "mobile": 30 }
  }
}
```

Use the same `layers` array for single or mixed media effects. Supported layer types are `image`, `video`, `gif` and `shader`; common fields are `id`, `source`, `opacity`, `blendMode` and optional `postProcessing`. Add type-specific fields only when needed, such as image `fit`/`position` or video `muted`/`loop`/`playsInline`/`poster`. GIFs use browser image decoding and may be costly at large dimensions.

Example media-only manifests:

```json
{ "name": "StillWater", "type": "image", "layers": [{ "id": "still", "type": "image", "source": "Images/water.webp", "fit": "cover", "opacity": 1, "blendMode": "normal" }] }
```

```json
{ "name": "DeepCurrent", "type": "video", "layers": [{ "id": "current", "type": "video", "source": "Videos/current.mp4", "poster": "Videos/current-poster.webp", "muted": true, "loop": true, "playsInline": true, "opacity": 1, "blendMode": "screen" }] }
```

```json
{ "name": "DriftingLight", "type": "gif", "layers": [{ "id": "light", "type": "gif", "source": "Gifs/light.gif", "opacity": 0.8, "blendMode": "screen" }] }
```

`BeneathOcean` renders its source at reduced linear resolution and is upscaled into the layer target. Its runtime declares 10fps; the compositor pauses while the document is hidden and skips renders when nothing changed. The shader declares CC BY-NC-SA 3.0; its attribution and license notice are retained in `main.shader` and the effect manifest.

Add an effect by implementing a runtime factory and registering it in `effectRegistry.ts`; `window.SwitchFSBGFX('EffectName')` builds normal-blend layers from those names. Unknown names throw. The effect stack is persistent even if the function is called before `FSBGLayer` mounts. `switchRandomFSBG()` picks an effect (excluding the current one) plus a preset from the persisted dither preset library (excluding the last one when possible); `SiteLayout` calls it when Home is entered and on pointerdown inside the Home tab. Other pages keep the current stack.

`CloudFlight` ports Shane's Cloud Flight shader. Its runtime generates the 256×256 RGBA noise texture for the shader's texture-lookup noise at runtime, and morphs between cloud arrangements at random 28–38 second intervals (see `controls.modePool`, `intervalMin`, `intervalMax` and `transitionDuration` in `effect.json`).

`MorningCommute` ports the four-pass Shadertoy of the same name: Buffer A ray-marches the scene with blue-noise jitter and 20% temporal feedback, Buffer B accumulates shadow-marched god rays in one quadrant at half resolution, Buffer C blur-weights the distance buffer, and the image pass applies chromatic separation, god-ray blur, gamma and vignette. Directional light ray intensity, sun intensity and output brightness are exposed in `effect.json`. Its runtime executes the intermediate passes in the `onFrame` hook into RGBA16F targets; Buffer A uses ping-pong targets because it reads its previous frame. The shader's integer hash is replaced by a float grid hash for GLSL ES 1.00.
