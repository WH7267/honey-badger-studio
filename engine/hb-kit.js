/* hb-kit.js — Wild Horse Effect Reference Visual Kit (2D Flat Cool-Slate Style).
 * - Palette: background #1b2430, wall #2a3442, pale skin #d5d8dd, ONLY accent pure red #c0272d.
 * - Subtitles: Chinese-only bold Songti/Serif (top headline 68px, bottom narration 42px)
 *   with red/gold/blue keyword highlighting. NO English subtitle line, NO progress bar.
 * - Title card: Golden serif big title with warm glow + wide-tracked English subtitle (+ optional tagline).
 * - Dust, paperScraps, vignette, and cat watermark are strictly DISABLED.
 */
(function (G) {
  'use strict';
  const { W, H, clamp, lerp, E, rgba } = G.VK;

  const PAL = {
    bgDeep: '#1b2430',
    bgSlate: '#1b2430',
    wallSlate: '#2a3442',
    paleSkin: '#d5d8dd',
    paleGrey: '#d5d8dd',
    ink: '#0e131a',
    softWhite: '#edf0f4',
    mutedGrey: '#8b97a6',
    crimson: '#c0272d',
    crimsonGlow: '#e63940',
    gold: '#e2be76',
    goldGlow: '#d9a441',
    brass: '#e2be76',
    brassLight: '#f6e2b3',
    iceBlue: '#8dc3f0',
    lineDim: '#3a4656',
    taupe: '#84796F',
    charcoalFur: '#14181e',
  };

  const HL_COLORS = {
    red: PAL.crimson,
    gold: PAL.gold,
    blue: PAL.iceBlue,
    white: PAL.softWhite,
  };

  const SAFE = { x0: 120, x1: 1800, y0: 90, y1: 990 };

  function resolveColor(c, fallback = PAL.softWhite) {
    if (!c) return fallback;
    if (HL_COLORS[c]) return HL_COLORS[c];
    if (typeof c === 'string' && c.startsWith('#')) return c;
    return fallback;
  }

  /* Disabled visual clutter (kept as no-ops for backward compatibility) */
  function drawDust() {}
  function drawPaperScraps() {}
  function drawVignette() {}
  function watermark() {}

  /* Compute slow Ken Burns crop rectangle in normalized 0..1 image space */
  function computeKenBurnsView(p, kb = {}) {
    const pe = E.io3(clamp(p));
    const z0 = kb.z0 == null ? 1.0 : kb.z0;
    const z1 = kb.z1 == null ? 1.06 : kb.z1;
    const x0 = kb.x0 == null ? 0.0 : kb.x0;
    const x1 = kb.x1 == null ? 0.0 : kb.x1;
    const y0 = kb.y0 == null ? 0.0 : kb.y0;
    const y1 = kb.y1 == null ? 0.0 : kb.y1;
    const z = lerp(z0, z1, pe);
    const baseFrac = 1 / 1.14;
    const vw = clamp(baseFrac / z, 0.25, 1.0);
    const vh = clamp(baseFrac / z, 0.25, 1.0);
    const maxOx = Math.max(0, (1.0 - vw) / 2);
    const maxOy = Math.max(0, (1.0 - vh) / 2);
    const ox = maxOx * clamp(lerp(x0, x1, pe), -1, 1);
    const oy = maxOy * clamp(lerp(y0, y1, pe), -1, 1);
    return { u0: (1 - vw) / 2 + ox, v0: (1 - vh) / 2 + oy, uw: vw, vh: vh, z, ox, oy };
  }

  /* Lightweight Canvas 2D local FX (e.g., bull glowing red eyes) */
  function applyCanvasFX(fr, fx, p, tLocal, dur, view, isWireframe = false) {
    if (!fx || !fx.type || fx.type === 'none' || fx.type === 'title_card') return;
    const x = fr.x;
    const at = fx.at == null ? 0.30 : fx.at;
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
      const pulse = 0.85 + 0.15 * Math.sin(tLocal * 7.0);
      const pts = [
        fx.left_eye || [0.48, 0.42],
        fx.right_eye || [0.52, 0.42],
      ];
      for (const [ex, ey] of pts) {
        const [sx, sy] = mapPt(ex, ey);
        fr.glow(sx, sy, 38 * k * pulse, PAL.crimsonGlow, 0.88 * k * pulse);
        fr.ellipse(sx, sy, 10 * view.z, 5 * view.z, { fill: PAL.crimson, a: 0.95 * k });
      }
    } else if (fx.type === 'crimson_tint' && k > 0) {
      x.save();
      x.fillStyle = rgba(PAL.crimson, 0.16 * k);
      x.fillRect(0, 0, W, H);
      x.restore();
    } else if (fx.type === 'darken_pulse') {
      const d = 0.18 + 0.15 * Math.sin(p * Math.PI);
      x.save();
      x.fillStyle = `rgba(14,19,26,${d.toFixed(3)})`;
      x.fillRect(0, 0, W, H);
      x.restore();
    }
  }

  /* Optional minimal in-frame overlay (e.g., golden timer "00:04" at 0:24) */
  function drawSceneOverlay(fr, overlay, tLocal, dur) {
    if (!overlay || !overlay.text) return;
    const ox = (overlay.x == null ? 0.5 : overlay.x) * W;
    const oy = (overlay.y == null ? 0.24 : overlay.y) * H;
    const col = resolveColor(overlay.color || 'gold', PAL.gold);
    const aa = E.out3(clamp(tLocal / 0.35));
    if (overlay.type === 'timer') {
      fr.text(overlay.text, ox, oy, {
        font: 'latinm', size: overlay.size || 56, track: 6, color: col,
        stroke: PAL.ink, strokeW: 3, glow: 18, glowColor: PAL.goldGlow, glowA: 0.45, a: aa,
      });
    } else {
      fr.text(overlay.text, ox, oy, {
        font: 'zhb', size: overlay.size || 42, color: col,
        stroke: PAL.ink, strokeW: 4, a: aa,
      });
    }
  }

  /* 0-Quota Canvas 2D Wireframe Stage (flat cool-slate palette #1b2430/#2a3442/#d5d8dd) */
  function drawWireframeStage(fr, segObj, p, tLocal, dur) {
    const x = fr.x;
    const kb = segObj.ken_burns || {};
    const view = computeKenBurnsView(p, kb);

    x.save();
    x.translate(W / 2, H / 2);
    x.scale(view.z, view.z);
    x.translate(-W / 2 - view.ox * W * 1.14, -H / 2 - view.oy * H * 1.14);

    /* Flat cool slate wall & floor */
    fr.rect(0, 0, W, 760, { fill: PAL.wallSlate });
    fr.rect(0, 760, W, H - 760, { fill: PAL.bgDeep });
    fr.line(0, 760, W, 760, { color: PAL.ink, w: 3 });

    /* Minimal architectural lines */
    fr.line(320, 0, 320, 760, { color: '#1f2834', w: 2 });
    fr.line(1600, 0, 1600, 760, { color: '#1f2834', w: 2 });

    /* Minimalist flat HONEY BADGER placeholder: stocky build, small low rounded ears,
     * two-tone pale grey + dusty taupe dorsal mantle over dark charcoal-black neck fur,
     * blank pale grey face + ONLY 2 solid black hollow eyes */
    const cx = W / 2, cy = 470;
    const emo = segObj.emotion || 'neutral';
    const tilt = emo === 'confused' ? 0.1 : emo === 'sad' ? -0.06 : 0;
    const hasRedAccent = (segObj.characters || []).includes('matador') || (segObj.characters || []).includes('provoker');
    fr.g({ at: [cx, cy], rot: tilt }, () => {
      /* Stocky shoulders / utility-jacket silhouette */
      fr.rect(-118, 28, 236, 190, { r: 28, fill: '#3f4a58', stroke: PAL.ink, w: 3 });
      fr.line(-56, 74, -56, 205, { color: PAL.lineDim, w: 2 });
      fr.line(56, 74, 56, 205, { color: PAL.lineDim, w: 2 });
      if (hasRedAccent) {
        fr.poly([[-168, 82], [-56, 104], [-108, 236]], { fill: PAL.crimson, stroke: PAL.ink, w: 2.5, close: true });
      }
      /* Head with dark charcoal-black fur border */
      fr.ellipse(0, -48, 80, 86, { fill: PAL.charcoalFur, stroke: PAL.ink, w: 3 });
      /* Iconic two-tone dorsal mantle: pale grey + dusty taupe across crown & outer shoulders */
      fr.ellipse(0, -86, 62, 40, { fill: PAL.taupe, stroke: PAL.ink, w: 2 });
      fr.ellipse(0, -100, 44, 22, { fill: PAL.paleGrey, a: 0.85 });
      /* Very small low rounded ears set close to the sides of the head */
      fr.circle(-74, -44, 15, { fill: PAL.charcoalFur, stroke: PAL.paleGrey, w: 2.5 });
      fr.circle(74, -44, 15, { fill: PAL.charcoalFur, stroke: PAL.paleGrey, w: 2.5 });
      fr.circle(-74, -44, 7, { fill: PAL.taupe });
      fr.circle(74, -44, 7, { fill: PAL.taupe });
      /* Smooth blank featureless pale grey face */
      fr.ellipse(0, -34, 56, 50, { fill: PAL.paleSkin, stroke: PAL.ink, w: 2.5 });
      /* ONLY two solid black hollow oval eyes (no snout, no nose, no mouth, no eyebrows, no pupils) */
      const eyeRy = emo === 'surprised' ? 12 : emo === 'angry' ? 6 : 8;
      const eyeRotL = emo === 'angry' ? 0.24 : 0;
      const eyeRotR = emo === 'angry' ? -0.24 : 0;
      fr.ellipse(-23, -36, 13, eyeRy, { fill: PAL.ink, rot: eyeRotL });
      fr.ellipse(23, -36, 13, eyeRy, { fill: PAL.ink, rot: eyeRotR });
    });

    x.restore();

    if (segObj.wireframe_note) {
      fr.text(segObj.wireframe_note, W / 2, 825, {
        font: 'zhr', size: 22, color: PAL.mutedGrey, a: 0.72,
      });
    }

    applyCanvasFX(fr, segObj.canvas_fx, p, tLocal, dur, view, true);
  }

  /* Render AI 16:9 PNG with slow flat Ken Burns (faithful to #1b2430/#2a3442/#c0272d) */
  function drawImageWithKenBurns(fr, img, segObj, p, tLocal, dur) {
    const view = computeKenBurnsView(p, segObj.ken_burns || {});
    const sx = view.u0 * img.naturalWidth;
    const sy = view.v0 * img.naturalHeight;
    const sw = view.uw * img.naturalWidth;
    const sh = view.vh * img.naturalHeight;
    fr.x.save();
    fr.x.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
    fr.x.restore();
    applyCanvasFX(fr, segObj.canvas_fx, p, tLocal, dur, view, false);
  }

  /* Title Card: Golden serif big title with warm glow + wide-tracked English subtitle (+ optional tagline) */
  function titleCard(fr, tLocal, dur, titleZh, titleEn, tagline = '') {
    const fi = clamp(tLocal / 0.42);
    const fo = dur > 0.9 ? clamp((dur - tLocal) / 0.42) : 1;
    const aa = E.out3(Math.min(fi, fo));

    /* Clean dark slate backdrop */
    fr.rect(0, 0, W, H, { fill: PAL.bgDeep, a: 0.92 * Math.max(0.6, aa) });

    /* Subtle warm radial aura behind golden serif title */
    fr.glow(W / 2, 465, 360, PAL.goldGlow, 0.22 * aa);

    fr.text(titleZh, W / 2, 456, {
      font: 'serif',
      size: 98,
      track: 10,
      grad: [[0, '#f8e7bc'], [0.55, PAL.gold], [1, '#c9933b']],
      glow: 32,
      glowColor: PAL.goldGlow,
      glowA: 0.78,
      a: aa,
    });

    if (titleEn) {
      fr.text(String(titleEn).toUpperCase(), W / 2, 558, {
        font: 'latinm',
        size: 26,
        track: 10,
        color: PAL.paleSkin,
        shadow: 0.65,
        a: aa * 0.92,
      });
    }

    if (tagline) {
      fr.text(tagline, W / 2, 650, {
        font: 'zhb',
        size: 28,
        track: 2,
        color: PAL.mutedGrey,
        shadow: 0.65,
        a: aa * 0.90,
      });
    }
  }

  /* Build styled text runs for keyword highlighting */
  function buildHighlightRuns(text, keywords, baseColor) {
    const kwList = Array.isArray(keywords)
      ? keywords
          .filter(k => k && typeof k.text === 'string' && k.text.length > 0)
          .sort((a, b) => b.text.length - a.text.length)
      : [];
    if (!kwList.length) return [{ text, color: baseColor }];

    const runs = [];
    let i = 0;
    while (i < text.length) {
      let matched = null;
      for (const kw of kwList) {
        if (text.startsWith(kw.text, i)) {
          matched = kw;
          break;
        }
      }
      if (matched) {
        runs.push({ text: matched.text, color: resolveColor(matched.color, baseColor) });
        i += matched.text.length;
      } else {
        const last = runs[runs.length - 1];
        if (last && last.color === baseColor) last.text += text[i];
        else runs.push({ text: text[i], color: baseColor });
        i += 1;
      }
    }
    return runs;
  }

  /* Centered Chinese bold serif text with multi-color keyword highlighting + clean outer stroke */
  function drawHighlightedText(fr, text, cx, cy, opts = {}) {
    if (!text) return;
    const x = fr.x;
    const a = opts.a == null ? 1 : clamp(opts.a);
    if (a <= 0.01) return;

    const fontKey = opts.font || 'zhb';
    const maxW = opts.maxWidth || 1680;
    let size = opts.size || 42;
    const track = opts.track || 0;
    const baseColor = resolveColor(opts.baseColor, PAL.softWhite);
    const strokeCol = opts.stroke || PAL.ink;
    const strokeW = opts.strokeW == null ? 5 : opts.strokeW;

    let measured = fr.measure(text, { font: fontKey, size, track });
    if (measured > maxW && measured > 0) {
      size *= maxW / measured;
      measured = fr.measure(text, { font: fontKey, size, track });
    }

    const runs = buildHighlightRuns(text, opts.keywords, baseColor);
    const startX = cx - measured / 2;

    x.save();
    x.font = G.VK.fontOf(fontKey, size);
    if ('letterSpacing' in x) x.letterSpacing = track + 'px';
    x.textBaseline = 'middle';
    x.textAlign = 'left';
    x.globalAlpha *= a;

    /* Pass 1: stroke & soft shadow so outline sits cleanly behind adjacent glyph fills */
    let cursorX = startX;
    for (const run of runs) {
      const rw = x.measureText(run.text).width;
      if (strokeW > 0) {
        x.save();
        if (opts.shadow) {
          x.shadowColor = `rgba(0,0,0,${opts.shadow})`;
          x.shadowBlur = 14;
          x.shadowOffsetY = 3;
        }
        x.lineJoin = 'round';
        x.lineWidth = strokeW;
        x.strokeStyle = strokeCol;
        x.strokeText(run.text, cursorX, cy);
        x.restore();
      }
      cursorX += rw;
    }

    /* Pass 2: crisp colored fills */
    cursorX = startX;
    for (const run of runs) {
      const rw = x.measureText(run.text).width;
      x.fillStyle = run.color;
      x.fillText(run.text, cursorX, cy);
      cursorX += rw;
    }
    x.restore();
  }

  /* Single-language Chinese Bold Serif Subtitles (NO English line, NO progress bar)
   * - Top headline: 68px (64-72px), white + red/gold/blue highlight (or full red / ice blue)
   * - Bottom narration: 42px (40-44px), white + red/gold highlight, dark stroke/shadow
   */
  function subs(fr, t, totalDur, list) {
    const active = list.find(s => t >= s.a && t < s.b);
    if (!active || active.is_title_card) return;

    const isTop = active.position === 'top' || Boolean(active.headline);
    const displayText = (isTop && active.headline ? active.headline : active.zh) || '';
    if (!displayText) return;

    const fi = clamp((t - active.a) / 0.14);
    const fo = clamp((active.b - t) / 0.12);
    const aa = Math.min(fi, fo, 1);

    const baseColor = resolveColor(active.sub_color, PAL.softWhite);

    if (isTop) {
      drawHighlightedText(fr, displayText, W / 2, 148, {
        font: 'zhb',
        size: 68,
        track: 1,
        maxWidth: 1680,
        baseColor,
        keywords: active.keywords,
        stroke: PAL.ink,
        strokeW: 5.5,
        shadow: 0.78,
        a: aa,
      });
    } else {
      const x = fr.x;
      const g = x.createLinearGradient(0, H - 170, 0, H);
      g.addColorStop(0, 'rgba(27,36,48,0)');
      g.addColorStop(1, 'rgba(14,19,26,0.42)');
      x.save();
      x.fillStyle = g;
      x.fillRect(0, H - 170, W, 170);
      x.restore();

      drawHighlightedText(fr, displayText, W / 2, 956, {
        font: 'zhb',
        size: 42,
        track: 0.5,
        maxWidth: 1680,
        baseColor,
        keywords: active.keywords,
        stroke: PAL.ink,
        strokeW: 5,
        shadow: 0.72,
        a: aa,
      });
    }
  }

  G.HBKit = {
    PAL, HL_COLORS, SAFE,
    drawDust, drawPaperScraps, drawVignette, watermark,
    computeKenBurnsView, applyCanvasFX, drawSceneOverlay,
    drawWireframeStage, drawImageWithKenBurns,
    titleCard, drawHighlightedText, subs,
  };
})(window);
