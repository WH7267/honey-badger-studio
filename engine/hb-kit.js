/* hb-kit.js — Unified Dark-Slate Webtoon + Black-Gold Frameless Visual Kit.
 * - Dual-Mode Scene Media: AI 16:9 PNG + Ken Burns + 20-25% Canvas 2D FX (eye_glow_red, etc.)
 *   OR 0-Quota Canvas 2D Wireframe Stage (exact camera motion & composition preview before AI gen).
 * - Dark-slate particles (44 dust motes, drifting paper scraps), vignette, dual liquid columns,
 *   auto-measuring ink badge, frameless nakedMetric, K.citation, titleCard, cover outro callback.
 * - Subtitles: 48px Chinese (msyhbd) + 34px English (georgia), auto-scaled if > 1360px.
 * - Watermark: ONLY VKit.watermark() cat logo (top-left 30px + bottom-right 46px). NO eyebrow!
 */
(function (G) {
  'use strict';
  const { W, H, clamp, lerp, seg, smooth, ss, E, fade, hash, rng, rgba } = G.VK;

  const PAL = {
    bgDeep: '#0D1117',
    bgSlate: '#161D27',
    wallSlate: '#222D3C',
    ink: '#090B0F',
    taupe: '#84796F',
    paleGrey: '#CCD2D8',
    softWhite: '#E4E8EC',
    mutedGrey: '#86919E',
    brass: '#BCA066',
    brassLight: '#DAC491',
    crimson: '#B04C42',
    paper: '#BABFC4',
    lineDim: '#3A4656',
  };

  /* Safe visual stage bounds */
  const SAFE = { x0: 240, x1: 1680, y0: 170, y1: 790 };

  /* Deterministic 44 dust motes */
  const DUST = (() => {
    const r = rng(1948);
    const out = [];
    for (let i = 0; i < 44; i++) {
      out.push({
        x: r() * W, y: r() * H,
        vx: -9 + r() * 18, vy: -16 + r() * 12,
        rad: 1.0 + r() * 1.6, a: (22 + r() * 46) / 255,
        phase: r() * Math.PI * 2,
      });
    }
    return out;
  })();

  const SCRAPS = (() => {
    const r = rng(2026);
    const out = [];
    for (let i = 0; i < 28; i++) {
      out.push({
        x: r() * W, y: r() * H,
        vx: -18 + r() * 36, vy: 22 + r() * 36,
        w: 14 + r() * 20, h: 9 + r() * 12,
        rot: r() * Math.PI * 2, vr: -1.4 + r() * 2.8,
        phase: r() * Math.PI * 2,
      });
    }
    return out;
  })();

  function drawDust(fr, tGlobal, alphaMult = 0.72) {
    const x = fr.x;
    x.save();
    for (const m of DUST) {
      const px = (((m.x + m.vx * tGlobal + Math.sin(tGlobal * 0.55 + m.phase) * 14) % W) + W) % W;
      const py = (((m.y + m.vy * tGlobal) % H) + H) % H;
      const pulse = 0.65 + 0.35 * Math.sin(tGlobal * 1.1 + m.phase);
      x.fillStyle = `rgba(205,212,220,${(m.a * pulse * alphaMult).toFixed(3)})`;
      x.beginPath();
      x.arc(px, py, m.rad, 0, Math.PI * 2);
      x.fill();
    }
    x.restore();
  }

  function drawPaperScraps(fr, tGlobal, count = 22, speedMult = 1.0, opacity = 0.48) {
    const x = fr.x;
    x.save();
    for (let i = 0; i < Math.min(count, SCRAPS.length); i++) {
      const s = SCRAPS[i];
      const px = (((s.x + s.vx * tGlobal * speedMult + Math.sin(tGlobal + s.phase) * 26) % W) + W) % W;
      const py = (((s.y + s.vy * tGlobal * speedMult) % H) + H) % H;
      const rot = s.rot + s.vr * tGlobal * speedMult;
      x.save();
      x.translate(px, py);
      x.rotate(rot);
      x.fillStyle = rgba(PAL.paper, opacity);
      x.strokeStyle = rgba(PAL.ink, opacity);
      x.lineWidth = 1.5;
      x.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
      x.strokeRect(-s.w / 2, -s.h / 2, s.w, s.h);
      x.restore();
    }
    x.restore();
  }

  function drawVignette(fr, strength = 0.52) {
    const x = fr.x;
    const g = x.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, W * 0.72);
    g.addColorStop(0, 'rgba(8,11,16,0)');
    g.addColorStop(1, `rgba(8,11,16,${strength})`);
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
  }

  /* Compute Ken Burns crop rectangle in normalized 0..1 image space */
  function computeKenBurnsView(p, kb = {}) {
    const pe = E.io3(clamp(p));
    const z0 = kb.z0 == null ? 1.0 : kb.z0;
    const z1 = kb.z1 == null ? 1.08 : kb.z1;
    const x0 = kb.x0 == null ? 0.0 : kb.x0;
    const x1 = kb.x1 == null ? 0.0 : kb.x1;
    const y0 = kb.y0 == null ? 0.0 : kb.y0;
    const y1 = kb.y1 == null ? 0.0 : kb.y1;
    const z = lerp(z0, z1, pe);
    /* Oversample reserve is 1.14x, so at z=1.0 we display 1/1.14 of oversampled image */
    const baseFrac = 1 / 1.14;
    const vw = clamp(baseFrac / z, 0.25, 1.0);
    const vh = clamp(baseFrac / z, 0.25, 1.0);
    const maxOx = Math.max(0, (1.0 - vw) / 2);
    const maxOy = Math.max(0, (1.0 - vh) / 2);
    const ox = maxOx * clamp(lerp(x0, x1, pe), -1, 1);
    const oy = maxOy * clamp(lerp(y0, y1, pe), -1, 1);
    return { u0: (1 - vw) / 2 + ox, v0: (1 - vh) / 2 + oy, uw: vw, vh: vh, z, ox, oy };
  }

  /* 20%-25% Canvas 2D lightweight FX overlay on AI illustration or wireframe */
  function applyCanvasFX(fr, fx, p, tLocal, dur, view, isWireframe = false) {
    if (!fx || !fx.type || fx.type === 'none') return;
    const x = fr.x;
    const at = fx.at == null ? 0.40 : fx.at;
    const k = clamp((p - at) / 0.22);

    const mapPt = (nx, ny) => (
      isWireframe
        ? [
            W / 2 + (nx * W - W / 2 - view.ox * W * 1.14) * view.z,
            H / 2 + (ny * H - H / 2 - view.oy * H * 1.14) * view.z,
          ]
        : [
            ((nx - view.u0) / view.uw) * W,
            ((ny - view.v0) / view.vh) * H,
          ]
    );

    if (fx.type === 'eye_glow_red' && k > 0) {
      const pulse = 0.78 + 0.22 * Math.sin(tLocal * 9.0);
      const pts = [
        fx.left_eye || [0.485, 0.355],
        fx.right_eye || [0.515, 0.355],
      ];
      for (const [ex, ey] of pts) {
        const [sx, sy] = mapPt(ex, ey);
        fr.glow(sx, sy, 34 * k * pulse, '#E03E32', 0.85 * k * pulse);
        fr.ellipse(sx, sy, 11 * view.z, 5.5 * view.z, { fill: '#D94336', a: 0.92 * k });
      }
    } else if (fx.type === 'crimson_tint' && k > 0) {
      x.save();
      x.fillStyle = rgba(PAL.crimson, 0.22 * k);
      x.fillRect(0, 0, W, H);
      x.restore();
    } else if (fx.type === 'darken_pulse') {
      const d = 0.25 + 0.22 * Math.sin(p * Math.PI);
      x.save();
      x.fillStyle = `rgba(9,11,15,${d.toFixed(3)})`;
      x.fillRect(0, 0, W, H);
      x.restore();
    } else if (fx.type === 'flash_hit' && k > 0) {
      const fk = Math.max(0, 1 - (p - at) / 0.16);
      fr.flash(0.32 * fk, PAL.brassLight);
    }
  }

  /* 0-Quota Canvas 2D Wireframe Preview Stage (exact camera motion & composition blueprint) */
  function drawWireframeStage(fr, segObj, p, tLocal, dur, tGlobal) {
    const x = fr.x;
    const kb = segObj.ken_burns || {};
    const view = computeKenBurnsView(p, kb);

    /* Apply matching Ken Burns transform so 30s wireframe shows real zoom & pan! */
    x.save();
    x.translate(W / 2, H / 2);
    const scale = view.z;
    const tx = -view.ox * W * 1.14;
    const ty = -view.oy * H * 1.14;
    x.scale(scale, scale);
    x.translate(-W / 2 + tx, -H / 2 + ty);

    /* Dark-slate blueprint grid */
    x.strokeStyle = 'rgba(58,70,86,0.32)';
    x.lineWidth = 1;
    for (let gx = 120; gx <= 1800; gx += 120) {
      x.beginPath(); x.moveTo(gx, 80); x.lineTo(gx, 860); x.stroke();
    }
    for (let gy = 100; gy <= 820; gy += 90) {
      x.beginPath(); x.moveTo(120, gy); x.lineTo(1800, gy); x.stroke();
    }

    /* Safe stage border */
    fr.rect(SAFE.x0, SAFE.y0, SAFE.x1 - SAFE.x0, SAFE.y1 - SAFE.y0, {
      color: PAL.lineDim, w: 1.5, dash: [8, 8], a: 0.7,
    });

    /* Stylized wireframe honey badger silhouette (featureless face + 2 hollow oval black eyes) */
    const cx = W / 2, cy = 470;
    const emo = segObj.emotion || 'neutral';
    const tilt = emo === 'confused' ? 0.12 : emo === 'sad' ? -0.06 : 0;
    fr.g({ at: [cx, cy], rot: tilt }, () => {
      /* Shoulders / utility jacket outline */
      fr.rect(-115, 25, 230, 175, { r: 28, fill: '#1B2330', stroke: PAL.taupe, w: 2.5, a: 0.9 });
      fr.line(-55, 70, -55, 195, { color: PAL.lineDim, w: 2 });
      fr.line(55, 70, 55, 195, { color: PAL.lineDim, w: 2 });
      /* Head + pale grey dorsal mantle */
      fr.ellipse(0, -45, 76, 82, { fill: '#283242', stroke: PAL.paleGrey, w: 2.5 });
      fr.ellipse(0, -82, 58, 38, { fill: '#84796F', a: 0.75 });
      /* Small low rounded ears */
      fr.circle(-72, -45, 14, { fill: '#222D3C', stroke: PAL.paleGrey, w: 2 });
      fr.circle(72, -45, 14, { fill: '#222D3C', stroke: PAL.paleGrey, w: 2 });
      /* Smooth featureless pale grey face */
      fr.ellipse(0, -32, 54, 48, { fill: '#CCD2D8', stroke: PAL.ink, w: 2 });
      /* ONLY two solid black hollow oval eyes */
      const eyeRy = emo === 'surprised' ? 11 : emo === 'angry' ? 5.5 : 7;
      const eyeRotL = emo === 'angry' ? 0.25 : 0;
      const eyeRotR = emo === 'angry' ? -0.25 : 0;
      fr.ellipse(-22, -34, 12, eyeRy, { fill: PAL.ink, rot: eyeRotL });
      fr.ellipse(22, -34, 12, eyeRy, { fill: PAL.ink, rot: eyeRotR });
    });

    /* Camera motion vector arrow inside blueprint */
    const dx = ((kb.x1 || 0) - (kb.x0 || 0)) * 220;
    const dy = ((kb.y1 || 0) - (kb.y0 || 0)) * 140;
    if (Math.hypot(dx, dy) > 4 || Math.abs((kb.z1 || 1) - (kb.z0 || 1)) > 0.01) {
      fr.line(cx - dx / 2, cy - 170 - dy / 2, cx + dx / 2 + 40, cy - 170 + dy / 2, {
        color: PAL.brass, w: 2.5, dash: [6, 4], a: 0.85,
      });
    }
    x.restore();

    /* Wireframe technical HUD (top-right inside safe area, zero overlap with cat logo) */
    fr.text(`0-QUOTA WIREFRAME PREVIEW  ·  ${segObj.scene || 'scene'}  ·  ${segObj.draw_mode || ''}`, W / 2, 118, {
      font: 'num', size: 19, track: 2, color: PAL.brass, a: 0.88,
    });
    if (segObj.wireframe_note) {
      fr.text(segObj.wireframe_note, W / 2, 748, {
        font: 'zhr', size: 22, color: PAL.paleGrey, a: 0.85, shadow: 0.7,
      });
    }
    const metaTag = `情绪: ${emo}  |  服装: ${(segObj.outfit || '默认工装').slice(0, 32)}  |  运镜 z:${(kb.z0 || 1).toFixed(2)}→${(kb.z1 || 1).toFixed(2)}`;
    fr.text(metaTag, W / 2, 152, { font: 'zhr', size: 18, color: PAL.mutedGrey, a: 0.82 });

    applyCanvasFX(fr, segObj.canvas_fx, p, tLocal, dur, view, true);
  }

  /* Render AI 16:9 PNG with Ken Burns + Canvas 2D FX */
  function drawImageWithKenBurns(fr, img, segObj, p, tLocal, dur) {
    const view = computeKenBurnsView(p, segObj.ken_burns || {});
    const sx = view.u0 * img.naturalWidth;
    const sy = view.v0 * img.naturalHeight;
    const sw = view.uw * img.naturalWidth;
    const sh = view.vh * img.naturalHeight;
    fr.x.save();
    fr.x.filter = 'brightness(0.92) saturate(0.92)';
    fr.x.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
    fr.x.restore();
    applyCanvasFX(fr, segObj.canvas_fx, p, tLocal, dur, view, false);
  }

  /* Auto-sizing Ink Badge (measures BOTH title and subtext so text never clips) */
  function drawInkBadge(fr, bx, by, title, subtext = '', opts = {}) {
    const a = opts.alpha == null ? 1 : clamp(opts.alpha);
    if (a <= 0.01 || !title) return;
    const size = opts.size || 32;
    const subSize = Math.max(18, size - 11);
    const w1 = fr.measure(title, { font: 'zhb', size });
    const w2 = subtext ? fr.measure(subtext, { font: 'num', size: subSize, track: 1.5 }) : 0;
    const padX = 20;
    const totalW = Math.max(w1, w2) + padX * 2;
    const totalH = size + (subtext ? subSize + 24 : 18);
    const align = opts.align || 'left';
    const leftX = align === 'right' ? bx - totalW : align === 'center' ? bx - totalW / 2 : bx;
    const accent = opts.accent === 'crimson' ? PAL.crimson : opts.accent === 'taupe' ? PAL.taupe : PAL.brass;

    fr.rect(leftX, by, totalW, totalH, { fill: 'rgba(14,19,27,0.74)', a });
    fr.rect(leftX, by, 5, totalH, { fill: accent, a });
    fr.text(title, leftX + padX, by + size * 0.62, {
      font: 'zhb', size, color: PAL.softWhite, align: 'l', a,
    });
    if (subtext) {
      fr.text(subtext, leftX + padX, by + size + subSize * 0.72, {
        font: 'num', size: subSize, track: 1.5, color: PAL.mutedGrey, align: 'l', a: a * 0.92,
      });
    }
  }

  /* Black-Gold Frameless Big Metric (zero collision inside safe zone) */
  function nakedMetric(fr, cx, cy, valueText, label, opts = {}) {
    const a = opts.a == null ? 1 : clamp(opts.a);
    if (a <= 0.01) return;
    const size = clamp(opts.size || 88, 48, 128);
    const labelSize = clamp(opts.labelSize || 28, 18, 36);
    const col = opts.accent === 'crimson' ? PAL.crimson : PAL.brassLight;
    if (opts.badge) {
      fr.text(opts.badge, cx, cy - size * 0.76, {
        font: 'num', size: 20, track: 2.5, color: PAL.brass, a: a * 0.88,
      });
    }
    fr.text(valueText, cx, cy, {
      font: 'num', size, color: col, a, glow: 14, glowColor: col, glowA: 0.28,
    });
    fr.line(cx - 120, cy + size * 0.56, cx + 120, cy + size * 0.56, {
      color: PAL.lineDim, w: 1.5, a: a * 0.85,
    });
    fr.text(label, cx, cy + size * 0.88, {
      font: 'zhr', size: labelSize, color: PAL.paleGrey, a: a * 0.92,
    });
  }

  /* Top-Right Citation (K.citation) */
  function citation(fr, originalTitle, zhTitle, byline = '', a = 1) {
    if (a <= 0.01 || (!originalTitle && !zhTitle)) return;
    const rx = 1815;
    if (originalTitle) {
      fr.text(originalTitle, rx, 76, { font: 'latini', size: 28, color: '#A9A59C', align: 'r', a });
    }
    if (zhTitle) {
      fr.text(zhTitle, rx, 112, { font: 'serifm', size: 22, color: PAL.brass, align: 'r', a: a * 0.92 });
    }
    if (byline) {
      fr.text(byline, rx, 142, { font: 'zhr', size: 18, color: PAL.mutedGrey, align: 'r', a: a * 0.85 });
    }
  }

  /* Animated Liquid Column with Sine Wave Meniscus */
  function drawLiquidColumn(fr, x0, yBottom, width, maxH, fillFrac, colTop, colBody, tGlobal, opts = {}) {
    const x = fr.x;
    const yTop = yBottom - maxH;
    fr.rect(x0, yTop, width, maxH, { fill: 'rgba(18,24,33,0.88)', color: PAL.lineDim, w: 3 });
    for (let i = 1; i < 5; i++) {
      const ty = yBottom - (maxH * i) / 5;
      fr.line(x0 + 2, ty, x0 + 18, ty, { color: '#465466', w: 2, a: 0.65 });
      fr.line(x0 + width - 18, ty, x0 + width - 2, ty, { color: '#465466', w: 2, a: 0.65 });
    }
    const fh = maxH * clamp(fillFrac, 0, 1);
    if (fh > 4) {
      const wy = yBottom - fh;
      const pts = [[x0 + 2, yBottom - 2]];
      const steps = 28;
      for (let i = 0; i <= steps; i++) {
        const px = x0 + 2 + ((width - 4) * i) / steps;
        const wv = Math.sin(i * 0.45 + tGlobal * 2.6) * 5.0;
        pts.push([px, clamp(wy + wv, yTop + 2, yBottom - 2)]);
      }
      pts.push([x0 + width - 2, yBottom - 2]);
      fr.poly(pts, { fill: colBody, a: 0.92, close: true });
      fr.poly(pts.slice(1, -1), { color: colTop, w: 4 });
      const hy0 = Math.max(yTop + 4, wy + 12);
      if (yBottom - 4 > hy0) {
        x.save();
        x.fillStyle = 'rgba(255,255,255,0.10)';
        x.fillRect(x0 + 16, hy0, 16, yBottom - 4 - hy0);
        x.restore();
      }
    }
    fr.rect(x0, yTop, width, maxH, { color: PAL.ink, w: 4 });
  }

  function drawDualLiquidBars(fr, cfg, p, tGlobal) {
    const k = E.out3(clamp(p / 0.78));
    fr.text(cfg.headline || '核心对比演化', W / 2, 138, {
      font: 'zhb', size: 34, track: 3, color: PAL.softWhite,
    });
    const colW = 240, colH = 340, yBot = 735;
    const lx = 500, rx = 1180;

    nakedMetric(fr, lx + colW / 2, 245, cfg.left_val || '', cfg.left_label || '', { size: 54, labelSize: 24, a: 0.96 });
    nakedMetric(fr, rx + colW / 2, 245, cfg.right_val || '', cfg.right_label || '', { size: 54, labelSize: 24, accent: 'crimson', a: 0.96 });

    drawLiquidColumn(fr, lx, yBot, colW, colH, (cfg.left_frac || 0.4) * k, PAL.brassLight, PAL.brass, tGlobal);
    drawLiquidColumn(fr, rx, yBot, colW, colH, (cfg.right_frac || 0.9) * k, '#E87368', PAL.crimson, tGlobal);

    if (cfg.cap_frac != null) {
      const cy = yBot - colH * clamp(cfg.cap_frac);
      fr.line(rx - 40, cy, rx + colW + 40, cy, { color: PAL.brassLight, w: 2, dash: [10, 8], a: 0.85 });
      if (cfg.cap_label) {
        fr.text(cfg.cap_label, rx + colW + 52, cy, { font: 'zhr', size: 20, color: PAL.brassLight, align: 'l' });
      }
    }
  }

  function titleCard(fr, tLocal, dur, titleZh, titleEn) {
    const aa = E.out3(clamp(tLocal / 0.65));
    const lw = 380 * E.out3(clamp(tLocal / 0.85));
    fr.line(W / 2 - lw, 325, W / 2 + lw, 325, { color: PAL.brass, w: 2, a: 0.78 * aa });
    fr.line(W / 2 - lw, 645, W / 2 + lw, 645, { color: PAL.brass, w: 2, a: 0.78 * aa });
    fr.text(titleZh, W / 2, 445, {
      font: 'zhb', size: 64, color: PAL.softWhite, stroke: PAL.ink, strokeW: 4, a: aa,
    });
    if (titleEn) {
      fr.text(titleEn, W / 2, 548, {
        font: 'georgia', size: 28, color: PAL.mutedGrey, stroke: PAL.ink, strokeW: 2, a: aa,
      });
    }
  }

  /* Bilingual Dual-Line Subtitles (48px ZH + 34px EN, max 1360px auto-scale) + Gradient + Progress Bar */
  function subs(fr, t, totalDur, list) {
    const x = fr.x;
    const active = list.find(s => t >= s.a - 0.05 && t <= s.b + 0.12);
    if (active) {
      const g = x.createLinearGradient(0, H - 210, 0, H);
      g.addColorStop(0, 'rgba(9,12,18,0)');
      g.addColorStop(1, 'rgba(9,12,18,0.82)');
      x.save();
      x.fillStyle = g;
      x.fillRect(0, H - 210, W, 210);
      x.restore();

      const fi = clamp((t - (active.a - 0.05)) / 0.18);
      const fo = clamp((active.b + 0.12 - t) / 0.18);
      const aa = Math.min(fi, fo);

      let zhSize = 48;
      const zhW = fr.measure(active.zh, { font: 'zhb', size: zhSize });
      if (zhW > 1640) zhSize *= 1640 / zhW;
      fr.text(active.zh, W / 2, 914, {
        font: 'zhb', size: zhSize, color: PAL.softWhite, stroke: PAL.ink, strokeW: 4, a: aa, shadow: 0.75,
      });

      if (active.en) {
        let enSize = 34;
        const enW = fr.measure(active.en, { font: 'georgia', size: enSize });
        if (enW > 1360) enSize *= 1360 / enW;
        fr.text(active.en, W / 2, 984, {
          font: 'georgia', size: enSize, color: PAL.paleGrey, stroke: PAL.ink, strokeW: 2.5, a: aa * 0.90, shadow: 0.75,
        });
      }
    }

    /* Progress hairline (4px) */
    const pw = W * clamp(t / Math.max(0.1, totalDur));
    x.save();
    x.fillStyle = '#232D3A';
    x.fillRect(0, H - 4, W, 4);
    x.fillStyle = PAL.brass;
    x.fillRect(0, H - 4, pw, 4);
    x.restore();
  }

  /* ONLY Cat Watermark (NO eyebrow anywhere) */
  function watermark(fr, a = 0.85) {
    if (a <= 0) return;
    const logo = G.VK.brandLogo ? G.VK.brandLogo() : null;
    const x = fr.x;

    /* Top-left 30px cat emblem */
    if (logo) {
      x.save();
      x.globalAlpha = 0.84 * a;
      x.drawImage(logo, 100, 11, 30, 30);
      x.restore();
    }
    fr.text('猫知大赏 · Vibe Catpedia', logo ? 138 : 100, 26, {
      font: 'sansm', size: 17, track: 2, color: PAL.brassLight, align: 'l', a: 0.80 * a,
    });

    /* Bottom-right 46px semi-transparent cat emblem */
    const brLabel = '猫知大赏';
    const brW = fr.measure(brLabel, { font: 'sansm', size: 20, track: 2 });
    const rightX = 1860, brY = 1018, iconSize = 46;
    if (logo) {
      x.save();
      x.globalAlpha = 0.56 * a;
      x.drawImage(logo, rightX - brW - 10 - iconSize, brY - iconSize / 2, iconSize, iconSize);
      x.restore();
    }
    fr.text(brLabel, rightX, brY, {
      font: 'sansm', size: 20, track: 2, color: PAL.softWhite, align: 'r', a: 0.54 * a,
    });
  }

  G.HBKit = {
    PAL, SAFE, drawDust, drawPaperScraps, drawVignette,
    computeKenBurnsView, drawWireframeStage, drawImageWithKenBurns,
    drawInkBadge, nakedMetric, citation, drawDualLiquidBars,
    titleCard, subs, watermark,
  };
})(window);
