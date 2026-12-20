# HONEY-BADGER-STUDIO 工作区规范

> **活动工作区**：`E:\AI-Workspace\projects\HONEY-BADGER-STUDIO`。新建或续做本项目视频时，先阅读 `SKILL.md` 与 `references/visualization-design.md`。

## 不可违背的铁律
1. **单版双语内嵌字幕**：上方中文 `48px`（`msyhbd` / Noto Sans SC）+ 下方英文 `34px`（`Georgia` / Lora），超过 `1360px` 自动缩尺避让右下 `46px` 猫标；严禁重新引入 `eyebrow` 左上角文字标签。
2. **唯一主角与换装锁**：全片统一使用「光滑苍白灰脸 + 仅两只纯黑横椭空洞眼」的无五官拟人蜜獾（严禁口、鼻、眉、瞳孔），**整部影片只改服装不改性别**，参考 `refs/honey_badger_9x16.jpg` 与 `refs/honey_badger_emotions_2x3.jpg`。
3. **灵活 1–4 分钟（60–260s）**：优先讲清故事与因果，禁止为了拉时长注水；黄金 8 秒开场（前 5 秒零行话、首句 `≤15 字` 大白话反常识提问、`~8.5s` 第 4 小节落片名卡），单句 `≤20 字`，每 `2.5s` 必有微动效/推拉/移位/色调变化，约 `1/5` 句子留白静止消化，片尾金句留白 `3–4s` 缓黑并回扣主题封面。
4. **双模式零浪费流程**：先跑 Canvas 2D **0 额度 30 秒线框预演（`--preview 30`）+ 3 秒盲测（`--stills 2.5`）** 过关后再批量生成 AI 16:9 条漫 PNG；局部情绪微调（如眼睛泛红）优先用 `canvas_fx` 实现，不额外消耗生图额度。
5. **BGM 节拍接口**：等待用户上传外部 BGM 后再对接节拍；`script.json` 保留 `bpm` / `beat_snap` / `beats.json` 读取接口，本工作区不生成配乐/作曲/音频脚本。
6. **成片输出与云端**：本地成片同步拷贝至 `F:\完整影片-CH\`；支持通过 `git push` 触发 GitHub Actions + `engine/modal_render.py` 云端出片。
