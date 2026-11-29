/* Maht Ra: the sand field, the buried set and the film (section 1).
   Ported from index.html as it is: every number here is the one in
   CLAUDE.md, Motion 1. Loaded by sections/hero.liquid, after mahtra.js,
   which provides window.MahtRa (the loader's progress and the header). */
(() => {
  'use strict';
  const MahtRa = window.MahtRa || { loaderReport() {}, onGlyphMode: null };

  /* =================================================================
     1. Sand field
     ================================================================= */

  const hero = document.querySelector('.hero');
  const sentinel = document.querySelector('.hero-sentinel');
  if (!hero || !sentinel) return;
  const header = document.querySelector('.site-header');
  const groundCanvas = hero.querySelector('.sand-ground');
  const looseCanvas = hero.querySelector('.sand-loose');
  const setEl = hero.querySelector('.set');
  const screenEl = hero.querySelector('.screen');
  const video = hero.querySelector('.film');

  // Without Canvas 2D the hero stays a still; the loader must not wait for it.
  const noSand = () => { MahtRa.loaderReport('sand', 1); MahtRa.loaderReport('film', 1); };
  if (!groundCanvas.getContext || !window.Uint32Array) { noSand(); return; }
  const gctx = groundCanvas.getContext('2d');
  const lctx = looseCanvas.getContext('2d');
  if (!gctx || !lctx) { noSand(); return; }

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // --- Parameters (CLAUDE.md, Motion 1) ------------------------------
  // 600,000 loose grains on a 1440 x 900 hero. Smaller heroes get the same
  // density rather than the same count: a phone has about a quarter of the
  // area, so it gets about a quarter of the grains, looks the same, and runs
  // about four times faster. Never more than 600,000.
  const MAX_GRAINS = 600000;
  const MIN_GRAINS = 80000;
  const GRAIN_DENSITY = MAX_GRAINS / (1440 * 900);   // per CSS px of hero
  let grains = MAX_GRAINS;
  const BED_DENSITY = 0.46;
  const LAG = 0.22;
  const RADIUS = 18;
  const SHOVE = 0.50 * 2.6;
  const CARRY = 0.50 * 2.2;
  const FRICTION = 0.80;
  const REST = 0.0012;
  const GRAIN_SIZE = 1.3;
  const MAX_SCALE = 1.55;
  const MAX_PIXELS = 1900000;
  const DRIFT = 0.60;

  const SUN = (() => {
    const x = -0.60, y = -0.60, z = 0.53, l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  })();
  const AMBIENT = 0.58;
  const DIFFUSE = 1.14;
  const EXPOSURE = 1.05;
  const BEAMS = 0.70;
  const SHADOW_DIR = 0.70710678;
  const SHADOW_STEPS = 12;
  const SHADOW_REACH = 0.30;
  const PENUMBRA_NEAR = 16;
  const PENUMBRA_FAR = 68;
  const CONTACT = 15;
  const CONTACT_DARK = 0.44;

  const LEVELS = 32;
  const TONES = 34;
  const Z_SPAN = 2.75;
  // Lit light value that maps to u = 1. Flat sunlit sand lands near u = 0.88.
  const LIGHT_NORM = 1.42;

  // Sand colour for a grain z standard deviations from the mean at light
  // level u (0-1). Brightened from the measured values on the client's
  // request: higher floor and gain, and blue falling away more gently, so
  // sunlit sand reads light and golden rather than ochre. Spread stays
  // near-constant so shade keeps its texture.
  const sandRGB = (z, u) => {
    const luma = 40 + 175 * u + z * (12 + 24 * u);
    return [luma * (1.12 + 0.04 * u), luma * 0.96, luma * (0.84 - 0.16 * u)];
  };

  // Shell placements, as fractions of the hero. Mirrored by the .ph-tag rules.
  // Theme files have Shopify CDN addresses, so the section passes them in.
  const SHELLS = [
    // Kept outside the set: clear of its sides above 860px, below it on phones.
    { src: hero.dataset.shell1, x: 0.92, y: 0.74, size: 0.050, rot: 0.6 },
    { src: hero.dataset.shell2, x: 0.95, y: 0.90, size: 0.036, rot: -0.9 },
    { src: hero.dataset.shell3, x: 0.07, y: 0.82, size: 0.044, rot: 2.2 }
  ];

  // --- Colour lookup: 34 grain tones x 32 light levels ---------------
  const lut = new Uint32Array(TONES * LEVELS);
  (() => {
    const pack = (r, g, b) =>
      ((255 << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0;
    const rgbAt = sandRGB;
    for (let k = 0; k < TONES; k++) {
      const z = -Z_SPAN + (2 * Z_SPAN * k) / (TONES - 1);
      for (let l = 0; l < LEVELS; l++) {
        const u = l / (LEVELS - 1);
        let c = rgbAt(Math.min(z, 1.8), u);
        // Keep hue when a channel would clip; clipping red alone is what
        // turns bright sand yellow-green.
        const peak = Math.max(c[0], c[1], c[2]);
        if (peak > 255) c = c.map(v => v * 255 / peak);
        if (z > 1.8) {
          const t = 1 - Math.exp(-(z - 1.8) * 1.2);
          c = [c[0] + (255 - c[0]) * t, c[1] + (246 - c[1]) * t, c[2] + (226 - c[2]) * t];
        }
        lut[k * LEVELS + l] = pack(
          Math.max(0, Math.min(255, c[0])),
          Math.max(0, Math.min(255, c[1])),
          Math.max(0, Math.min(255, c[2]))
        );
      }
    }
  })();

  // --- Small maths ----------------------------------------------------
  let seed = 0x2f6b9e31;
  const rand = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  const gauss = () => {
    const u = rand() || 1e-9;
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * rand());
  };
  const toneOf = z => {
    let k = Math.round(((z + Z_SPAN) / (2 * Z_SPAN)) * (TONES - 1));
    if (k < 0) k = 0; else if (k > TONES - 1) k = TONES - 1;
    return k * LEVELS;
  };
  // 26% one-pixel, 52% two-pixel, 22% three-pixel
  const mixSize = () => { const r = rand(); return r < 0.26 ? 1 : r < 0.78 ? 2 : 3; };
  const smooth = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  const hash = (ix, iy) => {
    let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const vnoise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const fbm = (x, y, octaves) => {
    let sum = 0, amp = 0.5, freq = 1, norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += amp * vnoise(x * freq, y * freq);
      norm += amp; amp *= 0.5; freq *= 2.03;
    }
    return sum / norm;
  };

  // --- State ------------------------------------------------------------
  let cssW = 0, cssH = 0, scale = 1, W = 0, H = 0, LW = 0;
  let quality = 1;
  let light = null;            // Uint8Array, half width x half height, 0..31
  let looseImg = null, looseBuf = null;
  let seeded = false;
  let active = 0;

  // Set and screen boxes in CSS px, relative to the hero
  const set = { x: 0, y: 0, w: 0, h: 0, cx: 0, cy: 0, r: 0 };
  const screen = { x: 0, y: 0, w: 0, h: 0 };

  // Sized for the largest count once; only the first `grains` are live.
  const X = new Float32Array(MAX_GRAINS);
  const Y = new Float32Array(MAX_GRAINS);
  const VX = new Float32Array(MAX_GRAINS);
  const VY = new Float32Array(MAX_GRAINS);
  const T = new Uint16Array(MAX_GRAINS);   // tone row offset into lut
  const M = new Uint8Array(MAX_GRAINS);    // size class 1..3
  const S = new Uint8Array(MAX_GRAINS);    // footprint in render px at current scale

  const assets = { tv: null, shells: [] };

  // Signed distance to the set's rounded footprint, CSS px
  const sdfSet = (px, py) => {
    const qx = Math.abs(px - set.cx) - set.w / 2 + set.r;
    const qy = Math.abs(py - set.cy) - set.h / 2 + set.r;
    const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0;
    return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - set.r;
  };

  // --- Layout -------------------------------------------------------------
  function measure() {
    const hr = hero.getBoundingClientRect();
    const sr = setEl.getBoundingClientRect();
    const cr = screenEl.getBoundingClientRect();
    cssW = hr.width; cssH = hr.height;
    set.x = sr.left - hr.left; set.y = sr.top - hr.top; set.w = sr.width; set.h = sr.height;
    set.cx = set.x + set.w / 2; set.cy = set.y + set.h / 2; set.r = set.w * 0.08;
    screen.x = cr.left - hr.left; screen.y = cr.top - hr.top; screen.w = cr.width; screen.h = cr.height;
  }

  // --- Set-up in slices ----------------------------------------------------
  // Building the field takes a few hundred milliseconds, more on a phone. It
  // runs in slices of about 12ms so the page keeps painting, the loader can
  // count, and a newer layout (a resize mid-build) can take over. The old
  // canvases stay on screen until the new field is complete.
  const SLICE_MS = 12;
  const SUPERSEDED = {};
  let layoutGen = 0, sliceStart = 0, building = false, onLayoutProgress = null;
  const nextTask = () => new Promise(resolve => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => resolve();
    ch.port2.postMessage(0);
  });
  const sliceDue = () => performance.now() - sliceStart >= SLICE_MS;
  async function pace(gen, fraction) {
    if (onLayoutProgress) onLayoutProgress(fraction);
    await nextTask();
    if (gen !== layoutGen) throw SUPERSEDED;
    sliceStart = performance.now();
  }

  async function layout(keepGrains, progress) {
    const gen = ++layoutGen;
    building = true;
    onLayoutProgress = progress || null;
    sliceStart = performance.now();
    try {
      const oldW = W, oldH = H;
      measure();
      let s = Math.min(window.devicePixelRatio || 1, MAX_SCALE) * quality;
      if (cssW * cssH * s * s > MAX_PIXELS) s = Math.sqrt(MAX_PIXELS / (cssW * cssH));
      scale = s;
      W = Math.max(16, Math.round(cssW * s));
      H = Math.max(16, Math.round(cssH * s));
      LW = (W + 1) >> 1;

      await buildLight(gen);                 // progress 0 to 0.5
      const ground = await buildGround(gen); // 0.5 to 0.8

      const sizeTab = [0, 1, 1, 1].map((_, m) => Math.max(1, Math.min(3, Math.round(m * GRAIN_SIZE * s / 2.015))));
      if (keepGrains && seeded) {
        const fx = (W - 3) / (oldW - 3), fy = (H - 3) / (oldH - 3);
        for (let i = 0; i < grains; i++) {
          X[i] *= fx; Y[i] *= fy; VX[i] = 0; VY[i] = 0; S[i] = sizeTab[M[i]];
        }
      } else {
        grains = Math.round(Math.min(MAX_GRAINS, Math.max(MIN_GRAINS, GRAIN_DENSITY * cssW * cssH)));
        await seedGrains(gen);               // 0.8 to 1
        for (let i = 0; i < grains; i++) S[i] = sizeTab[M[i]];
      }

      // Commit: everything swaps at once.
      groundCanvas.width = looseCanvas.width = W;
      groundCanvas.height = looseCanvas.height = H;
      looseImg = lctx.createImageData(W, H);
      looseBuf = new Uint32Array(looseImg.data.buffer);
      commitGround(ground);
      active = 0;
      building = false;
      inkGlyphs();
      if (onLayoutProgress) onLayoutProgress(1);
      return true;
    } catch (e) {
      if (e === SUPERSEDED) return false;
      throw e;
    } finally {
      if (gen === layoutGen) building = false;
    }
  }

  // Light field: one pass per layout, quarter resolution, 32 levels.
  async function buildLight(gen) {
    const LH = (H + 1) >> 1;
    light = new Uint8Array(LW * LH);
    const step = 2 / scale;                       // CSS px per light cell
    const hW = LW + 2, hH = LH + 2;
    const height = new Float32Array(hW * hH);
    const maxDim = Math.max(cssW, cssH);

    // Height field in CSS px: dunes, wind ripples, sand banked on the set.
    for (let j = 0; j < hH; j++) {
      const py = (j - 1 + 0.5) * step;
      for (let i = 0; i < hW; i++) {
        const px = (i - 1 + 0.5) * step;
        const dune = fbm(px / 380 + 11.3, py / 380 + 4.1, 3);
        const warp = fbm(px / 140 + 3.7, py / 140 + 9.2, 2);
        const phase = (px * 0.30 + py * 0.95) / 17 + warp * 3.2;
        const ripple = Math.sin(6.2831853 * phase) + 0.3 * Math.sin(12.566371 * phase + 0.5);
        const patch = smooth(0.35, 0.72, fbm(px / 260 + 7.1, py / 260 + 1.9, 2));
        let d = sdfSet(px, py);
        if (d < 0) d = 0;
        height[j * hW + i] = 22 * dune + 0.75 * ripple * (0.25 + 0.75 * patch) + 9 * Math.exp(-d / 26);
      }
      if (sliceDue()) await pace(gen, 0.2 * j / hH);
    }

    const reach = SHADOW_REACH * maxDim;
    const sx0 = set.x - PENUMBRA_FAR, sy0 = set.y - PENUMBRA_FAR;
    const sx1 = set.x + set.w + reach + PENUMBRA_FAR, sy1 = set.y + set.h + reach + PENUMBRA_FAR;
    const [Lx, Ly, Lz] = SUN;
    const beamA = 6.2831853 / (0.85 * maxDim), beamB = 6.2831853 / (0.31 * maxDim);

    for (let j = 0; j < LH; j++) {
      const py = (j + 0.5) * step;
      for (let i = 0; i < LW; i++) {
        const px = (i + 0.5) * step;
        const hi = (j + 1) * hW + (i + 1);
        const hx = (height[hi + 1] - height[hi - 1]) / (2 * step);
        const hy = (height[hi + hW] - height[hi - hW]) / (2 * step);
        let lam = (-hx * Lx - hy * Ly + Lz) / Math.sqrt(hx * hx + hy * hy + 1);
        if (lam < 0) lam = 0;

        // Two soft diagonal sun beams at different scales
        const q = (px - py) * 0.70710678;
        const beam = 0.62 * (0.5 + 0.5 * Math.cos(q * beamA + 0.7)) +
                     0.38 * (0.5 + 0.5 * Math.cos(q * beamB + 2.1));
        const beamF = 1 + BEAMS * 0.42 * (beam - 0.5);

        const d = sdfSet(px, py);
        let occ = 0, ao = 1;
        if (d >= 0) {
          if (px > sx0 && px < sx1 && py > sy0 && py < sy1) {
            for (let k = 1; k <= SHADOW_STEPS; k++) {
              const f = k / SHADOW_STEPS, t = reach * f;
              const sd = sdfSet(px - SHADOW_DIR * t, py - SHADOW_DIR * t);
              const o = 0.5 - sd / (PENUMBRA_NEAR + (PENUMBRA_FAR - PENUMBRA_NEAR) * f);
              if (o > occ) { occ = o; if (occ >= 1) { occ = 1; break; } }
            }
            occ = occ * occ * (3 - 2 * occ);
          }
          if (d < CONTACT) ao = CONTACT_DARK + (1 - CONTACT_DARK) * smooth(0, CONTACT, d);
        }

        const lit = (AMBIENT + DIFFUSE * lam * beamF * (1 - occ)) * ao * EXPOSURE;
        let u = lit / LIGHT_NORM;
        if (u > 1) u = 1;
        light[j * LW + i] = Math.round(u * (LEVELS - 1));
      }
      if (sliceDue()) await pace(gen, 0.2 + 0.3 * j / LH);
    }
  }

  // Give each header glyph the ink that reads on the sand under it: tomb
  // where it holds 4.5:1, otherwise whichever of tomb and limestone is
  // stronger. The sun is fixed, so this only changes with layout.
  const linear = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const luminance = (r, g, b) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  const TOMB_L = luminance(0x24, 0x19, 0x13);
  const LIMESTONE_L = luminance(0xF4, 0xEE, 0xE4);

  function inkGlyphs() {
    if (building || !light || header.classList.contains('is-bar')) return;
    const hr = hero.getBoundingClientRect();
    const LH = light.length / LW;
    document.querySelectorAll('.glyph').forEach(el => {
      const r = el.getBoundingClientRect();
      if (!r.width) return;
      const i0 = Math.max(0, Math.floor((r.left - hr.left) * scale / 2));
      const i1 = Math.min(LW - 1, Math.ceil((r.right - hr.left) * scale / 2));
      const j0 = Math.max(0, Math.floor((r.top - hr.top) * scale / 2));
      const j1 = Math.min(LH - 1, Math.ceil((r.bottom - hr.top) * scale / 2));
      let sum = 0, n = 0;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { sum += light[j * LW + i]; n++; }
      if (!n) return;
      const u = sum / n / (LEVELS - 1);
      const sand = luminance(...sandRGB(0, u).map(c => Math.min(255, c)));
      const onTomb = (sand + 0.05) / (TOMB_L + 0.05);
      const onLimestone = (LIMESTONE_L + 0.05) / (sand + 0.05);
      el.style.setProperty('--glyph-ink',
        onTomb >= 4.5 || onTomb >= onLimestone ? 'var(--tomb)' : 'var(--limestone)');
    });
  }
  MahtRa.onGlyphMode = () => { if (light) inkGlyphs(); };

  // Ground: base sand, then the packed bed baked in once. Built off-screen;
  // commitGround() puts it on the canvas and draws the set over it.
  async function buildGround(gen) {
    const img = gctx.createImageData(W, H);
    const buf = new Uint32Array(img.data.buffer);

    // The ground is generated, not photographed (the client kept this over
    // images/sand-field.jpg). Gaps between packed grains read as darker sand.
    for (let y = 0; y < H; y++) {
      const lrow = (y >> 1) * LW, row = y * W;
      for (let x = 0; x < W; x++) {
        const lv = light[lrow + (x >> 1)];
        const tone = (4 + ((rand() * 10) | 0)) * LEVELS;
        buf[row + x] = lut[tone + (lv > 4 ? lv - 4 : 0)];
      }
      if (sliceDue()) await pace(gen, 0.5 + 0.12 * y / H);
    }

    // Packed bed. Never moves; it is what the loose layer reveals.
    const bed = Math.round(BED_DENSITY * W * H);
    const inv = 1 / scale;
    const sizeTab = [0, 1, 2, 3].map(m => Math.max(1, Math.min(3, Math.round(m * GRAIN_SIZE * scale / 2.015))));
    for (let n = 0; n < bed; n++) {
      if ((n & 8191) === 0 && sliceDue()) await pace(gen, 0.62 + 0.18 * n / bed);
      const x = (rand() * (W - 3)) | 0, y = (rand() * (H - 3)) | 0;
      if (sdfSet(x * inv, y * inv) < 0) continue;
      const lv = light[(y >> 1) * LW + (x >> 1)];
      const c = lut[toneOf(gauss()) + (lv > 2 ? lv - 2 : 0)];
      const s = sizeTab[mixSize()];
      let p = y * W + x;
      buf[p] = c;
      if (s > 1) {
        buf[p + 1] = c; p += W; buf[p] = c; buf[p + 1] = c;
        if (s > 2) { buf[p + 2] = c; buf[p - W + 2] = c; p += W; buf[p] = c; buf[p + 1] = c; buf[p + 2] = c; }
      }
    }
    return img;
  }

  function commitGround(img) {
    gctx.putImageData(img, 0, 0);
    gctx.save();
    gctx.scale(scale, scale);
    drawShells(gctx);
    drawSet(gctx);
    gctx.restore();
  }

  // Redraw only the ground, when a photographed asset arrives after load.
  async function redrawGround() {
    const gen = layoutGen;
    try { commitGround(await buildGround(gen)); }
    catch (e) { if (e !== SUPERSEDED) throw e; }
  }

  const roundRect = (ctx, x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  // The buried set, top-down: almost all screen, held in a thin sandstone
  // bezel. Drawn fresh in CSS px; replaced by assets/tv-topdown.png when
  // that file exists.
  function drawSet(ctx) {
    const { x, y, w, h, r } = set;
    const sc = screen;
    const gr = w * 0.058;               // CRT glass corner
    const local = (seed0 => () => {     // fixed wear pattern per layout
      seed0 ^= seed0 << 13; seed0 ^= seed0 >>> 17; seed0 ^= seed0 << 5;
      return (seed0 >>> 0) / 4294967296;
    })(0x51ed270b);

    if (assets.tv) {
      ctx.drawImage(assets.tv, x, y, w, h);
    } else {
      // Bezel: sandstone, lit from the upper left
      let g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, '#d3a078');
      g.addColorStop(0.5, '#b9835c');
      g.addColorStop(1, '#94633f');
      ctx.fillStyle = g;
      roundRect(ctx, x, y, w, h, r);
      ctx.fill();

      // Fine wear so the bezel reads as a weathered object, not a flat shape
      ctx.save();
      roundRect(ctx, x, y, w, h, r);
      ctx.clip();
      for (let i = 0; i < w * 2.2; i++) {
        ctx.fillStyle = local() < 0.55 ? 'rgba(255,238,214,0.10)' : 'rgba(70,40,20,0.10)';
        ctx.fillRect(x + local() * w, y + local() * h, 0.6 + local() * 1.4, 0.6 + local() * 0.8);
      }
      ctx.restore();

      // Rounded outer edge: highlight upper-left, shade lower-right
      const bw = w * 0.010;
      g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, 'rgba(255,240,218,0.55)');
      g.addColorStop(0.42, 'rgba(255,240,218,0)');
      g.addColorStop(0.58, 'rgba(60,32,14,0)');
      g.addColorStop(1, 'rgba(60,32,14,0.50)');
      ctx.strokeStyle = g;
      ctx.lineWidth = bw;
      roundRect(ctx, x + bw / 2, y + bw / 2, w - bw, h - bw, r - bw / 2);
      ctx.stroke();

      // Groove where the glass meets the bezel
      const lip = w * 0.007;
      ctx.strokeStyle = 'rgba(64,36,18,0.55)';
      ctx.lineWidth = lip;
      roundRect(ctx, sc.x - lip / 2, sc.y - lip / 2, sc.w + lip, sc.h + lip, gr + lip / 2);
      ctx.stroke();
    }

    // Cut the screen out so the film shows through, then lay glass over it.
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    roundRect(ctx, sc.x, sc.y, sc.w, sc.h, gr);
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRect(ctx, sc.x, sc.y, sc.w, sc.h, gr);
    ctx.clip();
    // CRT bulge: corners fall away from the light
    let g = ctx.createRadialGradient(
      sc.x + sc.w / 2, sc.y + sc.h / 2, Math.min(sc.w, sc.h) * 0.34,
      sc.x + sc.w / 2, sc.y + sc.h / 2, Math.hypot(sc.w, sc.h) * 0.56
    );
    g.addColorStop(0, 'rgba(10,6,4,0)');
    g.addColorStop(1, 'rgba(10,6,4,0.50)');
    ctx.fillStyle = g;
    ctx.fillRect(sc.x, sc.y, sc.w, sc.h);
    // Reflection of the sky on curved glass, upper left
    g = ctx.createLinearGradient(sc.x, sc.y, sc.x + sc.w * 0.6, sc.y + sc.h * 0.8);
    g.addColorStop(0, 'rgba(255,248,236,0.14)');
    g.addColorStop(0.42, 'rgba(255,248,236,0.04)');
    g.addColorStop(0.43, 'rgba(255,248,236,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sc.x, sc.y, sc.w, sc.h);
    // Recess: the glass sits below the bezel, so its upper-left inner edge is in shade
    g = ctx.createLinearGradient(sc.x, sc.y, sc.x + sc.w, sc.y + sc.h);
    g.addColorStop(0, 'rgba(0,0,0,0.45)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.12)');
    g.addColorStop(1, 'rgba(255,240,220,0.10)');
    ctx.strokeStyle = g;
    ctx.lineWidth = w * 0.010;
    roundRect(ctx, sc.x, sc.y, sc.w, sc.h, gr);
    ctx.stroke();
    ctx.restore();
  }

  function drawShells(ctx) {
    const maxDim = Math.max(cssW, cssH);
    for (const sh of SHELLS) {
      const img = assets.shells[SHELLS.indexOf(sh)];
      if (!img) continue;
      const size = sh.size * maxDim;
      const cx = sh.x * cssW, cy = sh.y * cssH;
      const g = ctx.createRadialGradient(cx + size * 0.12, cy + size * 0.12, size * 0.2, cx + size * 0.12, cy + size * 0.12, size * 0.62);
      g.addColorStop(0, 'rgba(40,24,10,0.35)');
      g.addColorStop(1, 'rgba(40,24,10,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - size, cy - size, size * 2, size * 2);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sh.rot);
      ctx.drawImage(img, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }

  // Loose grains: none on the set at load, apart from the drift banked
  // along its lower edges.
  async function seedGrains(gen) {
    const inv = 1 / scale;
    // The bezel is thin, so the drift is kept low: a bank along the foot
    // that only just reaches the glass, not a veil over the film.
    const band = 0.035 * set.h;
    let i = 0;
    let tries = 0;
    while (i < grains) {
      if ((++tries & 16383) === 0 && sliceDue()) await pace(gen, 0.8 + 0.2 * i / grains);
      const x = rand() * (W - 3), y = rand() * (H - 3);
      const d = sdfSet(x * inv, y * inv);
      if (d < 0) {
        const lower = smooth(0.78, 0.98, (y * inv - set.y) / set.h);
        if (rand() >= DRIFT * Math.exp(d / band) * lower) continue;
      }
      X[i] = x; Y[i] = y; VX[i] = 0; VY[i] = 0;
      T[i] = toneOf(gauss());
      M[i] = mixSize();
      i++;
    }
    seeded = true;
  }

  // --- Simulation + draw, one pass over every grain ---------------------
  const pointer = { inside: false, tx: 0, ty: 0, x: 0, y: 0, px: 0, py: 0 };

  function step(force, draw) {
    const ax = pointer.px, ay = pointer.py, bx = pointer.x, by = pointer.y;
    const mx = bx - ax, my = by - ay;
    const seg2 = mx * mx + my * my;
    const R = RADIUS * scale, R2 = R * R;
    const x0 = Math.min(ax, bx) - R, x1 = Math.max(ax, bx) + R;
    const y0 = Math.min(ay, by) - R, y1 = Math.max(ay, by) + R;
    const shove = SHOVE * scale;
    const rest = REST * scale * scale;
    const maxX = W - 3, maxY = H - 3;
    const buf = looseBuf, lt = light, lw = LW, w = W, n = grains;

    if (draw) buf.fill(0);
    let moving = 0;

    for (let i = 0; i < n; i++) {
      let x = X[i], y = Y[i], vx = VX[i], vy = VY[i];

      if (force && x > x0 && x < x1 && y > y0 && y < y1) {
        let t = seg2 > 0 ? ((x - ax) * mx + (y - ay) * my) / seg2 : 0;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const dx = x - (ax + mx * t), dy = y - (ay + my * t);
        const d2 = dx * dx + dy * dy;
        if (d2 < R2) {
          const d = Math.sqrt(d2) || 1e-3;
          const f = 1 - d / R;
          vx += (dx / d) * f * shove + mx * f * CARRY;
          vy += (dy / d) * f * shove + my * f * CARRY;
        }
      }

      if (vx !== 0 || vy !== 0) {
        x += vx; y += vy;
        if (x < 0) { x = 0; vx = -vx * 0.3; } else if (x > maxX) { x = maxX; vx = -vx * 0.3; }
        if (y < 0) { y = 0; vy = -vy * 0.3; } else if (y > maxY) { y = maxY; vy = -vy * 0.3; }
        vx *= FRICTION; vy *= FRICTION;
        if (vx * vx + vy * vy < rest) { vx = 0; vy = 0; } else moving++;
        X[i] = x; Y[i] = y; VX[i] = vx; VY[i] = vy;
      }

      if (!draw) continue;
      const xi = x | 0, yi = y | 0;
      const c = lut[T[i] + lt[(yi >> 1) * lw + (xi >> 1)]];
      let p = yi * w + xi;
      buf[p] = c;
      const s = S[i];
      if (s > 1) {
        buf[p + 1] = c; p += w; buf[p] = c; buf[p + 1] = c;
        if (s > 2) { buf[p + 2] = c; buf[p - w + 2] = c; p += w; buf[p] = c; buf[p + 1] = c; buf[p + 2] = c; }
      }
    }

    active = moving;
    if (draw) lctx.putImageData(looseImg, 0, 0);
  }

  // --- Loop ----------------------------------------------------------------
  let running = false, rafId = 0, lastStep = 0, heroVisible = true;
  let cost = 0, heavy = 0;

  function frame(now) {
    if (!heroVisible || building) { running = false; return; }
    // Step at most 60 times a second so 120Hz screens do not run fast.
    if (now - lastStep < 13) { rafId = requestAnimationFrame(frame); return; }
    lastStep = now;

    let moved = false;
    if (pointer.inside) {
      pointer.px = pointer.x; pointer.py = pointer.y;
      pointer.x += (pointer.tx - pointer.x) * LAG;
      pointer.y += (pointer.ty - pointer.y) * LAG;
      moved = Math.abs(pointer.x - pointer.px) + Math.abs(pointer.y - pointer.py) > 0.02;
    }

    if (moved || active > 0) {
      const t0 = performance.now();
      step(moved, true);
      // Below ~50fps, lower the render scale; never the grain count.
      cost = cost * 0.9 + (performance.now() - t0) * 0.1;
      heavy = cost > 15 ? heavy + 1 : 0;
      if (heavy > 45 && quality > 0.6) {
        quality *= 0.85; heavy = 0; cost = 0;
        running = false;
        layout(true).then(done => { if (done) step(false, true); });
        return;
      }
    }

    if (moved || active > 0) rafId = requestAnimationFrame(frame);
    else running = false;
  }

  function wake() {
    if (running || !heroVisible || reduced || building) return;
    running = true;
    rafId = requestAnimationFrame(frame);
  }

  function toCanvas(e) {
    const r = looseCanvas.getBoundingClientRect();
    pointer.tx = (e.clientX - r.left) * (W / r.width);
    pointer.ty = (e.clientY - r.top) * (H / r.height);
  }
  function snap() {
    pointer.x = pointer.px = pointer.tx;
    pointer.y = pointer.py = pointer.ty;
  }

  // --- Reduced motion: one settled frame, then nothing ------------------------
  function settledFrame() {
    const ax = W * 0.07, ay = H * 0.58, bx = W * 0.30, by = H * 0.95;
    pointer.x = ax; pointer.y = ay;
    for (let k = 1; k <= 80; k++) {
      pointer.px = pointer.x; pointer.py = pointer.y;
      pointer.x = ax + (bx - ax) * k / 80;
      pointer.y = ay + (by - ay) * k / 80;
      step(true, false);
    }
    for (let k = 0; k < 120 && active > 0; k++) step(false, false);
    step(false, true);
  }

  // --- Film ----------------------------------------------------------------
  // The visitor's own pause wins over everything else, including the
  // hero coming back into view. Reduced motion starts paused.
  const filmButton = hero.querySelector('.glyph--film');
  const soundButton = hero.querySelector('.glyph--sound');
  // Labels come from the theme's locale file, through data attributes.
  const LABEL = {
    pause: filmButton.dataset.pause, play: filmButton.dataset.play,
    soundOn: soundButton.dataset.on, soundOff: soundButton.dataset.off
  };
  let filmHeld = reduced;

  // Sound. The film asks to play with sound. Most browsers refuse sound
  // until the visitor has interacted with the site, so a refusal falls back
  // to muted playback and the Sound on control does the rest; a click is the
  // gesture browsers need. A visitor's choice holds for the rest of the visit.
  let wantSound = true;
  try { if (window.sessionStorage.getItem('mahtra-sound') === 'off') wantSound = false; } catch (e) { /* storage blocked */ }
  const showControls = () => {
    filmButton.textContent = filmHeld ? LABEL.play : LABEL.pause;
    soundButton.textContent = video.muted ? LABEL.soundOn : LABEL.soundOff;
  };
  video.addEventListener('volumechange', showControls);

  function playFilm() {
    if (filmHeld || !heroVisible) return;
    video.muted = !wantSound;
    const p = video.play();
    if (p && p.catch) p.catch(() => {
      if (video.muted) return;
      // Sound refused: play muted, and stop asking until the visitor does.
      wantSound = false;
      video.muted = true;
      video.play().catch(() => {});
    });
    showControls();
  }

  filmButton.hidden = false;
  soundButton.hidden = false;
  showControls();
  soundButton.addEventListener('click', () => {
    wantSound = video.muted;          // the click is the gesture that allows sound
    video.muted = !wantSound;
    try { window.sessionStorage.setItem('mahtra-sound', wantSound ? 'on' : 'off'); } catch (e) { /* storage blocked */ }
    if (wantSound && !filmHeld && video.paused) playFilm();
    showControls();
  });
  // Loader: the film counts as ready at its first frame, or straight away
  // when it is held on its poster.
  video.addEventListener('loadeddata', () => MahtRa.loaderReport('film', 1), { once: true });
  if (filmHeld) MahtRa.loaderReport('film', 1);
  filmButton.addEventListener('click', () => {
    filmHeld = !filmHeld;
    if (filmHeld) video.pause(); else playFilm();
    showControls();
  });

  // --- Assets that may not exist yet --------------------------------------
  // Missing files are labelled with their filename, but only when the URL
  // carries ?labels, so review links stay clean. Agreed with the client.
  const showLabels = new URLSearchParams(window.location.search).has('labels');
  function tryImage(src) {
    return new Promise(resolve => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => {
        const tag = Array.from(hero.querySelectorAll('[data-asset]')).find(t => t.dataset.asset === src);
        if (tag && showLabels) tag.hidden = false;
        resolve(null);
      };
      img.src = src;
    });
  }

  // --- Boot ------------------------------------------------------------------
  hero.classList.add('is-live');
  layout(false, f => MahtRa.loaderReport('sand', f)).then(done => {
    if (!done) return;
    if (reduced) settledFrame(); else step(false, true);
    MahtRa.loaderReport('sand', 1);

    Promise.all([
      tryImage(hero.dataset.tv),
      ...SHELLS.map(sh => tryImage(sh.src))
    ]).then(([tv, ...shells]) => {
      if (!tv && !shells.some(Boolean)) return;
      assets.tv = tv; assets.shells = shells;
      redrawGround();
    });
  });

  if (!reduced) {
    looseCanvas.addEventListener('pointerdown', e => {
      toCanvas(e); snap(); pointer.inside = true; wake();
    });
    looseCanvas.addEventListener('pointermove', e => {
      toCanvas(e);
      if (!pointer.inside) { snap(); pointer.inside = true; }
      wake();
    });
    const leave = () => { pointer.inside = false; };
    looseCanvas.addEventListener('pointerleave', leave);
    looseCanvas.addEventListener('pointercancel', leave);
  }

  // 2. Hero handoff: pause the loop when under 10% of the hero is visible.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      const e = entries[entries.length - 1];
      const vis = e.isIntersecting && e.intersectionRatio >= 0.1;
      if (vis === heroVisible) return;
      heroVisible = vis;
      if (vis) { wake(); playFilm(); }
      else { cancelAnimationFrame(rafId); running = false; video.pause(); }
    }, { threshold: [0, 0.1] }).observe(sentinel);
  }
  playFilm();

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const r = hero.getBoundingClientRect();
      if (Math.abs(r.width - cssW) < 1 && Math.abs(r.height - cssH) < 1) return;
      layout(false).then(done => {
        if (!done) return;
        if (reduced) settledFrame(); else step(false, true);
      });
    }, 200);
  });
})();
