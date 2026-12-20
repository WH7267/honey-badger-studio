/* vk.js — Deterministic 1920x1080 Canvas 2D engine for HONEY-BADGER-STUDIO.
 * Pure function of time `t` supporting arbitrary seeking, chunked parallel rendering,
 * Modal cloud rendering, and deterministic verification (`--det`).
 */
(function (G) {
  'use strict';
  const W = 1920, H = 1080;

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const seg = (t, a, b) => (b <= a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)));
  const smooth = x => x * x * (3 - 2 * x);
  const ss = (t, a, b) => smooth(seg(t, a, b));
  const E = {
    lin: x => x,
    in2: x => x * x,
    out2: x => 1 - (1 - x) * (1 - x),
    in3: x => x * x * x,
    out3: x => 1 - Math.pow(1 - x, 3),
    io3: x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
    out5: x => 1 - Math.pow(1 - x, 5),
    outExpo: x => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)),
    outBack: (x, s = 1.4) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2),
  };
  const fade = (t, a, b, fin = 0.5, fout = 0.5) =>
    Math.min(ss(t, a, a + fin), 1 - ss(t, b - fout, b));

  const hash = n => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const rng = seed => {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const noise1 = x => {
    const i = Math.floor(x), f = x - i;
    return lerp(hash(i), hash(i + 1), smooth(f)) * 2 - 1;
  };

  const hex = h => {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };
  const rgba = (c, a = 1) => {
    if (Array.isArray(c)) return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
    if (typeof c !== 'string' || c[0] !== '#') return c;
    const [r, g, b] = hex(c);
    return `rgba(${r},${g},${b},${a})`;
  };
  const mix = (c1, c2, k) => {
    const a = hex(c1), b = hex(c2);
    return '#' + [0, 1, 2].map(i => Math.round(lerp(a[i], b[i], clamp(k))).toString(16).padStart(2, '0')).join('');
  };

  /* Font isolation: Chinese uses Microsoft YaHei (msyhbd/msyh) + Noto Sans SC fallback;
   * English subtitles use Georgia + Lora fallback; pure numbers/Latin use Bahnschrift + JetBrains Mono. */
  const SANS_ZH_STACK = '"Microsoft YaHei", "VK Sans", "Noto Sans SC", "Source Han Sans SC", sans-serif';
  const SERIF_ZH_STACK = '"VK Serif", "Noto Serif SC", "Microsoft YaHei", serif';
  const GEORGIA_STACK = '"Georgia", "VK Lora", "Lora", "Times New Roman", ' + SERIF_ZH_STACK;
  const LATIN_STACK = '"VK Latin", "Cormorant Garamond", "Georgia", ' + SERIF_ZH_STACK;
  const NUM_STACK = '"Bahnschrift", "VK Mono", "JetBrains Mono", "Consolas", monospace';

  const FONTS = {
    zhb:     ['700', SANS_ZH_STACK],
    zhr:     ['400', SANS_ZH_STACK],
    sans:    ['700', SANS_ZH_STACK],
    sansm:   ['500', SANS_ZH_STACK],
    sansr:   ['400', SANS_ZH_STACK],
    serif:   ['700', SERIF_ZH_STACK],
    serifm:  ['500', SERIF_ZH_STACK],
    serifr:  ['400', SERIF_ZH_STACK],
    georgia: ['400', GEORGIA_STACK],
    georgiab:['700', GEORGIA_STACK],
    georgiai:['italic 400', GEORGIA_STACK],
    latin:   ['400', LATIN_STACK],
    latinm:  ['600', LATIN_STACK],
    latini:  ['italic 400', LATIN_STACK],
    num:     ['600', NUM_STACK],
    mono:    ['400', NUM_STACK],
    monob:   ['700', NUM_STACK],
  };
  const fontOf = (key, size) => {
    const f = FONTS[key] || FONTS.zhb;
    return `${f[0]} ${size}px ${f[1]}`;
  };

  class Frame {
    constructor(film) {
      this.film = film;
      this.c = film.L;
      this.x = film.L.getContext('2d');
      this.w = W;
      this.h = H;
      this.t = 0;
      this.look = { bg: 'dark_slate', bgo: {}, bloom: 0.2, grain: 0.035, under: null, post: null };
    }

    g(o, fn) {
      const x = this.x;
      x.save();
      if (o.a != null) x.globalAlpha *= clamp(o.a);
      if (o.add) x.globalCompositeOperation = 'lighter';
      if (o.blend) x.globalCompositeOperation = o.blend;
      if (o.at) x.translate(o.at[0], o.at[1]);
      if (o.rot) x.rotate(o.rot);
      if (o.s != null) {
        const s = Array.isArray(o.s) ? o.s : [o.s, o.s];
        x.scale(s[0], s[1]);
      }
      if (o.blur) x.filter = `blur(${o.blur}px)`;
      if (o.clip) {
        x.beginPath();
        x.rect(...o.clip);
        x.clip();
      }
      fn();
      x.restore();
    }

    layer(o, fn) {
      const f = this.film, S = f.tmp(), sx = S.getContext('2d'), keep = this.x;
      sx.setTransform(1, 0, 0, 1, 0, 0);
      sx.clearRect(0, 0, W, H);
      this.x = sx;
      fn();
      this.x = keep;
      const x = this.x;
      x.save();
      x.globalAlpha *= clamp(o.a == null ? 1 : o.a);
      if (o.add) x.globalCompositeOperation = 'lighter';
      if (o.blur) x.filter = `blur(${o.blur}px)`;
      if (o.s != null || o.at || o.rot) {
        const cx = o.cx == null ? W / 2 : o.cx, cy = o.cy == null ? H / 2 : o.cy;
        x.translate(cx + (o.at ? o.at[0] : 0), cy + (o.at ? o.at[1] : 0));
        if (o.rot) x.rotate(o.rot);
        if (o.s != null) x.scale(o.s, o.s);
        x.translate(-cx, -cy);
      }
      x.drawImage(S, 0, 0);
      x.restore();
      f.untmp(S);
    }

    glow(px, py, r, color = '#fff', a = 1) {
      if (a <= 0 || r <= 0) return;
      const x = this.x;
      x.save();
      x.globalCompositeOperation = 'lighter';
      const gr = x.createRadialGradient(px, py, 0, px, py, r);
      gr.addColorStop(0, rgba(color, a));
      gr.addColorStop(0.25, rgba(color, a * 0.55));
      gr.addColorStop(0.6, rgba(color, a * 0.12));
      gr.addColorStop(1, rgba(color, 0));
      x.fillStyle = gr;
      x.fillRect(px - r, py - r, r * 2, r * 2);
      x.restore();
    }

    flash(a, color = '#B04C42') {
      if (a <= 0) return;
      const x = this.x;
      x.save();
      x.globalCompositeOperation = 'lighter';
      x.fillStyle = rgba(color, a);
      x.fillRect(0, 0, W, H);
      x.restore();
    }

    _stroke(o) {
      const x = this.x;
      x.lineWidth = o.w == null ? 2 : o.w;
      x.strokeStyle = rgba(o.color || '#fff', o.a == null ? 1 : o.a);
      x.lineCap = o.cap || 'round';
      x.lineJoin = o.join || 'round';
      x.setLineDash(o.dash || []);
      if (o.dashOff) x.lineDashOffset = o.dashOff;
      if (o.glow) {
        x.shadowColor = rgba(o.glowColor || o.color || '#fff', o.glowA == null ? 0.9 : o.glowA);
        x.shadowBlur = o.glow;
      }
      x.stroke();
    }

    _fill(o) {
      const x = this.x;
      x.fillStyle = typeof o.fill === 'string'
        ? rgba(o.fill, o.fa == null ? (o.a == null ? 1 : o.a) : o.fa)
        : o.fill;
      if (o.glow && !o.stroke) {
        x.shadowColor = rgba(o.glowColor || o.fill, 0.9);
        x.shadowBlur = o.glow;
      }
      x.fill();
    }

    _paint(o) {
      const x = this.x;
      if (o.fill) { x.save(); this._fill(o); x.restore(); }
      if (o.color || o.stroke) { x.save(); this._stroke(Object.assign({}, o, { color: o.color || o.stroke })); x.restore(); }
    }

    line(x1, y1, x2, y2, o = {}) {
      const x = this.x;
      x.save();
      if (o.add) x.globalCompositeOperation = 'lighter';
      x.beginPath();
      x.moveTo(x1, y1);
      x.lineTo(x2, y2);
      this._stroke(o);
      x.restore();
    }

    poly(pts, o = {}) {
      if (pts.length < 2) return;
      const x = this.x;
      x.save();
      if (o.add) x.globalCompositeOperation = 'lighter';
      const n = pts.length;
      x.beginPath();
      x.moveTo(pts[0][0], pts[0][1]);
      if (o.k != null && o.k < 1) {
        const f = clamp(o.k) * (n - 1), i = Math.floor(f), r = f - i;
        for (let j = 1; j <= i; j++) x.lineTo(pts[j][0], pts[j][1]);
        if (i < n - 1) x.lineTo(lerp(pts[i][0], pts[i + 1][0], r), lerp(pts[i][1], pts[i + 1][1], r));
      } else {
        for (let j = 1; j < n; j++) x.lineTo(pts[j][0], pts[j][1]);
        if (o.close) x.closePath();
      }
      this._paint(o);
      x.restore();
    }

    circle(cx, cy, r, o = {}) { this.ellipse(cx, cy, r, r, o); }

    ellipse(cx, cy, rx, ry, o = {}) {
      if (rx <= 0 || ry <= 0) return;
      const x = this.x;
      x.save();
      if (o.add) x.globalCompositeOperation = 'lighter';
      x.beginPath();
      x.ellipse(cx, cy, rx, ry, o.rot || 0, o.a0 == null ? 0 : o.a0, o.a1 == null ? Math.PI * 2 : o.a1);
      this._paint(o);
      x.restore();
    }

    rect(px, py, w, h, o = {}) {
      const x = this.x;
      x.save();
      if (o.add) x.globalCompositeOperation = 'lighter';
      x.beginPath();
      if (o.r) x.roundRect(px, py, w, h, o.r);
      else x.rect(px, py, w, h);
      this._paint(o);
      x.restore();
    }

    grad(x0, y0, x1, y1, stops) {
      const g = this.x.createLinearGradient(x0, y0, x1, y1);
      stops.forEach(([k, c, a]) => g.addColorStop(k, rgba(c, a == null ? 1 : a)));
      return g;
    }

    _font(o) {
      const x = this.x;
      x.font = fontOf(o.font || 'zhb', o.size || 48);
      if ('letterSpacing' in x) x.letterSpacing = (o.track || 0) + 'px';
      x.textBaseline = o.base || 'middle';
      if ('fontKerning' in x) x.fontKerning = 'normal';
    }

    measure(str, o = {}) {
      const x = this.x;
      x.save();
      this._font(o);
      const w = x.measureText(str).width - (o.track || 0);
      x.restore();
      return w;
    }

    text(str, px, py, o = {}) {
      const a = o.a == null ? 1 : o.a;
      if (a <= 0 || !str) return 0;
      const x = this.x;
      x.save();
      this._font(o);
      const w = x.measureText(str).width - (o.track || 0), al = o.align || 'c';
      const lx = al === 'c' ? px - w / 2 : al === 'r' ? px - w : px;
      x.textAlign = 'left';
      x.globalAlpha *= clamp(a);
      if (o.blur) x.filter = `blur(${o.blur}px)`;
      if (o.glow) {
        x.shadowColor = rgba(o.glowColor || o.color || '#fff', o.glowA == null ? 0.85 : o.glowA);
        x.shadowBlur = o.glow;
      } else if (o.shadow) {
        x.shadowColor = rgba('#000', o.shadow);
        x.shadowBlur = o.shadowBlur || 12;
        x.shadowOffsetY = o.shadowY || 2;
      }
      const s = o.size || 48;
      x.fillStyle = o.grad ? this.grad(0, py - s * 0.52, 0, py + s * 0.52, o.grad) : rgba(o.color || '#E4E8EC', 1);
      if (o.stroke) {
        x.save();
        x.shadowBlur = 0;
        x.lineWidth = o.strokeW || 3;
        x.lineJoin = 'round';
        x.strokeStyle = rgba(o.stroke, 1);
        x.strokeText(str, lx, py);
        x.restore();
      }
      x.fillText(str, lx, py);
      x.restore();
      return w;
    }
  }

  function vignette(x, k) {
    const g = x.createRadialGradient(W / 2, H / 2, H * 0.44, W / 2, H / 2, W * 0.72);
    g.addColorStop(0, 'rgba(8,11,16,0)');
    g.addColorStop(1, `rgba(8,11,16,${k})`);
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
  }

  const BG = {
    dark_slate(x, t, o = {}) {
      const gr = x.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, '#121821');
      gr.addColorStop(0.75, '#1C2430');
      gr.addColorStop(1, '#0F141B');
      x.fillStyle = gr;
      x.fillRect(0, 0, W, H);
      x.save();
      x.strokeStyle = 'rgba(26,34,46,0.52)';
      x.lineWidth = 2;
      for (const px of [240, 620, 1300, 1680]) {
        x.beginPath(); x.moveTo(px, 0); x.lineTo(px, 815); x.stroke();
      }
      const pool = x.createRadialGradient(W / 2, H * 0.14, 0, W / 2, H * 0.14, 720);
      pool.addColorStop(0, 'rgba(155,175,198,0.10)');
      pool.addColorStop(1, 'rgba(155,175,198,0)');
      x.fillStyle = pool;
      x.fillRect(0, 0, W, H);
      x.fillStyle = '#0F141B';
      x.fillRect(0, 815, W, H - 815);
      x.fillStyle = '#1A222E';
      x.fillRect(0, 796, W, 20);
      x.strokeStyle = 'rgba(45,57,74,0.78)';
      x.beginPath(); x.moveTo(0, 796); x.lineTo(W, 796); x.stroke();
      x.restore();
      vignette(x, o.vignette == null ? 0.50 : o.vignette);
    },
    flat(x, t, o = {}) {
      x.fillStyle = o.color || '#0D1117';
      x.fillRect(0, 0, W, H);
    },
  };

  /* Preload Cat Watermark Logo */
  const _logoImg = new Image();
  let _logoDone = false;
  const _logoReady = new Promise(resolve => {
    const fin = () => { _logoDone = true; resolve(); };
    const onOk = () => (_logoImg.decode ? _logoImg.decode().then(fin, fin) : fin());
    _logoImg.onload = onOk;
    _logoImg.onerror = fin;
    _logoImg.src = '/engine/brand/cat_logo.png';
    if (_logoImg.complete) onOk();
  });
  const brandLogo = () => (_logoDone && _logoImg.naturalWidth > 0 ? _logoImg : null);

  function loadJsonSync(url) {
    try {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url, false);
      xhr.send(null);
      if (xhr.status >= 200 && xhr.status < 300 && xhr.responseText) {
        return JSON.parse(xhr.responseText);
      }
    } catch (_) {}
    return null;
  }

  function snapBars(contentSec, bpm = 112.9, unitBars = 1) {
    const beat = 60 / bpm;
    const bar = beat * 4;
    const step = Math.max(1, unitBars || 1);
    const bars = Math.max(step, Math.ceil(Math.max(1, contentSec) / bar / step) * step);
    return { bpm, beat, bar, bars, dur: +(bars * bar).toFixed(2), bT: b => b * bar };
  }

  function film(spec) {
    const cv = document.getElementById('stage');
    cv.width = W;
    cv.height = H;
    const out = cv.getContext('2d');
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    const pool = [];
    const F = { L: mk(), tmp: () => pool.pop() || mk(), untmp: c => pool.push(c), spec };
    const small = document.createElement('canvas');
    small.width = W / 4;
    small.height = H / 4;
    const sx = small.getContext('2d');

    const grains = [];
    {
      const r = rng(20261220);
      for (let k = 0; k < 6; k++) {
        const c = document.createElement('canvas');
        c.width = 480; c.height = 270;
        const gx = c.getContext('2d'), im = gx.createImageData(480, 270);
        for (let i = 0; i < im.data.length; i += 4) {
          const v = 128 + (r() - 0.5) * 2 * 95;
          im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
          im.data[i + 3] = 255;
        }
        gx.putImageData(im, 0, 0);
        grains.push(c);
      }
    }

    const fr = new Frame(F);
    F.fr = fr;
    const fps = spec.fps || 30;

    function seek(t) {
      t = Math.max(0, Math.min(spec.dur, t));
      fr.t = t;
      fr.frame = Math.round(t * fps);
      fr.look = { bg: 'dark_slate', bgo: {}, bloom: 0.20, grain: 0.035, under: null, post: null };
      const L = F.L, lx = L.getContext('2d');
      lx.setTransform(1, 0, 0, 1, 0, 0);
      lx.clearRect(0, 0, W, H);
      fr.x = lx;

      spec.draw(fr, t);

      out.setTransform(1, 0, 0, 1, 0, 0);
      out.clearRect(0, 0, W, H);
      const bgFn = BG[fr.look.bg] || BG.dark_slate;
      bgFn(out, t, fr.look.bgo || {});
      if (fr.look.under) { out.save(); fr.look.under(out, t); out.restore(); }
      out.drawImage(L, 0, 0);

      const bloom = fr.look.bloom == null ? 0.2 : fr.look.bloom;
      if (bloom > 0.01) {
        sx.clearRect(0, 0, small.width, small.height);
        sx.drawImage(L, 0, 0, small.width, small.height);
        out.save();
        out.globalCompositeOperation = 'lighter';
        out.globalAlpha = 0.20 * bloom;
        out.filter = 'blur(8px)';
        out.drawImage(small, 0, 0, W, H);
        out.restore();
      }
      if (fr.look.post) { out.save(); fr.look.post(out, t); out.restore(); }
      const gr = fr.look.grain == null ? 0.035 : fr.look.grain;
      if (gr > 0) {
        out.save();
        out.globalCompositeOperation = 'overlay';
        out.globalAlpha = gr;
        out.drawImage(grains[fr.frame % grains.length], 0, 0, W, H);
        out.restore();
      }
    }

    G.END = spec.dur;
    G.FPS = fps;
    G.META = spec.meta || {};
    G.seek = seek;
    G.render = seek;
    G.events = () => [];

    const finishReady = () => {
      const qs = new URLSearchParams(location.search);
      if (qs.has('play')) {
        let t0 = parseFloat(qs.get('t') || '0');
        let last = performance.now();
        const loop = now => {
          const dt = (now - last) / 1000;
          last = now;
          t0 = (t0 + dt) % spec.dur;
          seek(t0);
          requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
      } else {
        seek(parseFloat(qs.get('t') || '0'));
      }
      G.READY = true;
    };

    const fontLoadAll = Promise.all([
      ...Array.from(document.fonts || []).map(f => f.load().catch(() => null)),
      ...Object.keys(FONTS).map(k => document.fonts.load(fontOf(k, 48)).catch(() => null)),
    ]).then(() => document.fonts.ready);

    const extraPreload = spec.preload ? spec.preload() : Promise.resolve();
    Promise.race([
      Promise.all([fontLoadAll, _logoReady, extraPreload]),
      new Promise(resolve => setTimeout(resolve, 6000)),
    ]).then(finishReady).catch(err => {
      G.READY_ERROR = String(err);
    });
  }

  G.VK = {
    W, H, clamp, lerp, seg, smooth, ss, E, fade, hash, rng, noise1,
    hex, rgba, mix, FONTS, fontOf, BG, film, brandLogo, snapBars, loadJsonSync,
  };
})(window);
