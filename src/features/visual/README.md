# Visual effects

`FSBGLayer` is the bottom full-viewport layer. `ContentLayer` is its sibling above it and contains the existing page UI. Set `--fsbg-opacity` and `--content-layer-opacity` independently in `src/styles/tokens.css` or on `:root`. `window.SwitchFSBGFX(...names)` replaces the active effect stack; arguments are ordered bottom to top, so the first name is the lowest layer.

## Effect packages

Each directory under `Effect/` is a self-contained effect package. `effect.json` declares the effect's layer types, sources, opacity, blend mode, post-processing order and controls. A registered React renderer consumes the package; file extensions and folder names are organizational only. This repository implements the BeneathOcean reference renderer and its BeneathOceanOptimized copy; the image, video, GIF and generic post-processing manifest forms below define the package convention for adding those renderers and passes.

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
  "name": "BeneathOceanOptimized",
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

`BeneathOceanOptimized` starts as a full copy of `BeneathOcean`. Its renderer adds generic scheduling limits: 30fps on desktop and mobile, pausing while hidden, and skipping renders when viewport size and pixel ratio are unchanged. It also renders at quarter linear resolution and lets the canvas scale the result to full viewport size. The shader and visual controls otherwise remain identical to the reference effect. The copied shader declares CC BY-NC-SA 3.0; its attribution and license notice are retained in `main.shader` and the effect manifest.

Add a renderer and register its name in `effectRegistry.ts` before calling `window.SwitchFSBGFX('EffectName')`. Each registered effect is composited as a full-screen stack item; set its blend mode and opacity in the registry. Unknown names throw. The effect stack is persistent even if the function is called before `FSBGLayer` mounts. On page startup, `FSBGLayer` calls `SwitchFSBGFX('BeneathOceanOptimized')` as the default.
