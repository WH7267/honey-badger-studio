---
name: honey-badger-studio
description: >
  Honey Badger Studio 融合工作流：冷灰暗黑拟人蜜獾 2D 条漫 + 黑金无框数据图表 + 0 额度 Canvas 2D 30 秒线框运镜预演与 AI 插画精渲双模式 + Google Flow/Gemini 批量生图冷灰 1.14x 归一化 + 本地分块增量渲染（--only）与 Modal 云端切片并发 + qa.py 质检归档至 F:\完整影片-CH。
---

# Honey Badger Studio · 统一 6 步单兵工作流

1. **Step 1**：`python scripts/new_project.py "<中文主题>" "<english_slug>" --en-title "<English Title>"` → 写 `facts.md`、`storyboard.md`（7 列盲看表）、`script.json`（60–260s，前 5 秒零行话，首句 `≤15 字`，单句 `≤20 字`，只改蜜獾服装不改性别）。
2. **Step 2**：`python scripts/prepare_and_validate.py projects/<topic>` → 前置拦截校验并拆分 AGY / Gemini Web / Google Flow 清单。
3. **Step 3**：`python engine/render.py projects/<topic> --preview 30` 与 `--stills 2.5` → **0 额度 30 秒线框运镜预演 + 3 秒路人盲测 + 看图改图四问**。
4. **Step 4**：批量生成 16:9 条漫 PNG 至 `assets/inbox/` → `python scripts/prepare_and_validate.py projects/<topic> --ingest-inbox`（冷灰暗黑 + `1.14×` 超采归一化）。
5. **Step 5**：`--fast-preview` 极速草稿预览；`--chunks 16 --jobs 4`（或 `--only 4,5` 局部补渲）或 `git push` 触发 Modal 云渲染。
6. **Step 6**：`python engine/qa.py projects/<topic>/renders/final.mp4` 校验并同步导出至 `F:\完整影片-CH\`。
