# -*- coding: utf-8 -*-
"""Validator, multi-surface image dispatch exporter, and dark-slate 1.14x normalizer.

Usage:
    python scripts/prepare_and_validate.py projects/<topic>
    python scripts/prepare_and_validate.py projects/<topic> --ingest-inbox
"""
from __future__ import annotations

import argparse
import json
import re
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageEnhance

STUDIO_ROOT = Path(__file__).resolve().parent.parent
OUT_W, OUT_H = 1920, 1080
OVER_W, OVER_H = 2189, 1232  # 1.14x oversample for Ken Burns camera motion

ALLOWED_DRAW_MODES = {
    "亲自试",
    "照着句子画",
    "当场做一遍",
    "并排比",
    "摆到一张图上",
    "只上字",
}

FIRST_5S_JARGON = [
    "赔率", "偏心", "内耗", "噪音", "均值", "概率推演", "最大化者",
    "期望值", "方差", "遍历性", "边际效应", "沉没成本",
]

FORBIDDEN_PROMPT_PHRASES = [
    "70% empty background",
    "huge uncluttered empty cream background",
    "gender swap",
    "feminine eyelashes",
    "mouth",
    "nose",
    "snout",
]


def _cjk_len(text: str) -> int:
    cleaned = re.sub(r"[，。！？；：、“”‘’（）《》\s\-\—\.…{}!]+", "", text or "")
    return len(cleaned)


def validate_storyboard(script_data: dict[str, Any], min_sec: float = 60.0, max_sec: float = 260.0) -> dict[str, Any]:
    segments = script_data.get("segments", [])
    errors: list[str] = []
    warnings: list[str] = []

    if not segments:
        errors.append("script.json has no segments.")
        return {"ok": False, "errors": errors, "warnings": warnings, "total_sec": 0.0}

    seen_ids: set[str] = set()
    seen_scenes: dict[str, str] = {}
    total_sec = 0.0
    quiet_count = 0

    for idx, seg in enumerate(segments):
        sid = str(seg.get("id") or f"s{idx+1:02d}")
        if sid in seen_ids:
            errors.append(f"Duplicate segment id: {sid}")
        seen_ids.add(sid)

        scene = str(seg.get("scene") or "").strip()
        if not scene:
            errors.append(f"Segment {sid} missing scene key.")
        elif scene not in ("title_card", "outro_end") and not seg.get("reuse_scene"):
            if scene in seen_scenes and seg.get("prompt_params"):
                warnings.append(f"Scene '{scene}' repeated at {sid} (first at {seen_scenes[scene]}); mark reuse_scene=true if intentional.")
            seen_scenes[scene] = sid

        dur = float(seg.get("duration_sec", 4.0))
        gap = float(seg.get("gap", 0.3))
        span_dur = dur + gap
        if span_dur > 12.0:
            errors.append(f"Segment {sid} duration {span_dur:.1f}s exceeds max 12.0s.")

        draw_mode = str(seg.get("draw_mode") or "").strip()
        if draw_mode not in ALLOWED_DRAW_MODES:
            errors.append(f"Segment {sid} invalid draw_mode '{draw_mode}'. Must be one of {sorted(ALLOWED_DRAW_MODES)}.")
        if draw_mode == "只上字":
            quiet_count += 1

        zh = str(seg.get("zh") or "").strip()
        if not zh:
            errors.append(f"Segment {sid} has empty zh subtitle.")
        zh_len = _cjk_len(zh)
        if idx == 0 and zh_len > 15:
            errors.append(f"Opening hook {sid} zh length {zh_len} exceeds max 15 chars ('{zh}').")
        elif zh_len > 20:
            errors.append(f"Segment {sid} zh length {zh_len} exceeds max 20 chars ('{zh}').")

        if total_sec < 5.0:
            for bad_term in FIRST_5S_JARGON:
                if bad_term in zh:
                    errors.append(f"First-5s zero-jargon violation in {sid}: found '{bad_term}'.")

        total_sec += span_dur

    if total_sec < min_sec or total_sec > max_sec:
        warnings.append(
            f"Total duration {total_sec:.1f}s outside flexible 1-4 min target [{min_sec:.0f}s, {max_sec:.0f}s]."
        )

    quiet_ratio = quiet_count / max(1, len(segments))
    if quiet_ratio < 0.12:
        warnings.append(f"'只上字' quiet ratio is {quiet_ratio:.0%}; recommended ~20% (1/5) for pacing breath.")

    return {
        "ok": len(errors) == 0,
        "errors": errors,
        "warnings": warnings,
        "total_sec": round(total_sec, 2),
        "segment_count": len(segments),
    }


def build_honey_badger_prompt(seg: dict[str, Any], spec: dict[str, Any]) -> str:
    pp = seg.get("prompt_params") or {}
    action = str(pp.get("scene_action_and_location") or "").strip()
    if not action:
        return ""
    outfit = str(seg.get("outfit") or spec.get("default_outfit") or "").strip()
    emo = str(seg.get("emotion") or "neutral").strip()
    emo_cue = (spec.get("emotion_cues") or {}).get(emo, (spec.get("emotion_cues") or {}).get("neutral", ""))
    tpl = spec.get("character_scene_template_16x9", "")
    prompt = (
        tpl.replace("[scene_action_and_location]", action)
        .replace("[outfit]", outfit)
        .replace("[emotion_cue]", emo_cue)
    )
    for phrase in FORBIDDEN_PROMPT_PHRASES:
        if phrase in action.lower() or phrase in outfit.lower():
            raise ValueError(f"Forbidden phrase '{phrase}' detected in prompt params for segment {seg.get('id')}")
    return prompt


def export_image_dispatch_pack(ep_dir: Path, script_data: dict[str, Any]) -> dict[str, Any]:
    spec = json.loads((STUDIO_ROOT / "prompts" / "honey_badger_prompts.json").read_text(encoding="utf-8"))
    images_dir = ep_dir / "images"
    dispatch_dir = ep_dir / "assets" / "dispatch"
    dispatch_dir.mkdir(parents=True, exist_ok=True)

    missing_items: list[dict[str, Any]] = []
    seen_scenes: set[str] = set()
    for seg in script_data.get("segments", []):
        scene = str(seg.get("scene") or "").strip()
        if not scene or scene in ("title_card", "outro_end") or seg.get("data_viz"):
            continue
        if scene in seen_scenes:
            continue
        seen_scenes.add(scene)
        if (images_dir / f"{scene}.png").exists():
            continue
        prompt = build_honey_badger_prompt(seg, spec)
        if not prompt:
            continue
        missing_items.append({
            "id": seg.get("id"),
            "scene": scene,
            "target_file": f"{scene}.png",
            "emotion": seg.get("emotion", "neutral"),
            "outfit": seg.get("outfit", spec.get("default_outfit", "")),
            "anchor_refs": [
                str((STUDIO_ROOT / "refs" / "honey_badger_9x16.jpg").resolve()),
                str((STUDIO_ROOT / "refs" / "honey_badger_emotions_2x3.jpg").resolve()),
            ],
            "prompt": prompt,
            "negative_prompt": spec.get("negative_prompt", ""),
        })

    manifest = {
        "episode": ep_dir.name,
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "missing_count": len(missing_items),
        "items": missing_items,
    }
    manifest_path = dispatch_dir / "pack_manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    # Split across AGY, Gemini Web, Google Flow
    surfaces = [("surface_1_agy", 4), ("surface_2_gemini_web", 3), ("surface_3_google_flow", 3)]
    total_w = sum(w for _, w in surfaces)
    n = len(missing_items)
    cursor = 0
    for idx_s, (name, weight) in enumerate(surfaces):
        if idx_s == len(surfaces) - 1:
            chunk = missing_items[cursor:]
        else:
            cnt = round(n * weight / total_w)
            chunk = missing_items[cursor:cursor + cnt]
            cursor += cnt
        lines = [f"# {name} ({len(chunk)} frames)\n"]
        for item in chunk:
            lines.append(
                f"## {item['target_file']} (emotion={item['emotion']})\n"
                f"Refs: honey_badger_9x16.jpg + honey_badger_emotions_2x3.jpg\n"
                f"Prompt:\n{item['prompt']}\n"
                f"Negative:\n{item['negative_prompt']}\n\n"
            )
        (dispatch_dir / f"{name}.txt").write_text("\n".join(lines), encoding="utf-8")

    return {"manifest_path": str(manifest_path), "missing_masters": [x["scene"] for x in missing_items]}


def normalize_dark_slate_and_oversample(src: Path, dst_norm: Path, dst_img: Path) -> None:
    """Apply cool dark-slate color discipline and 1.14x (2189x1232) oversample normalization."""
    im = Image.open(src).convert("RGB")
    iw, ih = im.size
    scale = max(OVER_W / iw, OVER_H / ih)
    nw, nh = int(round(iw * scale)) + 2, int(round(ih * scale)) + 2
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    cx, cy = (nw - OVER_W) // 2, (nh - OVER_H) // 2
    im = im.crop((cx, cy, cx + OVER_W, cy + OVER_H))

    # Cool dark-slate webtoon tone lock: mild desaturation + subtle cool shadow shift
    im = ImageEnhance.Color(im).enhance(0.90)
    im = ImageEnhance.Brightness(im).enhance(0.95)
    arr = np.asarray(im, dtype=np.float32)
    arr[..., 0] = np.clip(arr[..., 0] * 0.97, 0, 255)
    arr[..., 2] = np.clip(arr[..., 2] * 1.03, 0, 255)
    norm_im = Image.fromarray(arr.astype(np.uint8))

    dst_norm.parent.mkdir(parents=True, exist_ok=True)
    dst_img.parent.mkdir(parents=True, exist_ok=True)
    norm_im.save(dst_norm, format="PNG")
    norm_im.save(dst_img, format="PNG")


def ingest_inbox(ep_dir: Path) -> list[str]:
    inbox_dir = ep_dir / "assets" / "inbox"
    norm_dir = ep_dir / "assets" / "normalized"
    images_dir = ep_dir / "images"
    ingested: list[str] = []
    if not inbox_dir.exists():
        return ingested
    for f in sorted(inbox_dir.iterdir()):
        if f.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
            continue
        stem = f.stem
        normalize_dark_slate_and_oversample(f, norm_dir / f"{stem}.png", images_dir / f"{stem}.png")
        ingested.append(stem)
    return ingested


def main():
    ap = argparse.ArgumentParser(description="Validate storyboard, export image dispatch pack, and normalize inbox frames")
    ap.add_argument("project_dir", type=Path)
    ap.add_argument("--ingest-inbox", action="store_true", help="Normalize assets/inbox/* to 1.14x dark-slate PNGs in images/")
    ap.add_argument("--min-sec", type=float, default=60.0)
    ap.add_argument("--max-sec", type=float, default=260.0)
    args = ap.parse_args()

    ep_dir = args.project_dir.resolve()
    script_path = ep_dir / "script.json"
    if not script_path.exists():
        raise SystemExit(f"Missing script.json in {ep_dir}")

    if args.ingest_inbox:
        done = ingest_inbox(ep_dir)
        print(f"Ingested & normalized (1.14x dark-slate): {done}")

    script_data = json.loads(script_path.read_text(encoding="utf-8"))
    val = validate_storyboard(script_data, min_sec=args.min_sec, max_sec=args.max_sec)
    print(f"Validation: ok={val['ok']} | segments={val['segment_count']} | total_sec={val['total_sec']}s")
    for w in val["warnings"]:
        print(f"  [WARN] {w}")
    for e in val["errors"]:
        print(f"  [ERR]  {e}")

    dispatch = export_image_dispatch_pack(ep_dir, script_data)
    print(f"Missing AI scenes ({len(dispatch['missing_masters'])}): {dispatch['missing_masters']}")
    print(f"Dispatch manifest: {dispatch['manifest_path']}")

    state_path = ep_dir / "episode_state.json"
    state = json.loads(state_path.read_text(encoding="utf-8")) if state_path.exists() else {}
    state.update({
        "episode": ep_dir.name,
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "missing_masters": dispatch["missing_masters"],
        "render_mode": "ai_illustration" if not dispatch["missing_masters"] else "wireframe_until_assets_ready",
        "step": "step4_render" if not dispatch["missing_masters"] else "step2_sample",
    })
    state_path.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")

    if not val["ok"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
