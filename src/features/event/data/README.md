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

本地海报放在 `src/features/event/data/images/events/<活动id>/poster/`。当活动未配置 `bg` 时，系统按文件名排序并自动选用此目录中的第一张 PNG、JPG、JPEG、WEBP、AVIF 或 GIF 图片。

配置 `bg` 时优先使用配置指定的图片：

```json
"bg": "./images/events/event-001/poster/custom.jpg"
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
- `--event-focus-spin-duration` 和 `--event-focus-spin-ease-power` 控制轮播总时长与先快后慢的缓动。滚动跟随同一动画时间轴，末项居中后直接停稳，不做额外回弹。
- 展开列表时立刻开始轮播，不等待 Area 展开动画结束。活动列表为空时不聚焦任何项目；启用减少动态效果时直接定位并聚焦终点。
- 手动滚动只保存位置。鼠标实际悬停、点击和键盘聚焦仍可选择活动；切换 Tab 保留状态。
- 状态逻辑与样式统一使用小写 `past`、`ongoing`、`upcoming`；显示文案通过枚举的 `en`、`zh` 修改。
- 活动当地日期结束后为 Past；开始前 7 天起至活动结束前为 Ongoing（含当天），更远的活动为 Upcoming。状态刷新定时器会在进入 7 天范围和活动结束时更新，后台恢复时立即校正。
- 按压回弹只改变相对焦点尺寸的偏移。回弹过程中失去或获得焦点时，基础尺寸继续独立过渡，释放结束的偏移归零，不会跳回释放时记录的尺寸。
