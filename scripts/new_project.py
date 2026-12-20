# -*- coding: utf-8 -*-
"""One-command scaffolder for a new HONEY-BADGER-STUDIO episode project.

Usage:
    python scripts/new_project.py "郁金香泡沫" "tulip_mania" --en-title "The 1637 Tulip Mania"
"""
import argparse
import json
import shutil
from datetime import datetime
from pathlib import Path

STUDIO_ROOT = Path(__file__).resolve().parent.parent


def main():
    ap = argparse.ArgumentParser(description="Create a new Honey Badger Studio episode")
    ap.add_argument("zh_topic", help="Chinese folder name segment, e.g. 郁金香泡沫")
    ap.add_argument("en_slug", help="English snake_case slug, e.g. tulip_mania")
    ap.add_argument("--en-title", default="", help="Full English title")
    args = ap.parse_args()

    ep_dir = STUDIO_ROOT / "projects" / f"{args.zh_topic}_{args.en_slug}"
    if ep_dir.exists():
        raise SystemExit(f"Project already exists: {ep_dir}")

    for sub in ("images", "assets/inbox", "assets/normalized", "assets/dispatch", "renders", "review"):
        (ep_dir / sub).mkdir(parents=True, exist_ok=True)

    en_title = args.en_title or args.en_slug.replace("_", " ").title()

    shutil.copy2(STUDIO_ROOT / "engine" / "index.html", ep_dir / "index.html")
    (ep_dir / "film.js").write_text(
        "// Auto-wired to Honey Badger Studio dual-mode Canvas 2D runtime.\n"
        "// Customize specific scene overrides inside runFromScript({ scene_name(fr, sp, p, tLocal, dur, tGlobal, imgs) { ... } }).\n"
        "window.HBRuntime.runFromScript();\n",
        encoding="utf-8",
    )

    tpl = json.loads((STUDIO_ROOT / "templates" / "script_template.json").read_text(encoding="utf-8"))
    tpl["title_zh"] = args.zh_topic
    tpl["title_en"] = en_title
    (ep_dir / "script.json").write_text(json.dumps(tpl, ensure_ascii=False, indent=2), encoding="utf-8")

    facts_tpl = (STUDIO_ROOT / "templates" / "facts_template.md").read_text(encoding="utf-8")
    (ep_dir / "facts.md").write_text(facts_tpl.replace("<中文片名>", args.zh_topic), encoding="utf-8")

    sb_tpl = (STUDIO_ROOT / "templates" / "storyboard_template.md").read_text(encoding="utf-8")
    (ep_dir / "storyboard.md").write_text(sb_tpl.replace("<中文片名>", args.zh_topic), encoding="utf-8")

    (ep_dir / "publish.md").write_text(
        f"# {args.zh_topic} | {en_title} — 发布包\n\n"
        f"- **中文标题**：{args.zh_topic}\n"
        f"- **英文副题**：{en_title}\n"
        f"- **本地归档路径**：`F:\\完整影片-CH\\{args.zh_topic}_{args.en_slug}.mp4`\n",
        encoding="utf-8",
    )

    state = {
        "episode": f"{args.zh_topic}_{args.en_slug}",
        "step": "step1_script",
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "missing_masters": [],
        "render_mode": "wireframe_until_assets_ready",
    }
    (ep_dir / "episode_state.json").write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"Created new project: {ep_dir}")
    print("Next steps:")
    print(f"  1. Edit {ep_dir / 'facts.md'}, {ep_dir / 'storyboard.md'}, and {ep_dir / 'script.json'}")
    print(f"  2. python scripts/prepare_and_validate.py \"{ep_dir}\"")
    print(f"  3. python engine/render.py \"{ep_dir}\" --preview 30")
    print(f"  4. python engine/render.py \"{ep_dir}\" --stills 2.5")


if __name__ == "__main__":
    main()
