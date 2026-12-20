# Honey Badger Studio (`E:\AI-Workspace\projects\HONEY-BADGER-STUDIO`)

> **融合工作室**：结合 **冷灰暗黑拟人蜜獾 2D 条漫** + **黑金无框高质感数据图表** + **0 额度 Canvas 2D 30 秒线框运镜预演 / 真插画精渲双模式** + **Google Flow / Gemini 批量生图归一化** + **本地分块缓存 / Modal 云端分布式渲染**。

---

## 核心规格（已锁定）
- **画布与输出**：`1920×1080 @ 30fps`，单版双语双行字幕（上方中文 `48px` `msyhbd` + 下方英文 `34px` `Georgia`，超 `1360px` 自动缩尺避让猫标 + 底部暗色渐变 + 进度条）。
- **目标时长**：`60–260s`（1–4 分钟），以讲清故事与因果为核心，绝不强行拖慢节奏。
- **唯一品牌标**：仅保留 `VKit.watermark()` 猫标（左上 `30px` + 右下 `46px` 半透明角标，无 `eyebrow`）。
- **双模式渲染**：
  1. **0 额度线框预演模式**（`images/<scene>.png` 不存在时自动启用）：Canvas 2D 绘制极简构图线框 + 蜜獾占位轮廓 + 真实 Ken Burns 运镜轨迹 + 黑金图表 + 双语字幕，支持 `--preview 30` 零额度出 30 秒样本。
  2. **AI 插画精渲模式**（放入 16:9 条漫 PNG 并归一化后自动切换）：同一份 `script.json` 自动加载真实插画，叠加 Ken Burns 运镜、20%–25% Canvas 2D 轻特效（眼睛泛红/色调变化/压暗/微震）、44 颗尘埃、纸屑与暗角。
- **导出与云端**：Windows 本地成片自动归档至 `F:\完整影片-CH\`，并支持 Git Push 触发 `.github/workflows/render.yml` + `engine/modal_render.py` 云端渲染。

## 快速上手（6 步 SOP）
```powershell
# 1. 新建专题（0 生图）
python scripts/new_project.py "郁金香泡沫" "tulip_mania" --en-title "The 1637 Tulip Mania"

# 2. 编辑 projects/<topic>/facts.md、storyboard.md 与 script.json 后前置校验
python scripts/prepare_and_validate.py projects/郁金香泡沫_tulip_mania

# 3. 零额度 30 秒线框运镜预演 & 3 秒路人盲测
python engine/render.py projects/郁金香泡沫_tulip_mania --preview 30
python engine/render.py projects/郁金香泡沫_tulip_mania --stills 2.5 8.5 22.0

# 4. 补齐 AI 16:9 插画（AGY / Gemini Web / Google Flow -> assets/inbox/）并做冷灰暗黑 1.14x 归一化
python scripts/prepare_and_validate.py projects/郁金香泡沫_tulip_mania --ingest-inbox

# 5. 极速草稿 or 全片精渲（支持 --chunks 16 --only 4,5 局部补渲，或 git push 走 Modal 云端）
python engine/render.py projects/郁金香泡沫_tulip_mania --fast-preview
python engine/render.py projects/郁金香泡沫_tulip_mania --chunks 16 --jobs 4

# 6. 自动化质检与归档至 F:\完整影片-CH\
python engine/qa.py projects/郁金香泡沫_tulip_mania/renders/final.mp4
```
