# Event 配置

- 页面结构：`TopicContainer > EventTab > AreaLists > LiveShowArea/SaloonArea > AreaTitlePart + EventScrollList > Item`。各 `XXXTab` 是 `TopicContainer` 的同级页面，Event 内没有额外 clip/body/item-row 包装。
- `event.json`：当前活动。`event.example.json`：完整配置与最小配置范例，不会加载为真实活动。
- `event-enums.json`：`tags` 定义六种标签的 ID、中英文和颜色；`statuses` 定义三种状态的中英文。引用时保留 ID，只修改展示文本和颜色。
- Tag 的 `color` 使用六位十六进制颜色（例如 `#a8bca0`）；文字、边框与底色复用同一个颜色，并使用各自的透明度参数。
- 每条活动必填唯一 `id`、`date` 和双语 `location`。活动 `id` 可用于其他配置引用活动，也用于按目录查找海报；Area 的 `id` 仍需保留。
- `serial`、`tags`、`recordIcon`、`bg` 均可省略。`serial` 在当前语言为空时不显示，`tags` 为空数组时不显示。Record 按钮当前仍隐藏。
- 标签使用 JSON 数组，例如 `"tags": ["Event", "Uni"]`；按数组顺序渲染在 Location、Serial 之后。可用 ID：`Uni`、`InterUni`、`Event`、`Showcase`、`Support`、`Headline`。
- `tokens.css` 中的 `--font-family-event-tag` 和 `--event-tag-*` 控制字体、字号、间距、圆角、内边距、描边、底色和焦点透明度。`--event-tag-fill-opacity`、`--event-tag-border-opacity` 使用百分比；设为 `0%` 可取消底色或描边。

## 背景图片

本地素材放在 `src/features/event/data/events/<活动id>/`，海报放在其 `poster/` 子目录。当活动未配置 `bg` 时，系统按文件名排序并自动选用 `poster/` 中的第一张 PNG、JPG、JPEG、WEBP、AVIF 或 GIF 图片。活动没有对应目录时，其 Detail 信息不显示。

配置 `bg` 时优先使用配置指定的图片：

```json
"bg": "/poster/custom.jpg"
```

这里的本地路径相对于 `event.json` 所在的 `data/` 目录。Vite 会把选中的图片作为静态资源打包。

替换为外链时，只改同一个字段：

```json
"bg": "https://cdn.example.com/events/my-show.jpg"
```

外链应能被浏览器直接加载。`bg` 省略或为空时使用 ID 海报回退；没有匹配海报时显示默认黑色底色。

海报横向铺满 Item，纵向保持原图比例；超出卡片的图片会被裁切。可选字段 `bgoffset` 使用 0–100 的百分比数值控制纵向取景：`0` 靠上、`50` 居中、`100` 靠下，默认值为 `50`。示例中的 `bgoffset: 35` 会将取景位置下移到 35%。图片上方有一层从左侧较暗逐渐过渡到右侧透明的渐变遮罩。

`tokens.css` 中的 `--event-bg-idle-opacity` 与 `--event-bg-idle-opacity-gradient` 控制未焦点图片的透明度；焦点态使用 `--event-bg-focused-opacity-gradient` 覆盖 idle 设置。图片以 Item 内的稳定 `<img>` 节点显示，焦点变化只更新透明度与遮罩。

## 自动滚动与焦点

- EventScrollList 使用自定义滚动条，原生滚动行为仍由列表承担。仅内容溢出时显示滑块；滚轮、触屏、键盘或滑块交互后渐显，空闲后渐隐。`tokens.css` 的 `--event-scrollbar-gutter`、`--event-scrollbar-thumb-width` 和 `--event-scrollbar-idle-delay` 可调整槽宽、滑块宽度和渐隐延迟。
- 以实际活动高度计算滚动范围，不插入首尾占位空白。内容可滚动时，底部极限为最后一条活动的底边。
- 每次展开列表时，以第一个非 Past 为终点；如果全部为 Past，则以最后一项为终点。从终点向前最多取 `--event-focus-spin-max-items` 项作为本轮焦点序列。
- 起始 Item 按同一规则定位：能居中就居中，超出滚动边界则停在顶部或底部。随后焦点切换与滚动同步进行，持续时间按实际经过的 Item 数缩放。
- `--event-focus-spin-duration` 和 `--event-focus-spin-ease` 控制轮播总时长与 cubic-bezier 缓动；默认曲线先慢、中段快、末段慢。滚动跟随同一动画时间轴，末项居中后直接停稳，不做额外回弹。
- 展开列表时立刻开始轮播，不等待 Area 展开动画结束。活动列表为空时不聚焦任何项目；启用减少动态效果时直接定位并聚焦终点。
- 手动滚动只保存位置。鼠标实际悬停、点击和键盘聚焦仍可选择活动；普通浏览时切换 Tab 保留状态。详情打开时切离 Tab 会清空详情选择、焦点及临时动画状态；返回后保留展开的 Area，重新播放列表展开滚动。
- 状态逻辑与样式统一使用小写 `past`、`ongoing`、`upcoming`；显示文案通过枚举的 `en`、`zh` 修改。
- 活动当地日期结束后为 Past；开始前 7 天起至活动结束前为 Ongoing（含当天），更远的活动为 Upcoming。状态刷新定时器会在进入 7 天范围和活动结束时更新，后台恢复时立即校正。
- 按压回弹只改变相对焦点尺寸的偏移。回弹过程中失去或获得焦点时，基础尺寸继续独立过渡，释放结束的偏移归零，不会跳回释放时记录的尺寸。

## Item 详情

- 点击 Item 打开详情区；详情打开时再点同一 Item 会关闭，点另一 Item 会切换详情目标。鼠标悬停只改变焦点，不切换详情。
- 面板首次显示从页面右侧屏外进入；开关共用 `--event-detail-shift-duration`、`--event-detail-shift-ease`，卡片、面板和列表滚动使用同一起始时间。`data-open` 仅表示语义状态，不设置面板的动画起止样式。
- `tokens.css` 的 `--event-detail-left-ratio`、`--event-detail-right-inset-ratio` 控制详情区左右边界；`--event-detail-best-rows`、`--event-detail-best-aspect-width`、`--event-detail-best-aspect-height` 控制最佳尺寸。
- `--event-detail-shift-range-rows` 与 `--event-detail-shift-power` 控制被选 Item 与邻近 Item 的非线性左移衰减；`--event-detail-card-left-inset` 控制被选卡片目标左边距。
- `--event-detail-selected-opacity` 控制当前打开详情的 Item 卡片透明度。
- `--event-detail-marker-enter-start-opacity`、`--event-detail-marker-exit-start-opacity` 分别控制三角指示器入场、退场的起始透明度，默认 `1`、`0`，范围 `0–1`；同时作为反向动画的对应终点。动画中途反向时沿用当前透明度，保持连续。
- 点击卡片时显示左侧 base64 三角指示器，重复点击或改选其他卡片时反向收回；动画中途再次切换会反向当前动画。`--event-detail-marker-width`、`--event-detail-marker-height`、`--event-detail-marker-edge-overlap`、`--event-detail-marker-initial-angle`、`--event-detail-marker-overshoot` 和 `--event-detail-marker-duration` 控制尺寸、边缘重叠、起始角度与 elastic 动画；`--event-detail-marker-breathe-*` 控制轮廓呼吸光。
- `--event-detail-shift-duration`、`--event-detail-shift-ease` 控制详情开关动画；详情已经打开时切换卡片使用 `--event-detail-item-switch-duration`、`--event-detail-item-switch-ease`。`--event-detail-slide-gap` 控制详情层离屏距离。详情层只由 WAAPI 驱动，不叠加 CSS 过渡。
- `--event-detail-complete-time-percent` 控制详情开关及卡片切换的完成时间百分比，默认 `85%`。到达原始时长的该比例后，卡片、详情面板和滚动条立即提交到最终位置，并解除交互锁；关闭详情时同时恢复列表高度。阈值前保留原缓动速度，`100%` 完整播放，`0%` 直接完成，越界值限制在 0–100%，无效值使用 85%。
- `--event-detail-feather-distance` 控制详情层边缘羽化宽度；`--event-detail-feather-gradient-x`、`--event-detail-feather-gradient-y` 可分别调整四周的渐变过渡。
- 最佳容器高度按 Area 中实际卡片高度与间距计算；短列表会扩展并在容器内垂直居中，长列表仍在自己的滚动范围内滚动。

## 详情信息（details）

- 每个活动可配置 `details`：单条 info 直接写对象，多条 info 写数组。每条 info 由可选的 `media`、`text`、`link` 组合；三者都没有时忽略该条。
- `media.type`：`poster` 未配置 `src` 时取 `/poster`；`photo` 与 `video` 使用配置的 `src`。`video` 当前只显示静态封面，灯箱查看大图。
- `media.src` 从该活动 id 的目录下解析：`src: "/poster"` 指向 `events/<活动id>/poster/`。`src` 为文件夹时按文件名取第一张图片；文件不存在或文件夹内没有图片时不显示媒体。外部 URL（`https:`、`data:` 等）原样使用。
- 活动在 `data/events/` 下没有对应 id 目录时，该活动的全部 detail 信息不显示。
- `text`：`content` 双语文本；`y` 为文字框中心在详情高度的比例（0–1）；`width` 为相对宽度（0–1）。高度随文字自动计算。
- `link`：`url` + `label` 双语；渲染为详情底部的胶囊按钮，新窗口打开。
- 媒体水平中心对齐详情宽度的 `--event-detail-media-center-x`（默认 38.4%），垂直中心由 `--event-detail-media-center-y` 控制；文字中心轴对齐 `--event-detail-text-center-x`（默认 61.8%）。越界时向框内夹紧。
- 图片与视频封面等比放大到详情框内的最大尺寸；点击打开灯箱，居中放大、背景模糊，点击遮罩、关闭按钮或按 Esc 退出。
- 打开活动或切换活动时，第一条 info 从上方缓降淡入，旧 info 向下淡出；多条 info 时左右箭头切换，切换为原位交叉淡入淡出。
- 详情区打开后整块拦截指针事件，避免 hover 与点击穿透。
- 相关参数集中在 `tokens.css` 的 `--event-detail-media-*`、`--event-detail-info-*`、`--event-detail-text-*`、`--event-detail-arrow-*`、`--event-detail-link-*`、`--event-lightbox-*`。

## 粒子截图开关

- `src/app/animationSettings.ts` 的 `PARTICLE_SNAPSHOTS_ENABLED` 暂设为 `false`：停用后台截图、截图观察器与定时器、切 Tab 截图及粒子离场效果。恢复时改为 `true`。
