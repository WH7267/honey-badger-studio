---
name: honey-badger-studio
description: >
  Honey Badger Studio 融合工作流：冷灰暗黑拟人蜜獾 2D 条漫 + 黑金无框数据图表 + 0 额度 Canvas 2D 30 秒线框运镜预演与 AI 插画精渲双模式 + Google Flow/Gemini 批量生图冷灰 1.14x 归一化 + 本地分块增量渲染（--only）与 Modal 云端切片并发 + qa.py 质检归档至 F:\完整影片-CH。
---

# Honey Badger Studio · 统一 6 步单兵工作流

## 一、核心规则速览
1. **双模式运镜引擎**：`images/<scene>.png` 缺失时自动渲染 **Canvas 2D 冷灰构图线框 + 蜜獾占位轮廓 + 真实 Ken Burns 推拉摇移 + 字幕 + 黑金图表**（0 额度预演）；放入归一化 PNG 后同一份 `script.json` 自动切换为 AI 插画精渲 + `20%–25%` Canvas 2D 轻特效（如眼睛泛红 `eye_glow_red`）。
2. **黄金 8 秒 & 零行话**：前 `0–3s` 单焦点动作 + 首句 `≤15 字` 大白话反常识提问；前 `5s` 零专业行话；约 `8.5s`（第 4 小节）落 `title_card`（`gap: 0.65s`）。
3. **节奏与视觉防呆**：总时长 `60–260s`（1–4 分钟，灵活讲清故事）；单句 `≤20 字`；每 `2.5s` 必有微动效/推拉/移位/变色（严禁跨 `≥3` 句或 `≥15s` 共用静态多框字卡）；约 `1/5` 句子留白静止消化；片尾 `outro_end` 金句收束留白 `3–4s` 缓黑并回扣主题封面。
4. **“四不准”与 90%/10% 润色权**：不跳因果、不混喻体/错角色、不违常识、不写缩写错标点；对用户提供的原始大纲/金句保留 `90%` 主干原貌，允许 `10%` 句式与开场节奏润色。
5. **唯一水印与字幕**：仅有 `VKit.watermark()`（左上 `30px` 猫标 + 右下 `46px` 半透明角标，无 `eyebrow`）；上方中文 `48px`（`msyhbd`）+ 下方英文 `34px`（`Georgia`），超 `1360px` 自动缩尺避让右下猫标。

---

## 二、6 步制作 SOP（带断点续跑与人工确认门）

### Step 1 · 建工程与考据（0 生图）
```powershell
python scripts/new_project.py "<中文主题>" "<english_slug>" --en-title "<English Title>"
```
1. 填写 `projects/<topic>/facts.md`（`90%+` 真实度考据 + 文献出处供 `K.citation` 上屏 + 5 段式大纲）。
2. 填写 `projects/<topic>/storyboard.md`（7 列分镜表，遮住字幕只看第 4 列“屏上是什么在干什么”也能看懂全片；每句必选 6 种画法之一：`亲自试` / `照着句子画` / `当场做一遍` / `并排比` / `摆到一张图上` / `只上字`）。
3. 编辑 `projects/<topic>/script.json`（整片统一蜜獾角色、只改服装 `outfit` 不改性别；配置 `ken_burns`、`canvas_fx`、`data_viz`、`wireframe_note`）。

### Step 2 · 前置机器校验与生图清单拆分
```powershell
python scripts/prepare_and_validate.py projects/<topic>
```
- 校验 `60–260s` 总时长、单镜 `≤12s`、零重复资产、前 `5s` 零行话与 `≤15 字` 钩子、6 种画法合法性。
- 自动生成 `assets/dispatch/pack_manifest.json` 及 `surface_1_agy.txt` / `surface_2_gemini_web.txt` / `surface_3_google_flow.txt`，并更新 `episode_state.json`。

### Step 3 · 0 额度 30 秒线框预演 + 人工盲测关卡（Gate 1）
```powershell
python engine/render.py projects/<topic> --preview 30
python engine/render.py projects/<topic> --stills 2.5 8.5 22.0
python engine/render.py projects/<topic> --sheet 16
```
- **人工确认门（3 秒路人盲测 + 看图改图四问）**：遮住底部字幕看 `review/s_0002.50.png` 与 30s 预演片，确认外行 3 秒内能说出本片要回答什么问题、运镜方向和图表信息无遮挡后，再进入 AI 生图。

### Step 4 · 批量出图与冷灰暗黑 `1.14×` 归一化
- 优先使用 3–5 张小样验证，再通过 **AGY / Gemini Web / Google Flow（`browser` 子代理操作 Nano Banana，附 `refs/honey_badger_9x16.jpg` 与 `refs/honey_badger_emotions_2x3.jpg`）** 生成剩余 16:9 条漫 PNG 放入 `projects/<topic>/assets/inbox/`。
- 运行统一洗底与尺寸归一化（锁定冷灰暗黑色温 + `2189×1232` 即 `1.14×` 超采供 Ken Burns 运镜，同时同步至 `images/`）：
```powershell
python scripts/prepare_and_validate.py projects/<topic> --ingest-inbox
```

### Step 5 · 极速预演 & 局部增量 / 云端分布式渲染
```powershell
# 极速静态草稿预览（验证台词节奏）
python engine/render.py projects/<topic> --fast-preview

# 本地 Canvas 2D 分块渲染（支持 --only 4,5 仅重渲改动分块，未改分块经 ffprobe 校验直接复用）
python engine/render.py projects/<topic> --chunks 16 --jobs 4
# 若仅修改了第 4、5 分块对应底图或特效：
python engine/render.py projects/<topic> --chunks 16 --only 4,5 --jobs 4

# 或推送至 GitHub 触发 Modal 云端渲染
git add projects/<topic> && git commit -m "feat: render <topic>" && git push origin main
```
- 可随时用 `python engine/render.py projects/<topic> --serve` 打开实时浏览器预览，或 `--det` 校验乱序 `seek(t)` 确定性、`--motion 8 10 12` 导出过渡动作条。

### Step 6 · 自动化质检与归档导出
```powershell
python engine/qa.py projects/<topic>/renders/final.mp4
```
- 校验 `1920×1080 @ 30fps`、无 `≥1.2s` 黑屏与 `>3.5s` 静止帧，并默认同步导出至 `F:\完整影片-CH\`（支持配合 `scripts/youtube_upload.py` 上传）。
