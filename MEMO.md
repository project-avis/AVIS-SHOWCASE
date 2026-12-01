# AVIS Showcase — 项目方向与架构约定

## 项目目标

这是一个持续扩展的个人创作展示站，首期聚焦乐队与互动视觉，后续可加入小说企划、独立游戏企划、心得体会等内容。各板块应能独立演进，共享一致的导航、页面框架与视觉基础。

部署目标为 GitHub Pages。初期内容使用仓库内的数据和静态资源，不依赖运行时 CMS 或后端服务。

## 技术栈

- **构建与开发：Vite**。负责本地开发服务器、依赖构建和静态资源打包；配置 GitHub Pages 的仓库路径 `base`。
- **界面：React + TypeScript**。React 将页面拆成可组合、可复用的组件，并根据路由、交互和内容状态更新界面；TypeScript 为组件、内容数据和模块接口提供类型约束。
- **React 与 Three.js 的分工**：React 管导航、页面布局、文本、控件和应用状态；Three.js 管 WebGL 场景、相机、几何体、材质、渲染循环及 shader。通过明确的组件边界把 Three.js 场景挂载到页面，避免 React 每帧参与渲染。
- **页面导航**：使用 SPA 路由组织首页和各内容板块。初期可采用轻量路由方案；只有在页面数量和导航需求明确后再增加复杂路由能力。GitHub Pages 需配置 SPA 刷新回退，或采用 hash 路由避免深链接 404。
- **样式**：优先 CSS Modules；共享设计 token 与全局样式集中管理。优先使用 CSS Grid/Flex、响应式约束、`env(safe-area-inset-*)` 和 `prefers-reduced-motion`。
- **实时视觉**：使用 Three.js 与 GLSL shader。复杂视觉效果按场景、材质、shader、后处理和交互拆分；WebGL 不可用或设备性能不足时提供静态图像/轻量回退。
- **音频（需要时）**：使用 `HTMLAudioElement` 与 Web Audio API。播放生命周期由独立音频模块管理；视觉模块只订阅分析值，不直接拥有或重建播放器状态。尊重浏览器用户手势播放限制。
- **内容与资源**：结构化内容放在各 feature 自己的 `content/` 或 `data/` 中；图片、字体、音频、视频等放在对应 feature 的 `assets/` 或 `public/assets/`。不把大段内容硬编码进页面组件。
- **质量与部署**：启用 TypeScript strict；通过 GitHub Actions 构建并部署 GitHub Pages。新增依赖需对应明确需求，并考虑维护成本与构建体积。

## React 的作用

React 是网站的**界面层与交互组织工具**，不是构建工具，也不是 3D 引擎。它将导航栏、内容页面、全局播放器等拆成组件，并负责根据用户操作和应用状态更新 DOM。

选择 React 的主要理由是后续板块会持续增加：每个板块可以拥有自己的页面和子组件，同时复用全站布局、导航、按钮、排版与播放器。TypeScript 则让这些组件和数据之间的约定更清晰。Three.js 仍独立负责 GPU 图形和 shader 渲染。

## 建议目录结构

```text
.
├── AGENTS.md
├── MEMO.md
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── public/
│   ├── favicon.svg
│   └── assets/                 # 需保持原始文件名/路径的静态资源
├── src/
│   ├── main.tsx                # React 入口
│   ├── app/
│   │   ├── App.tsx             # 应用根组件
│   │   ├── router.tsx          # 页面路由
│   │   └── layout/             # 全站框架、导航、页脚
│   ├── components/             # 可跨板块复用的通用 UI
│   ├── styles/
│   │   ├── tokens.css
│   │   ├── global.css
│   │   └── utilities.css
│   ├── features/               # 独立内容板块；按需新增或移除
│   │   ├── home/
│   │   │   ├── pages/
│   │   │   └── components/
│   │   ├── band/               # 乐队、作品、演出
│   │   │   ├── pages/
│   │   │   ├── components/
│   │   │   ├── content/
│   │   │   ├── assets/
│   │   │   └── audio/           # 若有播放器/音频分析逻辑
│   │   ├── visual/             # Three.js 互动视觉
│   │   │   ├── components/     # React 与场景的挂载边界
│   │   │   ├── scenes/
│   │   │   ├── shaders/
│   │   │   ├── materials/
│   │   │   └── assets/
│   │   ├── novels/             # 小说与小说企划
│   │   │   ├── pages/
│   │   │   ├── components/
│   │   │   ├── content/
│   │   │   └── assets/
│   │   ├── games/              # 独立游戏与开发企划
│   │   │   ├── pages/
│   │   │   ├── components/
│   │   │   ├── content/
│   │   │   └── assets/
│   │   └── essays/             # 心得、随笔与文章
│   │       ├── pages/
│   │       ├── components/
│   │       ├── content/
│   │       └── assets/
│   ├── hooks/                  # 跨板块通用 React hooks
│   ├── lib/                    # 无 UI 依赖的通用工具
│   └── types/                  # 跨板块共享类型
└── .github/
    └── workflows/
        └── deploy.yml
```

目录只作为扩展时的目标形态，不要求首期一次性创建所有空文件夹。新增板块时优先在 `features/` 下建立独立目录；只有确实跨板块复用的组件、类型或工具才提升到 `components/`、`types/`、`lib/`。

## 架构约定

- 全站导航和共享外壳由 `app/` 管理；各板块页面、内容和专属样式归属自己的 `features/<name>/`。
- 全局播放器等跨页面持续存在的功能挂在共享布局层，切换路由时不得意外卸载或重置。
- 内容数据与展示组件分离。文章类内容可选 Markdown/MDX；结构化演出、作品、游戏条目等使用有类型定义的数据文件。避免过早引入 CMS。
- Three.js 场景由 feature 内的 React 组件创建和销毁；资源、事件监听器、动画循环和 WebGL 上下文必须在卸载时清理。React 不承担逐帧更新。
- shader 源码独立存放并按场景/材质组织；公共 uniform、色彩和坐标约定应集中定义，避免场景间复制后漂移。
- 首屏视觉需有静态回退；遵守 `prefers-reduced-motion`，将性能设置和内容可读性优先于持续运行的复杂效果。
- GitHub Pages 的静态路径使用 Vite `base` 配置；所有资源引用需兼容仓库名子路径。选择 history 路由时同时提供刷新回退方案。
- 不提交构建产物、私有素材、版权不明的资源或密钥。音频、视频等大文件需评估 GitHub Pages 的体积限制，必要时使用合适的外部托管。

## 实施边界

- 当前阶段以版面与技术验证为主，不实现真实 CMS、后端 API 或尚未确定的内容系统。
- 暂不采用 Unity WebGL；复杂实时图形以 Three.js + GLSL 为实现方向。
- 首期先落地必要的路由、全局布局和实际需要的 feature，不为尚未实现的板块预建空壳代码。
- 新增依赖时说明用途；优先使用浏览器平台能力与少量稳定依赖。

## 验证重点

- 桌面宽屏、手机窄屏和手机横屏均可阅读、导航和操作；安全区与底部固定控件不遮挡内容。
- 直接访问和刷新深层页面在 GitHub Pages 上可正常工作。
- 页面导航时共享播放器或其他全局状态按预期保持。
- WebGL 不可用、用户减少动效或设备性能不足时，页面仍可用且内容可读。
- Three.js 页面切换后能正确释放动画循环、事件监听、GPU 资源和渲染上下文。
- 键盘焦点、按钮名称、颜色对比度及媒体播放限制通过检查。

## 对话归档

- 与 AI 的对话记录通过 `/export` 导出后统一放在项目根目录 `.transcripts/`，仅作本地持久保存，不提交版本控制（已写入 `.gitignore`）。
- 当前归档：`.transcripts/2026-12-01-优化QR区域等.txt`（2026-12-01，QR 区域与导航等改动）。
