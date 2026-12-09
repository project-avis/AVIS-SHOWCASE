# 活动素材

在 `events/<活动id>/poster/` 放 PNG、JPG、JPEG、WEBP、AVIF 或 GIF 图片。未设置活动 `bg` 时，会按文件名排序并自动使用第一张图。

活动 ID 例如 `1`，海报目录为 `events/1/poster/`。`bg` 若指定图片路径或外链，则优先使用该图片。可选 `bgoffset` 为 0–100 的百分比数值，控制纵向取景；默认 50。

Detail 的 `media.src` 同样从 `events/<活动id>/` 下解析，例如 `/poster` 或 `/recap`；指向文件夹时按文件名取第一张图片。活动没有对应目录时，detail 信息不显示。
