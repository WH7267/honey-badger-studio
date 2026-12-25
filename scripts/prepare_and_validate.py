# -*- coding: utf-8 -*-
"""Validator, multi-surface image dispatch exporter, and cool-slate 1.14x normalizer.

Aligned with the Wild Horse Effect reference sample:
- 90-100s total duration (sample: 96s), 4 chapters
- Chinese-only bold Songti/Serif subtitles (<=20 CJK chars/line)
- `headline` (top golden-line) + `position` (`top`/`bottom`/`center`)
- `keywords` highlight list (`[{ "text": "...", "color": "red"|"gold"|"blue"|"#RRGGBB" }]`)
- NO English subtitle line, NO watermark, NO charts, NO progress bar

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

STUDIO_ROOT = Path(__file__).resolve().parent.parent
OUT_W, OUT_H = 1920, 1080
OVER_W, OVER_H = 2189, 1232  # 1.14x oversample for slow Ken Burns motion

ALLOWED_POSITIONS = {"top", "bottom", "center"}
ALLOWED_HIGHLIGHT_COLORS = {"red", "gold", "blue", "white"}
HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
# Story roles played by the recurring anthropomorphic honey badger lead.
HONEY_BADGER_ROLES = {"protagonist", "matador", "psychologist", "provoker"}

FORBIDDEN_PROMPT_PHRASES = [
    "gender swap",
    "feminine eyelashes",
    "raccoon mask",
    "panda mask",
    "dark eye patches",
    "brow ridge",
    "frown lines",
    "mouth",
    "nose",
    "snout",
    "eyebrows",
    "pupils",
    "watermark",
    "cat logo",
    "progress bar",
    "data chart",
]


def _cjk_len(text: str) -> int:
    cleaned = re.sub(r"[，。！？；：、“”‘’（）《》\s\-\—\.…{}!%]+", "", text or "")
    return len(cleaned)


def _is_valid_color(color: Any) -> bool:
    if not isinstance(color, str):
        return False
    c = color.strip().lower()
    return c in ALLOWED_HIGHLIGHT_COLORS or bool(HEX_COLOR_RE.match(c))


def validate_storyboard(
    script_data: dict[str, Any],
    min_sec: float = 90.0,
    max_sec: float = 100.0,
) -> dict[str, Any]:
    segments = script_data.get("segments", [])
    errors: list[str] = []
    warnings: list[str] = []

    if not segments:
        errors.append("script.json has no segments.")
        return {
            "ok": False,
            "errors": errors,
            "warnings": warnings,
            "total_sec": 0.0,
            "segment_count": 0,
            "headline_count": 0,
        }

    chapters = script_data.get("chapters")
    if chapters is not None:
        if not isinstance(chapters, list) or len(chapters) != 4:
            warnings.append(
                f"Expected 4 chapters (引言/实验/寓言/启示), got {len(chapters) if isinstance(chapters, list) else type(chapters).__name__}."
            )

    seen_ids: set[str] = set()
    seen_scenes: dict[str, str] = {}
    total_sec = 0.0
    headline_count = 0

    for idx, seg in enumerate(segments):
        sid = str(seg.get("id") or f"s{idx+1:02d}")
        if sid in seen_ids:
            errors.append(f"Duplicate segment id: {sid}")
        seen_ids.add(sid)

        scene = str(seg.get("scene") or "").strip()
        is_title_card = bool(seg.get("is_title_card") or scene in ("title_card", "outro_end"))
        if not scene:
            errors.append(f"Segment {sid} missing scene key.")
        elif not is_title_card and not seg.get("reuse_scene"):
            if scene in seen_scenes and seg.get("prompt_params"):
                warnings.append(
                    f"Scene '{scene}' repeated at {sid} (first at {seen_scenes[scene]}); mark reuse_scene=true if intentional."
                )
            seen_scenes[scene] = sid

        dur = float(seg.get("duration_sec", 3.0))
        gap = float(seg.get("gap", 0.0))
        span_dur = dur + gap
        if span_dur <= 0:
            errors.append(f"Segment {sid} duration {span_dur:.1f}s must be > 0.")
        elif span_dur > 10.0:
            warnings.append(f"Segment {sid} duration {span_dur:.1f}s is unusually long (target ~3-3.5s, max 10s).")

        # Reject English subtitles / legacy overlays
        if seg.get("en"):
            warnings.append(f"Segment {sid} includes 'en' subtitle line; Wild Horse Effect style is Chinese-only.")
        for legacy_key in ("badge", "citation", "data_viz"):
            if seg.get(legacy_key):
                warnings.append(f"Segment {sid} includes legacy '{legacy_key}'; sample style forbids charts/badges/citations.")

        # Validate position & headline
        pos = seg.get("position")
        if pos is not None and pos not in ALLOWED_POSITIONS:
            errors.append(f"Segment {sid} invalid position '{pos}'. Must be one of {sorted(ALLOWED_POSITIONS)}.")

        if "headline" in seg:
            hl = seg.get("headline")
            if not isinstance(hl, str) and hl is not None:
                errors.append(f"Segment {sid} 'headline' must be a string (empty for bottom narration).")
            elif isinstance(hl, str) and hl.strip():
                headline_count += 1
                hl_len = _cjk_len(hl)
                if hl_len > 20:
                    errors.append(f"Segment {sid} headline length {hl_len} exceeds max 20 chars ('{hl}').")
                if pos == "bottom":
                    warnings.append(f"Segment {sid} has non-empty 'headline' but position='bottom'.")
        elif pos == "top":
            errors.append(f"Segment {sid} has position='top' but is missing required 'headline' field.")

        # Validate Chinese narration line
        zh = str(seg.get("zh") or "").strip()
        if not zh and not is_title_card:
            errors.append(f"Segment {sid} has empty zh subtitle.")
        zh_len = _cjk_len(zh)
        if zh_len > 20:
            errors.append(f"Segment {sid} zh length {zh_len} exceeds max 20 chars ('{zh}').")

        # Validate optional full-line sub_color override
        sub_color = seg.get("sub_color")
        if sub_color is not None and sub_color != "" and not _is_valid_color(sub_color):
            errors.append(
                f"Segment {sid} invalid sub_color '{sub_color}'. Use red/gold/blue/white or #RRGGBB."
            )

        # Validate keywords highlight list
        if "keywords" in seg:
            kws = seg.get("keywords")
            if not isinstance(kws, list):
                errors.append(f"Segment {sid} 'keywords' must be a list of {{text, color}} objects.")
            else:
                display_text = (seg.get("headline") if isinstance(seg.get("headline"), str) and seg.get("headline").strip() else zh)
                for kw_idx, kw in enumerate(kws):
                    if not isinstance(kw, dict):
                        errors.append(f"Segment {sid} keywords[{kw_idx}] must be an object with 'text' and 'color'.")
                        continue
                    kw_text = kw.get("text")
                    kw_color = kw.get("color")
                    if not isinstance(kw_text, str) or not kw_text.strip():
                        errors.append(f"Segment {sid} keywords[{kw_idx}] missing non-empty 'text'.")
                    elif display_text and kw_text not in display_text:
                        warnings.append(
                            f"Segment {sid} keyword '{kw_text}' not found in displayed text '{display_text}'."
                        )
                    if not _is_valid_color(kw_color):
                        errors.append(
                            f"Segment {sid} keywords[{kw_idx}] invalid color '{kw_color}'. Use red/gold/blue/white or #RRGGBB."
                        )

        total_sec += span_dur

    if total_sec < min_sec or total_sec > max_sec:
        errors.append(
            f"Total duration {total_sec:.1f}s outside target range [{min_sec:.0f}s, {max_sec:.0f}s] (sample: 96s)."
        )

    if headline_count < 6 or headline_count > 14:
        warnings.append(f"Top headline count is {headline_count}; reference sample uses ~9-10 headlines.")

    return {
        "ok": len(errors) == 0,
        "errors": errors,
        "warnings": warnings,
        "total_sec": round(total_sec, 2),
        "segment_count": len(segments),
        "headline_count": headline_count,
    }


def build_scene_prompt(seg: dict[str, Any], spec: dict[str, Any]) -> str:
    pp = seg.get("prompt_params") or {}
    action = str(pp.get("scene_action_and_location") or "").strip()
    if not action:
        return ""
    outfit = str(seg.get("outfit") or spec.get("default_outfit") or "").strip()
    emo = str(seg.get("emotion") or "neutral").strip()
    emo_cue = (spec.get("emotion_cues") or {}).get(emo, (spec.get("emotion_cues") or {}).get("neutral", ""))

    characters = seg.get("characters")
    if isinstance(characters, list) and len(characters) == 0:
        tpl = spec.get("empty_scene_template", "")
        prompt = tpl.replace("[location/room]", action)
    elif isinstance(characters, list) and not any(c in HONEY_BADGER_ROLES for c in characters):
        # Animal-only scene (bull / wild horse / bat): keep the honey badger character rule intact
        # and do not force the honey badger template onto non-honey-badger creatures.
        tpl = spec.get("creature_scene_template_16x9") or spec.get("character_scene_template_16x9", "")
        prompt = tpl.replace("[scene_action_and_location]", action)
    else:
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
        if not scene or seg.get("is_title_card") or scene in ("title_card", "outro_end"):
            continue
        if scene in seen_scenes:
            continue
        seen_scenes.add(scene)
        if (images_dir / f"{scene}.png").exists():
            continue
        prompt = build_scene_prompt(seg, spec)
        if not prompt:
            continue
        char_id = str(seg.get("character_id") or "honey_badger").strip()
        char_dir = STUDIO_ROOT / "refs" / "characters" / char_id
        anchor_refs = [
            str((char_dir / f"{char_id}_9x16.jpg").resolve()),
            str((char_dir / f"{char_id}_emotions_2x3.jpg").resolve()),
        ]
        missing_items.append({
            "id": seg.get("id"),
            "scene": scene,
            "scene_type": seg.get("scene_type", ""),
            "target_file": f"{scene}.png",
            "emotion": seg.get("emotion", "neutral"),
            "character_id": char_id,
            "characters": seg.get("characters", []),
            "outfit": seg.get("outfit", spec.get("default_outfit", "")),
            "anchor_refs": anchor_refs,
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
                f"## {item['target_file']} (scene_type={item['scene_type']}, emotion={item['emotion']})\n"
                f"Prompt:\n{item['prompt']}\n"
                f"Negative:\n{item['negative_prompt']}\n\n"
            )
        (dispatch_dir / f"{name}.txt").write_text("\n".join(lines), encoding="utf-8")

    return {"manifest_path": str(manifest_path), "missing_masters": [x["scene"] for x in missing_items]}


def normalize_dark_slate_and_oversample(src: Path, dst_norm: Path, dst_img: Path) -> None:
    """Apply cool flat slate normalization (preserving pure crimson #c0272d) + 1.14x oversample."""
    import numpy as np
    from PIL import Image, ImageEnhance

    im = Image.open(src).convert("RGB")
    iw, ih = im.size
    scale = max(OVER_W / iw, OVER_H / ih)
    nw, nh = int(round(iw * scale)) + 2, int(round(ih * scale)) + 2
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    cx, cy = (nw - OVER_W) // 2, (nh - OVER_H) // 2
    im = im.crop((cx, cy, cx + OVER_W, cy + OVER_H))

    arr_orig = np.asarray(im, dtype=np.float32)
    # Protect pure crimson accents (#c0272d) from cool desaturation shift
    red_dominance = arr_orig[..., 0] - np.maximum(arr_orig[..., 1], arr_orig[..., 2])
    red_mask = np.clip((red_dominance - 45.0) / 40.0, 0.0, 1.0)[..., None]

    im_cool = ImageEnhance.Color(im).enhance(0.90)
    im_cool = ImageEnhance.Brightness(im_cool).enhance(0.96)
    arr_cool = np.asarray(im_cool, dtype=np.float32)
    arr_cool[..., 0] = np.clip(arr_cool[..., 0] * 0.97, 0, 255)
    arr_cool[..., 2] = np.clip(arr_cool[..., 2] * 1.03, 0, 255)

    arr_out = arr_cool * (1.0 - red_mask) + arr_orig * red_mask
    norm_im = Image.fromarray(np.clip(arr_out, 0, 255).astype(np.uint8))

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
    ap.add_argument("--ingest-inbox", action="store_true", help="Normalize assets/inbox/* to 1.14x cool-slate PNGs in images/")
    ap.add_argument("--min-sec", type=float, default=90.0)
    ap.add_argument("--max-sec", type=float, default=100.0)
    args = ap.parse_args()

    ep_dir = args.project_dir.resolve()
    script_path = ep_dir / "script.json"
    if not script_path.exists():
        raise SystemExit(f"Missing script.json in {ep_dir}")

    if args.ingest_inbox:
        done = ingest_inbox(ep_dir)
        print(f"Ingested & normalized (1.14x cool-slate, red-protected): {done}")

    script_data = json.loads(script_path.read_text(encoding="utf-8"))
    val = validate_storyboard(script_data, min_sec=args.min_sec, max_sec=args.max_sec)
    print(
        f"Validation: ok={val['ok']} | segments={val['segment_count']} "
        f"| headlines={val['headline_count']} | total_sec={val['total_sec']}s"
    )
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
