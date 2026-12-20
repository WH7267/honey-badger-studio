# -*- coding: utf-8 -*-
"""Unified 1920x1080 Canvas 2D renderer for HONEY-BADGER-STUDIO.

Features:
  --serve               Live browser preview at http://127.0.0.1:8765/?play
  --stills 2.5 ...      Capture PNG stills for 3-second blind check -> review/s_*.png
  --sheet [16]          Uniform contact sheet -> review/sheet.jpg
  --motion t0 t1 [12]   Transition motion strip -> review/motion_t0-t1.jpg
  --det                 Verify out-of-order seek(t) determinism
  --preview 30          Render 30s sample MP4 (works at 0 AI quota with Wireframe mode!)
  --fast-preview        Ultra-fast static ffmpeg concat + subtitles.ass draft
  --chunks 16 --only 4,5 Incremental chunked parallel render with ffprobe frame verification
  --jobs N              Parallel workers (default auto)
  --export-dir DIR      Copy final MP4 to Windows archive (default F:\\完整影片-CH when exists)
"""
import argparse
import asyncio
import base64
import hashlib
import http.server
import io
import json
import math
import os
import random
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path
from urllib.parse import unquote, urlsplit

ENGINE = Path(__file__).resolve().parent
ASSET_CHUNK_SIZE = 64 * 1024
DEFAULT_EXPORT_DIR = Path(r"F:\完整影片-CH")
BROWSER_ARGS = [
    "--headless=new",
    "--disable-lcd-text",
    "--run-all-compositor-stages-before-draw",
    "--force-color-profile=srgb",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-dev-shm-usage",
    "--window-size=1920,1080",
]
if os.name != "nt" and hasattr(os, "geteuid") and os.geteuid() == 0:
    BROWSER_ARGS.append("--no-sandbox")


def find_browser(preference="auto"):
    candidates = []
    if os.name == "nt":
        chrome_paths = [
            Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Google/Chrome/Application/chrome.exe",
            Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Google/Chrome/Application/chrome.exe",
            Path(os.environ.get("LocalAppData", "")) / "Google/Chrome/Application/chrome.exe",
        ]
        edge_paths = [
            Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe",
            Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Microsoft/Edge/Application/msedge.exe",
        ]
        candidates = (edge_paths + chrome_paths) if preference == "edge" else (chrome_paths + edge_paths)
    else:
        for name in ("google-chrome", "chromium", "chromium-browser", "microsoft-edge"):
            found = shutil.which(name)
            if found:
                candidates.append(Path(found))
    for p in candidates:
        if p and p.exists():
            return str(p)
    return None


class Handler(http.server.SimpleHTTPRequestHandler):
    proj = None

    def translate_path(self, path):
        path = unquote(urlsplit(path).path)
        if "\x00" in path or "\\" in path:
            raise PermissionError("Invalid asset path")
        if path.startswith("/engine/"):
            root, relative = ENGINE.resolve(), path[len("/engine/"):]
        else:
            root, relative = self.proj.resolve(), path.lstrip("/") or "index.html"
        target = (root / relative).resolve()
        if not target.is_relative_to(root):
            raise PermissionError("Asset path escapes its root")
        return str(target)

    def send_head(self):
        try:
            return super().send_head()
        except PermissionError:
            self.send_error(403, "Forbidden")
            return None

    def copyfile(self, source, outputfile):
        shutil.copyfileobj(source, outputfile, length=ASSET_CHUNK_SIZE)

    def do_GET(self):
        if urlsplit(self.path).path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


def serve(proj, port=0):
    handler = type("ProjectHandler", (Handler,), {"proj": Path(proj).resolve()})
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_address[1]}/"


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def video_encode_args(encoder="auto", crf=20, grain=False):
    vf = ["-vf", "noise=alls=4:allf=t"] if grain else []
    if encoder == "nvenc":
        return [*vf, "-c:v", "h264_nvenc", "-pix_fmt", "yuv420p", "-preset", "p4", "-rc", "vbr", "-cq", "18", "-b:v", "0"]
    return [*vf, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", str(crf), "-preset", "fast"]


class CDPPage:
    def __init__(self, url, browser_pref="auto"):
        import aiohttp  # noqa: F401
        self.url = url
        self.browser_pref = browser_pref
        self._loop = asyncio.new_event_loop()
        self._proc = None
        self._tmpdir = None
        self._session = None
        self._ws = None
        self._msg_id = 0
        self._errors = []
        self._loop.run_until_complete(self._start())

    async def _start(self):
        import aiohttp
        exe = find_browser(self.browser_pref)
        if not exe:
            raise RuntimeError("No Chrome or Edge executable found.")
        port = free_port()
        self._tmpdir = tempfile.TemporaryDirectory(prefix="hbs_cdp_")
        cmd = [exe, *BROWSER_ARGS, f"--remote-debugging-port={port}", f"--user-data-dir={self._tmpdir.name}", "about:blank"]
        self._proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self._session = aiohttp.ClientSession()

        ws_url = None
        deadline = time.time() + 15
        while time.time() < deadline:
            if self._proc.poll() is not None:
                raise RuntimeError(f"Headless browser exited early ({self._proc.returncode})")
            try:
                async with self._session.get(f"http://127.0.0.1:{port}/json/list", timeout=aiohttp.ClientTimeout(total=1.5)) as resp:
                    targets = await resp.json()
                    for t in targets:
                        if t.get("type") == "page" and t.get("webSocketDebuggerUrl"):
                            ws_url = t["webSocketDebuggerUrl"]
                            break
                    if ws_url:
                        break
            except Exception:
                await asyncio.sleep(0.15)
        if not ws_url:
            raise RuntimeError("Timed out waiting for Chrome DevTools target")

        self._ws = await self._session.ws_connect(ws_url, max_msg_size=64 * 1024 * 1024)
        await self._call("Page.enable")
        await self._call("Runtime.enable")
        await self._call("Emulation.setDeviceMetricsOverride", {"width": 1920, "height": 1080, "deviceScaleFactor": 1, "mobile": False})
        await self._call("Page.navigate", {"url": self.url})

        ready_deadline = time.time() + 60
        while time.time() < ready_deadline:
            state = await self._eval("({ ready: window.READY === true, err: window.READY_ERROR || null })")
            if state and state.get("err"):
                raise RuntimeError(f"Project init failed: {state['err']}")
            if state and state.get("ready"):
                break
            if self._errors:
                raise RuntimeError("Page runtime error: " + "; ".join(self._errors[-5:]))
            await asyncio.sleep(0.05)
        else:
            raise RuntimeError("Timed out waiting for window.READY === true")

    async def _call(self, method, params=None):
        self._msg_id += 1
        mid = self._msg_id
        await self._ws.send_json({"id": mid, "method": method, "params": params or {}})
        while True:
            msg = await self._ws.receive_json()
            if "id" in msg and msg["id"] == mid:
                if "error" in msg:
                    raise RuntimeError(f"CDP {method} failed: {msg['error']}")
                return msg.get("result", {})
            if msg.get("method") == "Runtime.exceptionThrown":
                self._errors.append(msg.get("params", {}).get("exceptionDetails", {}).get("text", "JS exception"))

    async def _eval(self, expr):
        res = await self._call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": False})
        if "exceptionDetails" in res:
            ex = res["exceptionDetails"]
            raise RuntimeError(ex.get("exception", {}).get("description") or ex.get("text", "JS eval error"))
        return res.get("result", {}).get("value")

    def evaluate(self, expr):
        return self._loop.run_until_complete(self._eval(expr))

    def shot(self, t, fmt="png", quality=96):
        async def _shot():
            await self._eval(f"window.seek({float(t):.6f})")
            params = {"format": "jpeg", "quality": quality} if fmt == "jpeg" else {"format": "png"}
            res = await self._call("Page.captureScreenshot", params)
            return base64.b64decode(res["data"])
        return self._loop.run_until_complete(_shot())

    def close(self):
        async def _close():
            if self._ws is not None:
                await self._ws.close()
            if self._session is not None:
                await self._session.close()
        try:
            self._loop.run_until_complete(_close())
        except Exception:
            pass
        if self._proc and self._proc.poll() is None:
            self._proc.terminate()
            try:
                self._proc.wait(timeout=4)
            except subprocess.TimeoutExpired:
                self._proc.kill()
        if self._tmpdir:
            shutil.rmtree(self._tmpdir.name, ignore_errors=True)
        self._loop.close()


class PlaywrightPage:
    def __init__(self, url, browser_pref="auto"):
        from playwright.sync_api import sync_playwright
        self._ctx = sync_playwright().start()
        launch_args = [a for a in BROWSER_ARGS if a != "--headless=new"]
        launch = {"args": launch_args}
        if browser_pref in ("chrome", "edge"):
            launch["channel"] = "msedge" if browser_pref == "edge" else "chrome"
        self._browser = self._ctx.chromium.launch(**launch)
        self._page = self._browser.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        self._errors = []
        self._page.on("pageerror", lambda e: self._errors.append(str(e)))
        self._page.goto(url)
        self._page.wait_for_function("window.READY === true || Boolean(window.READY_ERROR)", timeout=60000)
        err = self._page.evaluate("window.READY_ERROR || null")
        if err:
            raise RuntimeError(f"Project init error: {err}")

    def evaluate(self, expr):
        return self._page.evaluate(expr)

    def shot(self, t, fmt="png", quality=96):
        self._page.evaluate("(t) => window.seek(t)", float(t))
        if self._errors:
            raise RuntimeError("; ".join(self._errors[-5:]))
        if fmt == "jpeg":
            return self._page.screenshot(type="jpeg", quality=quality)
        return self._page.screenshot(type="png")

    def close(self):
        try:
            self._browser.close()
        finally:
            self._ctx.stop()


def with_page(proj, fn, backend="auto", browser="auto"):
    server, url = serve(proj)
    try:
        use_pw = backend == "playwright"
        if backend == "auto":
            try:
                import playwright  # noqa: F401
                use_pw = True
            except ImportError:
                use_pw = False
        page = PlaywrightPage(url, browser) if use_pw else CDPPage(url, browser)
        try:
            return fn(page)
        finally:
            page.close()
    finally:
        server.shutdown()
        server.server_close()


def timeline(page):
    return float(page.evaluate("END")), float(page.evaluate("FPS"))


def stills(proj, ts, backend="auto", browser="auto"):
    (proj / "review").mkdir(exist_ok=True)
    def go(page):
        end, _ = timeline(page)
        for t in ts:
            if not 0 <= t <= end:
                raise ValueError(f"Time {t} out of [0, {end}]")
            dest = proj / f"review/s_{t:07.2f}.png"
            dest.write_bytes(page.shot(t))
            print("still:", dest)
    with_page(proj, go, backend, browser)


def sheet(proj, args, name="sheet", backend="auto", browser="auto"):
    from PIL import Image, ImageDraw, ImageFont
    (proj / "review").mkdir(exist_ok=True)
    def go(page):
        end, _ = timeline(page)
        if len(args) > 1:
            ts = [float(v) for v in args]
        else:
            count = int(args[0]) if args else 16
            ts = [(i + 0.5) * end / count for i in range(count)]
        cols = 4 if len(ts) > 6 else 2 if len(ts) > 1 else 1
        w = 1920 // cols
        h = w * 9 // 16
        out = Image.new("RGB", (cols * w, math.ceil(len(ts) / cols) * h), (13, 17, 23))
        draw = ImageDraw.Draw(out)
        try:
            font = ImageFont.truetype(str(ENGINE / "fonts/JetBrainsMono.ttf"), 18)
        except OSError:
            font = ImageFont.load_default()
        for i, t in enumerate(ts):
            with Image.open(io.BytesIO(page.shot(t))) as frame:
                thumb = frame.convert("RGB").resize((w, h), Image.Resampling.LANCZOS)
            x, y = (i % cols) * w, (i // cols) * h
            out.paste(thumb, (x, y))
            draw.rectangle([x, y + h - 24, x + 84, y + h], fill=(0, 0, 0))
            draw.text((x + 6, y + h - 22), f"{t:.2f}", font=font, fill=(188, 160, 102))
        dest = proj / f"review/{name}.jpg"
        out.save(dest, quality=92)
        print("sheet:", dest, len(ts))
    with_page(proj, go, backend, browser)


def det(proj, n=12, backend="auto", browser="auto"):
    def go(page):
        end, _ = timeline(page)
        r = random.Random(7)
        ts = [round(r.uniform(0, end), 3) for _ in range(n)]
        h1 = {t: hashlib.md5(page.shot(t)).hexdigest() for t in ts}
        order = ts[:]
        r.shuffle(order)
        bad = [t for t in order if hashlib.md5(page.shot(t)).hexdigest() != h1[t]]
        if bad:
            raise SystemExit(f"NOT deterministic at {bad}")
        print(f"deterministic ({n}/{n} frames identical)")
    with_page(proj, go, backend, browser)


def render_range(proj, out, f0, f1, fps, backend="auto", browser="auto", encoder="auto", img_fmt="jpeg", grain=False):
    def go(page):
        in_vcodec = "mjpeg" if img_fmt == "jpeg" else "png"
        enc_args = video_encode_args(encoder, crf=20, grain=grain)
        cmd = [
            "ffmpeg", "-v", "error", "-y",
            "-f", "image2pipe", "-vcodec", in_vcodec, "-framerate", str(fps), "-i", "-",
            *enc_args, "-movflags", "+faststart", str(out),
        ]
        ff = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        try:
            for i in range(f0, f1):
                ff.stdin.write(page.shot(i / fps, fmt=img_fmt, quality=95))
            ff.stdin.close()
            if ff.wait() != 0:
                raise RuntimeError("ffmpeg failed")
        except BaseException:
            if ff.poll() is None:
                ff.kill()
                ff.wait()
            raise
    with_page(proj, go, backend, browser)


def _chunk_worker(task):
    proj_s, idx, f0, f1, fps, chunk_path_s, backend, browser, encoder, img_fmt, grain = task
    t0 = time.time()
    render_range(Path(proj_s), Path(chunk_path_s), f0, f1, fps, backend, browser, encoder, img_fmt, grain)
    return idx, f1 - f0, time.time() - t0


def render_chunked(proj, out_mp4, num_chunks=16, workers=4, only="", backend="auto", browser="auto", encoder="auto", img_fmt="jpeg", grain=False, max_sec=None):
    end, fps = with_page(proj, timeline, backend, browser)
    if max_sec is not None:
        end = min(end, float(max_sec))
    total_frames = int(math.ceil(end * fps))
    edges = [int(round(total_frames * i / num_chunks)) for i in range(num_chunks + 1)]
    chunks_dir = proj / "renders" / "_chunks"
    chunks_dir.mkdir(parents=True, exist_ok=True)
    only_set = {int(x) for x in only.split(",") if x.strip()} if only else None

    tasks = []
    for i in range(num_chunks):
        cp = chunks_dir / f"chunk_{i:02d}.mp4"
        exp = edges[i + 1] - edges[i]
        if exp <= 0:
            continue
        need = True
        if only_set is not None:
            need = (i in only_set) or (not cp.exists())
        elif cp.exists() and cp.stat().st_size > 2048:
            try:
                fc = int(subprocess.check_output([
                    "ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets",
                    "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", str(cp),
                ], text=True).strip())
                need = (fc != exp)
            except Exception:
                need = True
        if need:
            tasks.append((str(proj), i, edges[i], edges[i + 1], fps, str(cp), backend, browser, encoder, img_fmt, grain))

    print(f"Rendering {len(tasks)}/{num_chunks} chunks ({total_frames} frames, {end:.2f}s) with {workers} workers...", flush=True)
    if tasks:
        with ProcessPoolExecutor(max_workers=min(workers, len(tasks))) as ex:
            futs = [ex.submit(_chunk_worker, t) for t in tasks]
            for fut in as_completed(futs):
                idx, nf, el = fut.result()
                print(f"  [chunk {idx:02d}] {nf:4d} frames in {el:5.1f}s ({nf / max(0.01, el):4.1f} fps)", flush=True)

    concat_txt = chunks_dir / "concat.txt"
    with concat_txt.open("w", encoding="utf-8") as f:
        for i in range(num_chunks):
            cp = chunks_dir / f"chunk_{i:02d}.mp4"
            if cp.exists():
                f.write(f"file '{cp.as_posix()}'\n")
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt),
        "-c", "copy", "-movflags", "+faststart", str(out_mp4),
    ], check=True)
    print(f"DONE -> {out_mp4}")


def _fmt_ass(sec: float) -> str:
    return f"{int(sec // 3600)}:{int((sec % 3600) // 60):02d}:{sec % 60.0:05.2f}"


def fast_preview(proj: Path, out_mp4: Path):
    """Ultra-fast static image concat + ASS subtitle draft for pacing verification."""
    from PIL import Image, ImageDraw
    script = json.loads((proj / "script.json").read_text(encoding="utf-8"))
    segs = script.get("segments", [])
    work = proj / "renders" / "_fast_preview"
    work.mkdir(parents=True, exist_ok=True)

    ass_lines = [
        "[Script Info]", "ScriptType: v4.00+", "PlayResX: 1920", "PlayResY: 1080", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        "Style: ZH,Microsoft YaHei,48,&H00ECE8E4,&H000000FF,&H000F0B09,&H80090B0F,-1,0,0,0,100,100,0,0,1,3,1,2,80,80,140,1",
        "Style: EN,Georgia,34,&H00D8D2CC,&H000000FF,&H000F0B09,&H80090B0F,0,0,0,0,100,100,0,0,1,2,1,2,160,160,72,1",
        "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    vconcat = work / "vconcat.txt"
    t = 0.0
    last_p = None
    with vconcat.open("w", encoding="utf-8") as vf:
        for i, seg in enumerate(segs):
            dur = float(seg.get("duration_sec", 4.0))
            gap = float(seg.get("gap", 0.3))
            span = dur + gap
            src_img = proj / "images" / f"{seg['scene']}.png"
            dst_img = work / f"f_{i:03d}.png"
            if src_img.exists():
                Image.open(src_img).convert("RGB").resize((1920, 1080), Image.Resampling.LANCZOS).save(dst_img)
            else:
                ph = Image.new("RGB", (1920, 1080), (22, 29, 39))
                d = ImageDraw.Draw(ph)
                d.rectangle([240, 170, 1680, 790], outline=(188, 160, 102), width=3)
                d.text((280, 220), f"[FAST DRAFT] {seg.get('scene')} ({seg.get('draw_mode', '')})", fill=(228, 232, 236))
                ph.save(dst_img)
            vf.write(f"file '{dst_img.as_posix()}'\nduration {span:.3f}\n")
            last_p = dst_img.as_posix()
            ass_lines.append(f"Dialogue: 0,{_fmt_ass(t)},{_fmt_ass(t + dur)},ZH,,0,0,0,,{seg.get('zh', '')}")
            if seg.get("en"):
                ass_lines.append(f"Dialogue: 0,{_fmt_ass(t)},{_fmt_ass(t + dur)},EN,,0,0,0,,{seg.get('en', '')}")
            t += span
        if last_p:
            vf.write(f"file '{last_p}'\n")
    ass_p = work / "subtitles.ass"
    ass_p.write_text("\n".join(ass_lines), encoding="utf-8")
    ass_esc = ass_p.as_posix().replace(":", "\\:")
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(vconcat),
        "-vf", f"fps=30,ass='{ass_esc}'", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "21",
        "-pix_fmt", "yuv420p", str(out_mp4),
    ], check=True)
    print(f"FAST PREVIEW DONE -> {out_mp4}")


def archive_export(out_mp4: Path, proj: Path, export_dir: Path | None):
    target_dir = export_dir or (DEFAULT_EXPORT_DIR if DEFAULT_EXPORT_DIR.exists() else None)
    if target_dir:
        target_dir.mkdir(parents=True, exist_ok=True)
        dest = target_dir / f"{proj.name}.mp4"
        shutil.copy2(out_mp4, dest)
        print(f"Archived to: {dest}")


def main():
    ap = argparse.ArgumentParser(description="HONEY-BADGER-STUDIO Renderer")
    ap.add_argument("project")
    ap.add_argument("--serve", action="store_true")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--stills", nargs="+", type=float)
    ap.add_argument("--sheet", nargs="*")
    ap.add_argument("--motion", nargs="+", type=float)
    ap.add_argument("--det", action="store_true")
    ap.add_argument("--preview", type=float, default=None, help="Render N-second sample (e.g. --preview 30 for 0-quota wireframe check)")
    ap.add_argument("--fast-preview", action="store_true", help="Ultra-fast static ffmpeg concat + ASS draft")
    ap.add_argument("--chunks", type=int, default=16)
    ap.add_argument("--only", default="", help="Comma-separated chunk indices to re-render, e.g. 4,5")
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--grain", action="store_true", help="Apply ffmpeg temporal film grain noise=alls=4:allf=t")
    ap.add_argument("--export-dir", type=Path, default=None)
    ap.add_argument("--backend", default="auto", choices=("auto", "cdp", "playwright"))
    ap.add_argument("--browser", default="auto", choices=("auto", "chrome", "edge"))
    ap.add_argument("--encoder", default="auto", choices=("auto", "nvenc", "x264"))
    ap.add_argument("--format", dest="img_fmt", default="jpeg", choices=("jpeg", "png"))
    args = ap.parse_args()

    proj = Path(args.project).resolve()
    if not (proj / "film.js").exists():
        raise SystemExit(f"Missing film.js in {proj}")
    (proj / "renders").mkdir(exist_ok=True)

    if args.serve:
        srv, url = serve(proj, args.port)
        print("Preview:", url + "?play", "(Ctrl+C to stop)")
        try:
            threading.Event().wait()
        except KeyboardInterrupt:
            srv.shutdown()
    elif args.stills:
        stills(proj, args.stills, args.backend, args.browser)
    elif args.sheet is not None:
        sheet(proj, args.sheet, "sheet", args.backend, args.browser)
    elif args.motion:
        t0, t1 = args.motion[0], args.motion[1]
        n = int(args.motion[2]) if len(args.motion) > 2 else 12
        ts = [repr(round(t0 + (t1 - t0) * k / max(1, n - 1), 3)) for k in range(n)]
        sheet(proj, ts, f"motion_{t0:g}-{t1:g}", args.backend, args.browser)
    elif args.det:
        det(proj, 12, args.backend, args.browser)
    elif args.fast_preview:
        fast_preview(proj, proj / "renders" / "fast_preview.mp4")
    elif args.preview is not None:
        out_p = proj / "renders" / f"preview_{int(args.preview)}s.mp4"
        render_chunked(proj, out_p, num_chunks=4, workers=min(4, args.jobs), only="0,1,2,3",
                       backend=args.backend, browser=args.browser, encoder=args.encoder,
                       img_fmt=args.img_fmt, grain=args.grain, max_sec=args.preview)
    else:
        out_p = proj / "renders" / "final.mp4"
        render_chunked(proj, out_p, num_chunks=args.chunks, workers=args.jobs, only=args.only,
                       backend=args.backend, browser=args.browser, encoder=args.encoder,
                       img_fmt=args.img_fmt, grain=args.grain)
        archive_export(out_p, proj, args.export_dir)


if __name__ == "__main__":
    main()
