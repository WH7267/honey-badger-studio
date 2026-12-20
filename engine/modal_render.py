# -*- coding: utf-8 -*-
"""Distributed cloud renderer on Modal.com for HONEY-BADGER-STUDIO.

Usage (from GitHub Actions or local CLI after `modal token new`):
  modal run engine/modal_render.py --project projects/<topic>
"""
import importlib.util
import os
import shutil
import subprocess
from pathlib import Path

import modal

APP_NAME = "honey-badger-studio"
REMOTE_ROOT = Path("/workspace")
OPT_FONTS = Path("/opt/hb_fonts")

OFL_FONTS = {
    "NotoSerifSC-VF.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/notoserifsc/NotoSerifSC%5Bwght%5D.ttf",
    "NotoSansSC-VF.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf",
    "CormorantGaramond.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/cormorantgaramond/CormorantGaramond%5Bwght%5D.ttf",
    "CormorantGaramond-Italic.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/cormorantgaramond/CormorantGaramond-Italic%5Bwght%5D.ttf",
    "Lora.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/lora/Lora%5Bwght%5D.ttf",
    "Lora-Italic.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/lora/Lora-Italic%5Bwght%5D.ttf",
    "JetBrainsMono.ttf": "https://raw.githubusercontent.com/google/fonts/main/ofl/jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf",
}


def _bake_fonts():
    import urllib.request
    OPT_FONTS.mkdir(parents=True, exist_ok=True)
    for name, url in OFL_FONTS.items():
        dest = OPT_FONTS / name
        if not dest.exists() or dest.stat().st_size < 1000:
            try:
                with urllib.request.urlopen(url, timeout=120) as resp:
                    dest.write_bytes(resp.read())
            except Exception as exc:
                print(f"[font-bake] warning: failed {name}: {exc}")


image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install(
        "ffmpeg", "wget", "ca-certificates", "fonts-noto-cjk",
        "libnss3", "libatk1.0-0", "libatk-bridge2.0-0", "libcups2",
        "libdrm2", "libxkbcommon0", "libxcomposite1", "libxdamage1",
        "libxfixes3", "libxrandr2", "libgbm1", "libasound2",
        "libpango-1.0-0", "libcairo2",
    )
    .run_commands(
        "wget -q -O /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb"
        " && apt-get update && apt-get install -y /tmp/chrome.deb"
        " && rm -rf /tmp/chrome.deb /var/lib/apt/lists/*"
    )
    .pip_install("numpy", "pillow", "aiohttp")
    .run_function(_bake_fonts)
    .add_local_dir(
        ".",
        remote_path=str(REMOTE_ROOT),
        ignore=["**/renders/**", "**/review/**", ".git/**", "**/__pycache__/**"],
    )
)

app = modal.App(APP_NAME, image=image)


def _ensure_fonts():
    dest_dir = REMOTE_ROOT / "engine/fonts"
    dest_dir.mkdir(parents=True, exist_ok=True)
    if OPT_FONTS.exists():
        for src in OPT_FONTS.iterdir():
            dst = dest_dir / src.name
            if not dst.exists() or dst.stat().st_size < 1000:
                shutil.copy2(src, dst)


def _load_render():
    spec = importlib.util.spec_from_file_location("hb_render", str(REMOTE_ROOT / "engine/render.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _run_checked(cmd):
    print("+", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True)


@app.function(cpu=2.0, memory=2048, timeout=300)
def prepare_and_plan(project: str) -> dict:
    os.chdir(REMOTE_ROOT)
    _ensure_fonts()
    proj = (REMOTE_ROOT / project).resolve()
    _run_checked(["python", str(REMOTE_ROOT / "engine/render.py"), str(proj), "--det"])
    mod = _load_render()
    end_val, fps_val = mod.with_page(proj, mod.timeline)
    return {"end": float(end_val), "fps": int(fps_val)}


@app.function(cpu=4.0, memory=4096, timeout=900, retries=modal.Retries(max_retries=1))
def render_clip(project: str, idx: int, f0: int, f1: int, fps: int, grain: bool) -> tuple[int, bytes]:
    os.chdir(REMOTE_ROOT)
    _ensure_fonts()
    proj = (REMOTE_ROOT / project).resolve()
    (proj / "renders").mkdir(parents=True, exist_ok=True)
    clip_path = proj / f"renders/_part_{idx:03d}.mp4"
    mod = _load_render()
    mod.render_range(proj, clip_path, f0, f1, fps, encoder="x264", img_fmt="jpeg", grain=grain)
    return (idx, clip_path.read_bytes())


@app.function(cpu=4.0, memory=4096, timeout=600)
def assemble_final(project: str, clips: list[tuple[int, bytes]]) -> bytes:
    os.chdir(REMOTE_ROOT)
    _ensure_fonts()
    proj = (REMOTE_ROOT / project).resolve()
    (proj / "renders").mkdir(parents=True, exist_ok=True)
    parts = []
    for idx, data in sorted(clips, key=lambda x: x[0]):
        p = proj / f"renders/_part_{idx:03d}.mp4"
        p.write_bytes(data)
        parts.append(p)
    lst = proj / "renders/_parts.txt"
    lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in parts), encoding="utf-8")
    final_path = proj / "renders/final.mp4"
    _run_checked([
        "ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst),
        "-c", "copy", "-movflags", "+faststart", str(final_path),
    ])
    for p in parts + [lst]:
        p.unlink(missing_ok=True)
    _run_checked(["python", str(REMOTE_ROOT / "engine/qa.py"), str(final_path), "--allow-silent"])
    return final_path.read_bytes()


@app.local_entrypoint()
def main(project: str, chunk_sec: float = 12.0, grain: bool = False):
    proj_local = Path(project).resolve()
    if not (proj_local / "film.js").exists():
        raise FileNotFoundError(f"Missing film.js in {proj_local}")

    plan = prepare_and_plan.remote(project)
    end, fps = plan["end"], plan["fps"]
    total_frames = round(end * fps)
    num_chunks = min(16, max(1, round(end / max(4.0, chunk_sec))))
    cuts = [round(total_frames * i / num_chunks) for i in range(num_chunks + 1)]
    tasks = [(project, i, cuts[i], cuts[i + 1], fps, grain) for i in range(num_chunks)]

    print(f"[modal] Fanning out {len(tasks)} clip workers ({end:.2f}s @ {fps}fps) ...")
    clips = list(render_clip.starmap(tasks))
    final_bytes = assemble_final.remote(project, clips)

    out_dir = proj_local / "renders"
    out_dir.mkdir(parents=True, exist_ok=True)
    dest = out_dir / "final.mp4"
    dest.write_bytes(final_bytes)
    print(f"[modal] Saved {dest} ({len(final_bytes) / (1024 * 1024):.2f} MB)")
