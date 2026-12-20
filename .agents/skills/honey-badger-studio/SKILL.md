---
name: honey-badger-studio
description: >
  Honey Badger Studio 统一工作流（对齐《野马效应》样本规范）：冷灰蓝平涂 2D 条漫（#1b2430/#2a3442/#d5d8dd + 唯一正红 #c0272d）+ 拟人蜜獾角色（空白灰脸 + 仅两只纯黑空洞眼，两色背毛披肩，只改服装不改性别）+ 中文单语粗宋体字幕（顶部 68px 金句 + 底部 42px 旁白 + 关键词高亮）+ 无英文行/无水印/无图表/无进度条 + 4 章 90–100s 结构 + 慢速 Ken Burns 硬切运镜。
---

# Honey Badger Studio · 《野马效应》同款制作工作流

1. **Step 1**：`python scripts/new_project.py "<中文主题>" "<english_slug>" --en-title "<ENGLISH TITLE>"` → 写 `facts.md`、`storyboard.md`、`script.json`（4 章结构、90–100s、约 31 句、单句 `≤20 字`、顶部金句 `headline` + 底部旁白 `zh` + `keywords` 红/金/蓝高亮）。
2. **Step 2**：`python scripts/prepare_and_validate.py projects/<topic>` → 校验时长、字数、`headline` 与 `keywords` 高亮格式，拆分生图清单。
3. **Step 3**：`python engine/render.py projects/<topic> --preview 30` 与 `--stills 1.5 15.5 94.5` → **0 额度线框预演与排版盲测**（确认无水印/无英文行/无图表/无进度条/无尘埃纸屑）。
4. **Step 4**：批量生成 16:9 冷灰蓝平涂 PNG（唯一高饱和正红 `#c0272d`，**拟人蜜獾**：空白灰脸 + 纯黑空洞眼 + 小低圆耳 + 两色背毛披肩，只改服装不改性别）至 `assets/inbox/` → `python scripts/prepare_and_validate.py projects/<topic> --ingest-inbox`（`1.14×` 超采归一化）。
5. **Step 5**：`--fast-preview` 草稿预览；`--chunks 16 --jobs 4`（或 `--only 4,5` 增量重渲）或 `git push` 触发 Modal 云渲染。
6. **Step 6**：`python engine/qa.py projects/<topic>/renders/final.mp4` 校验并同步导出至 `F:\完整影片-CH\`。
