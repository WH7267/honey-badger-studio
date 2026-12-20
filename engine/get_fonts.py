# -*- coding: utf-8 -*-
"""Optional SIL OFL Google Fonts downloader into engine/fonts/ (used by Linux/Modal builds)."""
import sys
import urllib.request
from pathlib import Path

BASE = "https://raw.githubusercontent.com/google/fonts/main/ofl/"
FONTS = {
    "NotoSerifSC-VF.ttf": "notoserifsc/NotoSerifSC%5Bwght%5D.ttf",
    "NotoSansSC-VF.ttf": "notosanssc/NotoSansSC%5Bwght%5D.ttf",
    "CormorantGaramond.ttf": "cormorantgaramond/CormorantGaramond%5Bwght%5D.ttf",
    "CormorantGaramond-Italic.ttf": "cormorantgaramond/CormorantGaramond-Italic%5Bwght%5D.ttf",
    "Lora.ttf": "lora/Lora%5Bwght%5D.ttf",
    "Lora-Italic.ttf": "lora/Lora-Italic%5Bwght%5D.ttf",
    "JetBrainsMono.ttf": "jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf",
}

if __name__ == "__main__":
    d = Path(__file__).resolve().parent / "fonts"
    d.mkdir(exist_ok=True)
    missing = [k for k in FONTS if not (d / k).exists() or (d / k).stat().st_size < 1000]
    if "--check" in sys.argv:
        print("All OFL fonts present" if not missing else "Missing (using system fallbacks): " + ", ".join(missing))
        sys.exit(0)
    for k in missing:
        print("Downloading", k, "...", flush=True)
        try:
            with urllib.request.urlopen(BASE + FONTS[k], timeout=120) as r:
                (d / k).write_bytes(r.read())
        except Exception as e:
            print("  Failed:", e)
    print("Done.")
