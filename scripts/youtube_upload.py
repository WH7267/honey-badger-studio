# -*- coding: utf-8 -*-
"""Single bilingual YouTube uploader for HONEY-BADGER-STUDIO (F:\\完整影片-CH & renders/final.mp4)."""
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROJECTS_DIR = ROOT / "projects"
EXPORT_DIR = Path(r"F:\完整影片-CH")


def resolve_video_path(proj: Path) -> Path | None:
    arch = EXPORT_DIR / f"{proj.name}.mp4"
    if arch.exists():
        return arch
    local = proj / "renders" / "final.mp4"
    return local if local.exists() else None


def parse_publish_md(md_path: Path) -> dict:
    if not md_path.exists():
        return {"title": md_path.parent.name, "description": "", "tags": []}
    text = md_path.read_text(encoding="utf-8")
    title = md_path.parent.name
    for ln in text.splitlines():
        m = re.match(r"^-\s*\*\*中文标题\*\*[：:]\s*(.+)$", ln.strip())
        if m:
            title = m.group(1).strip()
            break
    hashtags = re.findall(r"#([^\s#]+)", text)
    return {"title": title[:100], "description": text[:4900], "tags": hashtags[:30]}


def main():
    ap = argparse.ArgumentParser(description="YouTube uploader for HONEY-BADGER-STUDIO")
    ap.add_argument("--limit", type=int, default=3)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    candidates = []
    if PROJECTS_DIR.exists():
        for proj in sorted(PROJECTS_DIR.iterdir()):
            if not proj.is_dir():
                continue
            vp = resolve_video_path(proj)
            if vp:
                meta = parse_publish_md(proj / "publish.md")
                candidates.append((proj.name, vp, meta))

    print(f"Found {len(candidates)} ready video(s):")
    for name, vp, meta in candidates[: args.limit]:
        print(f"  - {name}: {vp} | title='{meta['title']}'")
    if args.dry_run or not candidates:
        return
    print("Note: Configure secrets/youtube_client_secret.json + secrets/token_zh.json to enable live API upload.")


if __name__ == "__main__":
    main()
