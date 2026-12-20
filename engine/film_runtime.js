/* film_runtime.js — Universal data-driven episode runner aligned with Wild Horse Effect sample.
 * - Hard-cut 4-chapter pacing, slow Ken Burns camera motion.
 * - Chinese-only bold Songti/Serif subtitles (top headline 68px + bottom narration 42px + keyword highlights).
 * - Golden serif title card at intro (0:15) and outro callback (1:34).
 * - NO English subtitle line, NO watermark, NO eyebrow, NO charts, NO progress bar, NO dust/vignette.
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
      const dur = Math.max(0.8, Number(s.duration_sec || 3.0));
      const gap = Math.max(0.0, Number(s.gap == null ? 0.0 : s.gap));
      const start = cursor;
      const speechEnd = start + dur;
      const end = speechEnd + gap;
      spans.push(Object.assign({}, s, { start, speechEnd, end, spanDur: end - start }));
      subs.push({
        a: start,
        b: speechEnd,
        zh: s.zh || '',
        headline: s.headline || '',
        position: s.position || (s.headline ? 'top' : 'bottom'),
        keywords: Array.isArray(s.keywords) ? s.keywords : [],
        sub_color: s.sub_color || '',
        is_title_card: Boolean(s.is_title_card || s.scene === 'title_card' || s.scene === 'outro_end'),
      });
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
          if (t >= spans[i].start && t < spans[i].end) { idx = i; break; }
          if (i === spans.length - 1) idx = i;
        }
        const sp = spans[idx];
        const tLocal = Math.max(0, t - sp.start);
        const p = VK.clamp(tLocal / Math.max(0.1, sp.spanDur));

        if (customOverrides[sp.scene]) {
          customOverrides[sp.scene](fr, sp, p, tLocal, sp.spanDur, t, imgCache);
        } else if (sp.scene === 'title_card' || sp.is_title_card && sp.scene !== 'outro_end') {
          const tagline = sp.tagline != null ? sp.tagline : (script.title_tagline || '');
          HB.titleCard(fr, tLocal, sp.spanDur, script.title_zh || '', script.title_en || '', tagline);
        } else if (sp.scene === 'outro_end') {
          HB.titleCard(fr, tLocal, sp.spanDur, script.title_zh || '', script.title_en || '', sp.tagline || '');
        } else {
          const img = imgCache[sp.scene];
          if (img) HB.drawImageWithKenBurns(fr, img, sp, p, tLocal, sp.spanDur);
          else HB.drawWireframeStage(fr, sp, p, tLocal, sp.spanDur);
        }

        if (sp.scene_overlay) {
          HB.drawSceneOverlay(fr, sp.scene_overlay, tLocal, sp.spanDur);
        }

        /* Gentle opening fade-in & ending fade-out to deep slate */
        let fadeAlpha = 0;
        if (t < 0.25) fadeAlpha = 1 - t / 0.25;
        else if (t > totalDur - 0.7) fadeAlpha = VK.clamp(1 - (totalDur - t) / 0.7);
        if (fadeAlpha > 0.005) {
          fr.rect(0, 0, VK.W, VK.H, { fill: HB.PAL.bgDeep, a: fadeAlpha });
        }

        HB.subs(fr, t, totalDur, subs);
      },
    });
  }

  G.HBRuntime = { runFromScript, buildTimeline };
})(window);
