/* film_runtime.js — Universal data-driven episode runner for HONEY-BADGER-STUDIO.
 * Reads script.json (and optional audio/beats.json when user uploads BGM),
 * preloads any existing images/<scene>.png files, and automatically runs:
 *   - Real AI illustration + Ken Burns + Canvas 2D FX when PNG exists
 *   - 0-Quota Canvas 2D Wireframe + real Ken Burns camera motion when PNG is missing
 */
(function (G) {
  'use strict';
  const VK = G.VK;
  const HB = G.HBKit;

  function buildTimeline(script, beatsData) {
    const segs = script.segments || [];
    const spans = [];
    const subs = [];
    let cursor = 0;

    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const dur = Math.max(0.8, Number(s.duration_sec || 4.0));
      const gap = Math.max(0.0, Number(s.gap == null ? 0.3 : s.gap));
      const start = cursor;
      const speechEnd = start + dur;
      const end = speechEnd + gap;
      spans.push(Object.assign({}, s, { start, speechEnd, end, spanDur: end - start }));
      subs.push({ a: start, b: speechEnd, zh: s.zh || '', en: s.en || '' });
      cursor = end;
    }

    let totalDur = cursor;
    if (script.beat_snap && script.bpm) {
      totalDur = VK.snapBars(cursor, Number(script.bpm), 1).dur;
    }
    if (beatsData && Array.isArray(beatsData.downbeats) && beatsData.downbeats.length) {
      const snapEnd = beatsData.downbeats.find(b => b >= cursor);
      if (snapEnd) totalDur = snapEnd;
    }
    if (spans.length > 0) {
      spans[spans.length - 1].end = Math.max(spans[spans.length - 1].end, totalDur);
      spans[spans.length - 1].spanDur = spans[spans.length - 1].end - spans[spans.length - 1].start;
    }
    return { spans, subs, totalDur: Math.max(1.0, totalDur) };
  }

  function preloadImages(sceneNames) {
    const cache = {};
    const tasks = Array.from(new Set(sceneNames)).map(name => new Promise(resolve => {
      const im = new Image();
      let done = false;
      const fin = ok => {
        if (done) return;
        done = true;
        if (ok && im.naturalWidth > 0) cache[name] = im;
        resolve();
      };
      im.onload = () => (im.decode ? im.decode().then(() => fin(true), () => fin(true)) : fin(true));
      im.onerror = () => fin(false);
      im.src = `images/${name}.png`;
      if (im.complete && im.naturalWidth > 0) fin(true);
    }));
    return Promise.all(tasks).then(() => cache);
  }

  function runFromScript(customOverrides = {}) {
    const script = VK.loadJsonSync('script.json');
    if (!script) {
      G.READY_ERROR = 'Missing script.json in project directory';
      return;
    }
    const beatsData = VK.loadJsonSync('audio/beats.json');
    const { spans, subs, totalDur } = buildTimeline(script, beatsData);
    const sceneNames = spans.map(s => s.scene).filter(Boolean);
    if (script.cover_scene) sceneNames.push(script.cover_scene);

    let imgCache = {};
    VK.film({
      dur: totalDur,
      fps: 30,
      meta: {
        title_zh: script.title_zh || '',
        title_en: script.title_en || '',
        export_dir: script.export_dir || 'F:\\完整影片-CH',
      },
      preload: () => preloadImages(sceneNames).then(c => { imgCache = c; }),
      draw(fr, t) {
        let idx = 0;
        for (let i = 0; i < spans.length; i++) {
          if (t >= spans[i].start && t <= spans[i].end) { idx = i; break; }
        }
        const sp = spans[idx];
        const tLocal = Math.max(0, t - sp.start);
        const p = VK.clamp(tLocal / Math.max(0.1, sp.spanDur));

        if (customOverrides[sp.scene]) {
          customOverrides[sp.scene](fr, sp, p, tLocal, sp.spanDur, t, imgCache);
        } else if (sp.scene === 'title_card' || (sp.canvas_fx && sp.canvas_fx.type === 'title_card')) {
          HB.titleCard(fr, tLocal, sp.spanDur, script.title_zh || '', script.title_en || '');
        } else if (sp.data_viz && sp.data_viz.kind === 'dual_liquid_bars') {
          HB.drawDualLiquidBars(fr, sp.data_viz, p, t);
        } else if (sp.scene === 'outro_end') {
          const coverKey = script.cover_scene || (spans[0] && spans[0].scene);
          const coverImg = imgCache[coverKey];
          if (coverImg) {
            fr.g({ a: 0.42 }, () => HB.drawImageWithKenBurns(fr, coverImg, sp, p, tLocal, sp.spanDur));
          } else {
            fr.g({ a: 0.48 }, () => HB.drawWireframeStage(fr, spans[0] || sp, p, tLocal, sp.spanDur, t));
          }
          HB.titleCard(fr, tLocal, sp.spanDur, script.title_zh || '', script.title_en || '');
        } else {
          const img = imgCache[sp.scene];
          if (img) HB.drawImageWithKenBurns(fr, img, sp, p, tLocal, sp.spanDur);
          else HB.drawWireframeStage(fr, sp, p, tLocal, sp.spanDur, t);
        }

        if (sp.badge) {
          const ba = VK.E.out3(VK.clamp((tLocal - 0.12) / 0.45));
          HB.drawInkBadge(fr, 120, 96, sp.badge.title, sp.badge.sub || '', {
            accent: sp.badge.accent || 'brass', alpha: ba, size: 32,
          });
        }
        if (sp.metric) {
          const ma = VK.E.out3(VK.clamp((tLocal - 0.15) / 0.45));
          HB.nakedMetric(fr, sp.metric.cx || 1360, sp.metric.cy || 430, sp.metric.value, sp.metric.label, {
            badge: sp.metric.badge, accent: sp.metric.accent, a: ma,
          });
        }
        if (sp.citation) {
          const ca = VK.fade(tLocal, 0.15, sp.spanDur - 0.15, 0.35, 0.35);
          HB.citation(fr, sp.citation.original, sp.citation.zh, sp.citation.byline, ca);
        }

        HB.drawDust(fr, t, 0.72);
        if (sp.paper_scraps) HB.drawPaperScraps(fr, t, 22, 1.3, 0.48);
        HB.drawVignette(fr, 0.50);

        /* Opening 0.45s fade-in & ending fade-to-dark-slate */
        let fadeAlpha = 0;
        if (t < 0.45) fadeAlpha = 1 - t / 0.45;
        else if (t > totalDur - 1.4) fadeAlpha = VK.clamp(1 - (totalDur - t) / 1.4);
        if (fadeAlpha > 0.005) {
          fr.rect(0, 0, VK.W, VK.H, { fill: '#0D1117', a: fadeAlpha });
        }

        HB.subs(fr, t, totalDur, subs);
        HB.watermark(fr, 0.85);
      },
    });
  }

  G.HBRuntime = { runFromScript, buildTimeline };
})(window);
