# Dither 后处理（从 Unity 迁移）

来源：`UnityProject/Dithering/Assets/Project/Shader/Dither.shader`、`Dither.hlsl`（Halftone）；ASCII 图集与排序来自 `DitherHalftone.cs` / `DitherHalftoneEditor.cs`；控件定义来自 `DitherShader.cs`。

## 文件

| 文件 | 作用 |
| --- | --- |
| `shaders/fullscreen.vert` | 全屏三角形/四边形顶点着色器 |
| `shaders/common.glsl` | 亮度、`clampValue`（HSV Value 截断）等公共函数 |
| `shaders/blueNoise.frag` | 蓝噪声 |
| `shaders/bayer.frag` | Bayer 阈值量化 |
| `shaders/halftone/common.glsl` | 网格对齐（Quad / Hex / Staggered）、旋转网屏、SDF 形状、RGB→CMYK |
| `shaders/halftone/sdf.frag` | SDF 半色调（Circle / Hexagon / Hexagram / Square / Heart） |
| `shaders/halftone/ascii.frag` | 文字半色调 |
| `shaders/halftone/cmyk.frag` | CMYK 四色网点 |
| `shaders/diffusion/diffuse.frag` · `quantize.frag` · `final.frag` | 误差扩散的多 pass 着色器 |
| `shaders/luminance.frag` | 按 tile 取平均亮度，对应 Unity `_HalftoneLumTex` |
| `effects/DitherEffect.ts` | 效果基类：持有 material，声明是否需要亮度图 |
| `effects/BlueNoiseEffect.ts` · `BayerEffect.ts` | 蓝噪声/Bayer 各自的状态、贴图与释放 |
| `effects/HalftoneEffect.ts` | 半色调公共 uniform（tile、align、exposure、source、clamp、tint） |
| `effects/HalftoneSdfEffect.ts` · `HalftoneAsciiEffect.ts` · `HalftoneCmykEffect.ts` | 三种半色调方法各自的附加状态 |
| `effects/DiffusionEffect.ts` | 误差扩散：核权重、误差贴图迭代与量化（对应 Unity DIFFUSION_LAYER） |
| `effects/asciiAtlas.ts` | Canvas 图集、亮度排序、反色、阈值查找纹理 |
| `effects/exposure.ts` | 编辑器 Exposure Raw → 幂指数映射 |
| `effects/patternTexture.ts` | 噪声贴图加载（占位 → 真实贴图，就绪后通知重绘） |
| `LuminancePass.ts` | 低分辨率亮度图：每 tile 一次 8×8 分层平均 |
| `DitherPostProcessor.ts` | 场景 → 源 RT → 亮度图 → 当前 effect 全屏 quad → 图层输出 RT |
| `ditherSettings.ts` | 每层独立的 store 工厂（模式、方法、参数） |
| `DitherControls.tsx` | 逐层调试按钮与参数面板（当前未挂载） |
| `presets/` | 后处理预设：`ditherPresets.json` 为唯一持久化文件，所有端读取同一份；开发端点写回文件，旧 localStorage 首次自动迁移；Home 随机切换从这里读取预设 |
| `textures/` | Unity 复制的 BlueNoise / Bayer2·4·8·16 |

## 模式与参数

| 模式 | 参数 |
| --- | --- |
| Blue Noise | Tiling、Exposure、Cut Off、Source Color |
| Bayer | Rank（2×2/4×4/8×8/16×16，各自记忆 Tiling）、Exposure、Cut Off、Source Color |
| Halftone · SDF | Shape、Grid、Tile、Exposure、Lift、Apply Lum、Source Color、Tint |
| Halftone · ASCII | 文字（≤64 code point）、Font、L/R/T/B Margin（−0.45–0.45）、Linearized、Inverse、Grid、Tile、Exposure、Lift、Apply Lum、Source Color、Tint |
| Halftone · CMYK | Shape、Grid、Tile、Exposure、Lift、Apply Lum、Source Color、Tint（Source Color 关闭时输出灰度） |
| Diffusion | Kernel（Floyd / Jarvis / Atkinson / Werness）、Exposure、Levels、Times、Temporal（Sparseness 2–5）、Tile、Source Color、Tint |

共用：Darkest / Brightest（`_GrayscaleClampLow/High`）。

Halftone 共用 Lift（0–0.9）：在生成网点前执行 `mix(lum, 1.0, lift)`，同时抬升网点面积与 Apply Lum 的乘数，默认 0。半色调的网点面积 ∝ `lum²`，再乘 `lum` 后平均亮度约 ∝ `lum³`，暗部会直接落到纯黑；Lift 用于恢复暗部覆盖。

## 算法

- **Exposure**：`raw >= 0 ? raw + 1 : -1 / (raw - 1)`，作为 `pow(lum, 1/exposure)`。
- **亮度**：`LuminancePass` 在 `ceil(W/tile) × ceil(H/tile)` 的 R8 目标中，对每个 tile 做 8×8 分层平均；仅半色调模式运行。
- **SDF**：`p = local * 0.5`，`level = -(1-lum) * k * r`，`dot = step(sdf(p, r), level)`。
- **ASCII**：图集 8 列，按单元覆盖率排序；阈值查找烘焙为 1024×1 RGBA8 纹理，避免 GLSL ES 1.00 动态数组索引。图集 `flipY = false`；缩小采样使用 mipmap 避免细笔画丢失。
- **CMYK**：四块网屏角 15°/75°/0°/45°（随 `uTime` 旋转）与 0/0.33 偏移；各色版取源图 CMYK 分量生成网点，从白色做减法混合。
- **Diffusion**：按 `ceil(W/Tile) × ceil(H/Tile)` 分辨率维护误差贴图（RG16F），每帧迭代 Times 次：先按核权重收集邻居误差，再量化为 Levels 档并把 `lum + incoming - quantized` 写回误差；误差跨帧保留。Times=1 时等价于逐帧推进的时序扩散。
- **Temporal**：开启后每帧只量化 1/Sparseness² 的像素网格（`pixel mod Sparseness` 与 `frame mod Sparseness²` 匹配），其余像素沿用上一帧的量化值与误差（对应 Unity `_DiffusionTemporal`）。非均匀或动态的源下，Jacobi 迭代（尤其含反向权重的对称宽核 Werness）难以收敛到固定图案，整幅图案会持续漂移；Temporal 冻结大部分像素，只让 1/Sparseness² 缓慢刷新，使抖动图案稳定并保留可控的时序变化。
- **Source Color**：噪声 / Bayer 网点的颜色取源图颜色（关闭时为白色）；SDF/ASCII 的墨色同样取源图单元中心颜色，网点或字形作为遮罩；CMYK 关闭时输出灰度，开启时保留青/品/黄网点颜色。
- **后处理**：`Apply Lum` 时整体乘回 `lum`；然后 `clampValue`、乘 Tint。Inverse 在分析后反色图集，保持字形覆盖率排序。
- **分辨率**：Tile 以显示像素计。Dither 输出写入图层全分辨率目标；源场景仍按 effect 的 `renderScale` 低分辨率渲染。Dither 关闭时源 RT 经一次放大 pass 写入图层目标。

## 接入

`FSBGCompositor` 为每个图层创建独立的 `DitherPostProcessor`，并注入该层的 store 读取函数与图层输出 RT。图层内容变化（参数调整、贴图就绪、缩放）时只重绘该层，再重新合成图层栈。Dither 关闭时 compositor 跳过后处理器并直接放大源 RT。
