---
name: honey-badger-studio
description: >
  Honey Badger Studio 统一工作流（对齐《野马效应》样本规范）：冷灰蓝平涂 2D 条漫（#1b2430/#2a3442/#d5d8dd + 唯一正红 #c0272d）+ 拟人蜜獾角色（空白灰脸 + 仅两只纯黑空洞眼，两色背毛披肩）+ 中文单语粗宋体字幕（顶部 68px 金句 + 底部 42px 旁白 + 关键词高亮）+ 无英文行/无水印/无图表/无进度条 + 4 章 90–100s 结构 + 慢速 Ken Burns 硬切运镜 + 0 额度线框预演与 AI 精渲双模式。
---

# Honey Badger Studio · 《野马效应》同款制作工作流

## 一、核心规则速览
1. **画幅与纯净画面**：`1920×1080 @ 30fps`，中文旁白 + **中文单语字幕**；**无英文字幕行、无 `eyebrow` 标签、无猫标/水印、无 `badge`/`citation`、无数据图表、无进度条**。
2. **视觉与色彩铁律**：2D 平涂数字插画/条漫，干净深色墨线描边，少量赛璐璐阴影，昏暗平光；深冷灰蓝调（背景 `#1b2430`、墙面 `#2a3442`、苍白肤色 `#d5d8dd`）；**全片唯一高饱和色为正红（`#c0272d`）**（红披风/红布、红绳、红点、红方巾、愤怒红眼）。
3. **蜜獾角色锁与场景锁**：
   - 全片统一使用**拟人蜜獾**：光滑苍白灰空白脸 + 仅两只纯黑横椭空洞眼（无鼻无嘴无眉无瞳孔无眼白）；小低圆耳、浅灰+灰褐两色背毛披肩与深炭黑颈毛、敦实身形；**只改服装不改性别/面部结构**，严禁换成人类脸。
   - 角色（主角/斗牛士/心理学家/激怒者均由同一只蜜獾换装出演）：灰卫衣蜜獾（主角）、白西装带角面具蜜獾斗牛士（配正红布）、黑公牛（白角，怒时红眼发光）、灰白野马（深色鬃）、蝙蝠、白大褂蜜獾心理学家、白西装红方巾蜜獾“激怒者”。
   - 场景：夜间斗牛场（阶梯看台、木栏、木门）、冷灰实验室/办公室、暗夜草原荒野、室内房间。
4. **字体、高亮与片名卡**：
   - 中文衬线粗体（`Songti SC` / `Noto Serif SC` / `SimSun`）。
   - **顶部金句**：`64–72px`（默认 `68px`）白字 + 关键词红/金/蓝高亮（收束句可全红或淡蓝），居中置顶（全片约 `10` 句）。
   - **底部旁白字幕**：`40–44px`（默认 `42px`）白字 + 关键词红/金高亮，居中置底，暗色描边 + 阴影。
   - **片名卡**：金色衬线大字（带暖色光晕）+ 宽字距英文副标题；片头 `0:15` 出现一次，片尾 `1:34` 回扣一次。
5. **4 章结构与节奏**：
   - 总时长 `90–100s`（参考样本 `96s`）：第1章 引言 `0:00–0:19`、第2章 实验 `0:19–0:34`、第3章 寓言 `0:34–1:19`、第4章 启示 `1:19–1:36`。
   - 全片约 `31` 句，平均 `3–3.5s/句`（前 `15s` 约 `6` 句、`1–2s/句`），单句 `≤20 字`，硬切转场。
6. **克制运镜**：
   - 静帧 + 慢速 Ken Burns 推拉摇移（缓推 `1.0→1.06–1.10`、缓拉、缓慢横移）；每镜 `3–4s` 硬切；情绪镜头更慢推近；大场景缓慢横移；关键动作定格 + 轻推。
   - **无花哨转场、无粒子尘埃（dust）、无纸屑（paperScraps）、无厚暗角（vignette）、无剧烈抖动**。

---

## 二、6 步制作 SOP

### Step 1 · 建工程与脚本编排（0 生图）
```powershell
python scripts/new_project.py "<中文主题>" "<english_slug>" --en-title "<ENGLISH TITLE>"
```
1. 填写 `projects/<topic>/facts.md`（4 章结构大纲 + 实验/史料事实核查）。
2. 填写 `projects/<topic>/storyboard.md`（分镜表：章/时间、位置、字幕与高亮词、角色/场景、运镜与动作）。
3. 编辑 `projects/<topic>/script.json`（使用 `chapters`、`position`、`headline`、`zh`、`keywords`、`ken_burns`、`canvas_fx`、`scene_overlay`）。

### Step 2 · 前置机器校验与生图清单拆分
```powershell
python scripts/prepare_and_validate.py projects/<topic>
```
- 校验 `90–100s` 总时长、单句 `≤20 字`、`headline` 字段、`position`（`top` / `bottom`）、`keywords` 高亮格式、无禁词（口/鼻/眉/水印/图表/进度条）。
- 自动生成 `assets/dispatch/pack_manifest.json` 及三路清单文件，并更新 `episode_state.json`。

### Step 3 · 0 额度 30 秒线框预演 + 关键帧盲测
```powershell
python engine/render.py projects/<topic> --preview 30
python engine/render.py projects/<topic> --stills 1.5 15.5 25.0 94.5
```
- 检查开场钩子节奏、顶部金句与底部旁白字号/高亮、`0:15` 与 `1:34` 金色衬线片名卡、无水印无图表无粒子。

### Step 4 · 批量出图与冷灰蓝 `1.14×` 归一化
- 批量生成 16:9 平涂冷灰蓝 PNG 放入 `projects/<topic>/assets/inbox/`（参考 `prompts/honey_badger_prompts.json` 与 `refs/`）。
- 运行统一尺寸归一化（`2189×1232` 即 `1.14×` 超采供慢速 Ken Burns 运镜，同时保留正红 `#c0272d` 饱和度）：
```powershell
python scripts/prepare_and_validate.py projects/<topic> --ingest-inbox
```

### Step 5 · 极速预演 / 分块精渲 / 云端渲染
```powershell
python engine/render.py projects/<topic> --fast-preview
python engine/render.py projects/<topic> --chunks 16 --jobs 4
# 局部增量重渲：
python engine/render.py projects/<topic> --chunks 16 --only 4,5 --jobs 4
```
- 支持 `git push` 触发 GitHub Actions + `engine/modal_render.py` 云端渲染。

### Step 6 · 自动化质检与归档导出
```powershell
python engine/qa.py projects/<topic>/renders/final.mp4
```
- 校验 `1920×1080 @ 30fps`，同步导出至 `F:\完整影片-CH\`。
