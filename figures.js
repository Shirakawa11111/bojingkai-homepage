/*
 * Small interactive figures for the research section.
 *
 * The tilt series shows recorded images (built by tools/build_figure_assets.py),
 * the shot-noise figure adds simulated noise to one recorded image, and the
 * other two are computed in the browser from simple physical models. The page
 * says which is which beside them. While on screen, each figure loops slowly back and forth
 * through one parameter, like a slowed-down clip. Hovering, dragging on a touch
 * screen or the arrow keys hand control to the reader, and the loop picks up
 * again from there afterwards. The "Pause the figures" button stops every loop;
 * a reduced-motion setting starts them paused.
 */
(function () {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const UI_FONT = '"IBM Plex Sans", "Helvetica Neue", Helvetica, Arial, sans-serif';

  const rootStyle = getComputedStyle(document.documentElement);
  const token = (name, fallback) => rootStyle.getPropertyValue(name).trim() || fallback;
  const C = {
    ink: token('--ink', '#15202a'),
    ink3: token('--ink-3', '#66727c'),
    surface: token('--surface', '#ffffff'),
    series1: token('--series-1', '#2a78d6'),
    series2: token('--series-2', '#eb6834'),
    axis: token('--axis', '#b3bec7')
  };

  /* ---------- helpers ---------- */

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mix(a, b, t) {
    return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));
  }

  // Small seeded generator, so the simulated noise is the same on every visit.
  function mulberry32(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Displacement field of an edge dislocation in an isotropic elastic medium
  // (Hirth & Lothe, Theory of Dislocations), in units of the Burgers vector.
  // b points along +x, the line runs along z, the core sits at the origin.
  function edgeDisplacement(dx, dy, nu) {
    const r2 = dx * dx + dy * dy;
    const k = 1 / (2 * Math.PI);
    return [
      k * (Math.atan2(dy, dx) + (dx * dy) / (2 * (1 - nu) * r2)),
      -k * (((1 - 2 * nu) / (4 * (1 - nu))) * Math.log(r2) + (dx * dx - dy * dy) / (4 * (1 - nu) * r2))
    ];
  }

  /* ---------- 3D observation: a recorded tilt series ---------- */

  // Strong-beam bright-field STEM images of the same dislocations in
  // single-crystal Mo, one every 2 degrees of specimen tilt (Zhao et al. 2025;
  // see tools/build_figure_assets.py). As the specimen tilts, each part of a
  // line shifts by an amount set by its depth, which is what stereo
  // reconstruction measures. Frames are shown as recorded, never blended.
  function recordedTilt() {
    const data = window.FIGURE_DATA.tilt;
    const count = data.angles.length;
    const FPS = 3; // frames shown per second while looping
    const HOLD = 1; // seconds to pause at each end of the series
    const sheet = new Image();
    const ready = new Promise((resolve) => {
      sheet.onload = resolve;
      sheet.onerror = resolve;
    });
    sheet.src = data.src;
    const index = (v) => Math.round(v * (count - 1));

    return {
      // Constant speed, one recorded frame after another, with a pause at each end
      wave: 'triangle',
      hold: HOLD,
      period: 2 * ((count - 1) / FPS + HOLD),
      ready: ready,
      key: index,
      readout(v) {
        const a = data.angles[index(v)];
        return (a > 0 ? '+' : a < 0 ? '−' : '') + Math.abs(a) + '°';
      },
      draw(ctx, W, H, v) {
        if (!sheet.naturalWidth) {
          ctx.fillStyle = '#c4ccd2';
          ctx.fillRect(0, 0, W, H);
          return;
        }
        const i = index(v);
        const fw = data.frameWidth;
        const fh = data.frameHeight;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(sheet, (i % data.cols) * fw, Math.floor(i / data.cols) * fh, fw, fh, 0, 0, W, H);
      }
    };
  }

  /* ---------- Denoising: shot noise and frame averaging ---------- */

  // Simulated shot noise on a recorded image. The 0-degree frame of the same Mo
  // series, averaged down and scaled so its background is 1, stands in for the
  // clean signal. Electron counts per pixel are Poisson-distributed: the
  // background signal-to-noise ratio of one frame is sqrt(n), and averaging N
  // aligned frames raises it to sqrt(N n). The sum of N Poisson frames is
  // itself Poisson with N times the mean, which is how the averages are drawn.
  function shotNoise() {
    const data = window.FIGURE_DATA.noise;
    const GW = data.width;
    const GH = data.height;
    const DOSE = 2; // mean electrons per pixel per frame on the background
    const FRAMES = [1, 2, 4, 8, 16, 32, 64];
    const WHITE = data.white; // intensity, relative to the background, that maps to white

    const bytes = atob(data.pixels);
    const clean = new Float32Array(GW * GH);
    for (let i = 0; i < clean.length; i++) clean[i] = (bytes.charCodeAt(i) / 255) * WHITE;

    function poisson(lambda, rnd) {
      if (lambda < 40) {
        const limit = Math.exp(-lambda);
        let k = 0;
        let p = 1;
        do {
          k++;
          p *= rnd();
        } while (p > limit);
        return k - 1;
      }
      // Normal approximation for large means
      const g = Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
      return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * g));
    }

    const layers = [];
    function layer(i) {
      if (layers[i]) return layers[i];
      const N = FRAMES[i];
      const rnd = mulberry32(977 + i);
      const canvas = document.createElement('canvas');
      canvas.width = GW;
      canvas.height = GH;
      const c = canvas.getContext('2d');
      const img = c.createImageData(GW, GH);
      for (let p = 0; p < GW * GH; p++) {
        const value = poisson(N * DOSE * clean[p], rnd) / (N * DOSE);
        const g = Math.round(clamp(value / WHITE, 0, 1) * 255);
        img.data[4 * p] = g;
        img.data[4 * p + 1] = g;
        img.data[4 * p + 2] = g;
        img.data[4 * p + 3] = 255;
      }
      c.putImageData(img, 0, 0);
      layers[i] = canvas;
      return canvas;
    }

    const index = (v) => Math.round(v * (FRAMES.length - 1));

    return {
      period: 10,
      key: index,
      readout(v) {
        const N = FRAMES[index(v)];
        return N === 1 ? '1 frame' : N + ' frames';
      },
      draw(ctx, W, H, v) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(layer(index(v)), 0, 0, W, H);
      }
    };
  }

  /* ---------- Defect design: a dislocation in graphene, two descriptions ---------- */

  // Atom positions follow the elastic displacement field of an edge
  // dislocation and are then relaxed with harmonic bond and angle springs, for
  // display only. The density field is a sum of Gaussians, one per atom: the
  // kind of description a phase-field-crystal model works with.
  function grapheneDensity() {
    const S3 = Math.sqrt(3);
    const BOND = 1 / S3; // C-C bond length, in units of the lattice constant (0.246 nm)
    const NU = 0.165; // in-plane Poisson's ratio of graphene (approximate)
    // Core inside a zigzag chain (glide position): every atom stays three-fold
    // coordinated and the core becomes a pentagon-heptagon pair.
    const CORE = [0.25, 1 / (4 * S3)];
    const HALF_W = 6;
    const HALF_H = 4.5;
    const SIGMA = 0.3 * BOND;

    const atoms = [];
    for (let m = -30; m <= 30; m++) {
      for (let n = -40; n <= 40; n++) {
        const ax = n + m / 2;
        const ay = (m * S3) / 2;
        [[ax, ay], [ax + 0.5, ay + 1 / (2 * S3)]].forEach((p) => {
          if (Math.abs(p[0]) > HALF_W + 2 || Math.abs(p[1]) > HALF_H + 2) return;
          const u = edgeDisplacement(p[0] - CORE[0], p[1] - CORE[1], NU);
          atoms.push([p[0] + u[0], p[1] + u[1]]);
        });
      }
    }
    const count = atoms.length;
    const bonds = atoms.map(() => []);
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        if (Math.hypot(atoms[i][0] - atoms[j][0], atoms[i][1] - atoms[j][1]) < 0.75) {
          bonds[i].push(j);
          bonds[j].push(i);
        }
      }
    }

    // Relax the core with harmonic bond and angle springs.
    const fixed = atoms.map((p, i) => bonds[i].length < 3 || Math.hypot(p[0] - CORE[0], p[1] - CORE[1]) > 4.5);
    // 250 steps is converged to within about 0.02 lattice constants of a long
    // run, well under a pixel at this size.
    for (let it = 0; it < 250; it++) {
      const g = atoms.map(() => [0, 0]);
      for (let i = 0; i < count; i++) {
        const nb = bonds[i];
        for (let q = 0; q < nb.length; q++) {
          const j = nb[q];
          if (j < i) continue;
          const dx = atoms[j][0] - atoms[i][0];
          const dy = atoms[j][1] - atoms[i][1];
          const d = Math.hypot(dx, dy);
          const f = (d - BOND) / d;
          g[i][0] -= f * dx;
          g[i][1] -= f * dy;
          g[j][0] += f * dx;
          g[j][1] += f * dy;
        }
        for (let p = 0; p < nb.length; p++) {
          for (let q = p + 1; q < nb.length; q++) {
            const j = nb[p];
            const k = nb[q];
            const ux = atoms[j][0] - atoms[i][0];
            const uy = atoms[j][1] - atoms[i][1];
            const vx = atoms[k][0] - atoms[i][0];
            const vy = atoms[k][1] - atoms[i][1];
            const lu = Math.hypot(ux, uy);
            const lv = Math.hypot(vx, vy);
            const c = (ux * vx + uy * vy) / (lu * lv);
            const pre = 0.5 * (c + 0.5); // energy 0.25 (cos - cos 120deg)^2
            const dux = vx / (lu * lv) - (c * ux) / (lu * lu);
            const duy = vy / (lu * lv) - (c * uy) / (lu * lu);
            const dvx = ux / (lu * lv) - (c * vx) / (lv * lv);
            const dvy = uy / (lu * lv) - (c * vy) / (lv * lv);
            g[j][0] += pre * dux;
            g[j][1] += pre * duy;
            g[k][0] += pre * dvx;
            g[k][1] += pre * dvy;
            g[i][0] -= pre * (dux + dvx);
            g[i][1] -= pre * (duy + dvy);
          }
        }
      }
      for (let i = 0; i < count; i++) {
        if (fixed[i]) continue;
        atoms[i][0] -= 0.05 * g[i][0];
        atoms[i][1] -= 0.05 * g[i][1];
      }
    }

    // Trace the rings of the bond network and keep the pentagon and heptagon at the core.
    const ordered = bonds.map((list, i) => list.slice().sort((p, q) =>
      Math.atan2(atoms[p][1] - atoms[i][1], atoms[p][0] - atoms[i][0]) -
      Math.atan2(atoms[q][1] - atoms[i][1], atoms[q][0] - atoms[i][0])));
    const seen = new Set();
    const defectRings = [];
    for (let i = 0; i < count; i++) {
      ordered[i].forEach((j) => {
        if (seen.has(i + '>' + j)) return;
        const ring = [];
        let from = i;
        let to = j;
        let guard = 0;
        while (!seen.has(from + '>' + to) && guard++ < 12) {
          seen.add(from + '>' + to);
          ring.push(from);
          const list = ordered[to];
          const next = list[(list.indexOf(from) - 1 + list.length) % list.length];
          from = to;
          to = next;
        }
        if (guard > 12 || (ring.length !== 5 && ring.length !== 7)) return;
        const cx = ring.reduce((s, k) => s + atoms[k][0], 0) / ring.length;
        const cy = ring.reduce((s, k) => s + atoms[k][1], 0) / ring.length;
        if (Math.hypot(cx - CORE[0], cy - CORE[1]) < 2) defectRings.push({ ring: ring, cx: cx, cy: cy });
      });
    }

    const stops = ['#ffffff', '#cde2fb', '#86b6ef', '#2a78d6', '#0d366b'].map(hexToRgb);
    const stopAt = [0, 0.22, 0.48, 0.76, 1];
    function densityColor(v) {
      v = clamp(v, 0, 1);
      let i = 0;
      while (i < stopAt.length - 2 && v > stopAt[i + 1]) i++;
      return mix(stops[i], stops[i + 1], (v - stopAt[i]) / (stopAt[i + 1] - stopAt[i]));
    }

    let atomLayer = null;
    let densityLayer = null;

    function layers(W, H, dpr) {
      const scale = Math.max(W / (2 * HALF_W), H / (2 * HALF_H));
      const toX = (x) => W / 2 + (x - CORE[0]) * scale;
      const toY = (y) => H / 2 - (y - CORE[1]) * scale;
      const PW = Math.round(W * dpr);
      const PH = Math.round(H * dpr);

      // Atoms and bonds
      atomLayer = document.createElement('canvas');
      atomLayer.width = PW;
      atomLayer.height = PH;
      const a = atomLayer.getContext('2d');
      a.setTransform(dpr, 0, 0, dpr, 0, 0);
      a.fillStyle = C.surface;
      a.fillRect(0, 0, W, H);
      defectRings.forEach((d) => {
        a.beginPath();
        d.ring.forEach((k, i) => {
          if (i === 0) a.moveTo(toX(atoms[k][0]), toY(atoms[k][1]));
          else a.lineTo(toX(atoms[k][0]), toY(atoms[k][1]));
        });
        a.closePath();
        a.fillStyle = 'rgba(164, 82, 31, 0.28)';
        a.fill();
      });
      a.strokeStyle = C.ink3;
      a.lineWidth = Math.max(1, scale * 0.035);
      a.beginPath();
      for (let i = 0; i < count; i++) {
        bonds[i].forEach((j) => {
          if (j < i) return;
          a.moveTo(toX(atoms[i][0]), toY(atoms[i][1]));
          a.lineTo(toX(atoms[j][0]), toY(atoms[j][1]));
        });
      }
      a.stroke();
      a.fillStyle = C.ink;
      const r = Math.max(1.5, scale * 0.085);
      a.beginPath();
      atoms.forEach((p) => {
        const x = toX(p[0]);
        const y = toY(p[1]);
        a.moveTo(x + r, y);
        a.arc(x, y, r, 0, 2 * Math.PI);
      });
      a.fill();
      if (scale > 24) {
        a.font = '600 ' + Math.round(clamp(scale * 0.34, 10, 13)) + 'px ' + UI_FONT;
        a.fillStyle = '#7f3d14';
        a.textAlign = 'center';
        a.textBaseline = 'middle';
        defectRings.forEach((d) => a.fillText(String(d.ring.length), toX(d.cx), toY(d.cy) + 0.5));
      }

      // Density field, one Gaussian per atom, at device-pixel resolution
      const field = new Float32Array(PW * PH);
      const sigma = SIGMA * scale * dpr;
      const reach = Math.ceil(3 * sigma);
      atoms.forEach((p) => {
        const cx = toX(p[0]) * dpr;
        const cy = toY(p[1]) * dpr;
        if (cx < -reach || cx > PW + reach || cy < -reach || cy > PH + reach) return;
        const x0 = Math.max(0, Math.floor(cx - reach));
        const x1 = Math.min(PW - 1, Math.ceil(cx + reach));
        const y0 = Math.max(0, Math.floor(cy - reach));
        const y1 = Math.min(PH - 1, Math.ceil(cy + reach));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const dx = x + 0.5 - cx;
            const dy = y + 0.5 - cy;
            field[y * PW + x] += Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
          }
        }
      });
      densityLayer = document.createElement('canvas');
      densityLayer.width = PW;
      densityLayer.height = PH;
      const d = densityLayer.getContext('2d');
      const img = d.createImageData(PW, PH);
      for (let i = 0; i < PW * PH; i++) {
        const col = densityColor(field[i]);
        img.data[4 * i] = col[0];
        img.data[4 * i + 1] = col[1];
        img.data[4 * i + 2] = col[2];
        img.data[4 * i + 3] = 255;
      }
      d.putImageData(img, 0, 0);
    }

    return {
      rest: 0.64, // keeps the pentagon-heptagon pair in the atom view
      key: (v, W) => Math.round(v * W * 2), // divider position to half a pixel
      lo: 0.08,
      hi: 0.92,
      period: 12,
      resize: layers,
      draw(ctx, W, H, v) {
        if (!atomLayer) return;
        const sx = v * W;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, sx, H);
        ctx.clip();
        ctx.drawImage(atomLayer, 0, 0, W, H);
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        ctx.rect(sx, 0, W - sx, H);
        ctx.clip();
        ctx.drawImage(densityLayer, 0, 0, W, H);
        ctx.restore();

        // Divider, with its handle low so it never covers the defect core
        const hy = H - 16;
        ctx.save();
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, H);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(sx, hy, 9, 0, 2 * Math.PI);
        ctx.fillStyle = C.surface;
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx - 2.5, hy - 3.5);
        ctx.lineTo(sx - 5.5, hy);
        ctx.lineTo(sx - 2.5, hy + 3.5);
        ctx.moveTo(sx + 2.5, hy - 3.5);
        ctx.lineTo(sx + 5.5, hy);
        ctx.lineTo(sx + 2.5, hy + 3.5);
        ctx.stroke();
        ctx.restore();
      }
    };
  }

  /* ---------- Hydrogen trapping: model thermal desorption spectra ---------- */

  // First-order detrapping during a linear temperature ramp,
  // dN/dt = -A N exp(-E / RT), for two trap populations. A = 1 s^-1 is an
  // illustrative effective pre-factor; diffusion and retrapping are neglected.
  function desorption() {
    const R = 8.314462618; // J mol^-1 K^-1
    const A = 1;
    const traps = [
      { E: 30e3, share: 0.6, color: C.series1 },
      { E: 40e3, share: 0.4, color: C.series2 }
    ];
    const T_MIN = 300;
    const T_MAX = 900;
    const STEP = 2;
    const rateAt = (v) => 2 + 8 * v; // K/min

    function spectrum(rate) {
      const phi = rate / 60;
      const left = traps.map((t) => t.share);
      const parts = traps.map(() => []);
      const total = [];
      for (let T = T_MIN; T <= T_MAX; T += STEP) {
        let sum = 0;
        traps.forEach((t, i) => {
          const k = A * Math.exp(-t.E / (R * T));
          const r = k * left[i];
          parts[i].push(r);
          sum += r;
          left[i] *= Math.exp((-k * STEP) / phi);
        });
        total.push(sum);
      }
      return { parts: parts, total: total };
    }

    const yMax = Math.max.apply(null, spectrum(rateAt(1)).total) * 1.04;

    return {
      period: 10,
      key: (v) => Math.round(rateAt(v) * 20), // heating rate to 0.05 K/min
      readout: (v) => Math.round(rateAt(v)) + ' K/min',
      draw(ctx, W, H, v) {
        const s = spectrum(rateAt(v));
        const n = s.total.length;
        const m = { l: 10, r: 10, t: 28, b: 22 };
        const x = (i) => m.l + (i / (n - 1)) * (W - m.l - m.r);
        const y = (val) => H - m.b - (val / yMax) * (H - m.t - m.b);
        const trace = (vals) => {
          ctx.beginPath();
          vals.forEach((val, i) => (i ? ctx.lineTo(x(i), y(val)) : ctx.moveTo(x(i), y(val))));
        };

        ctx.fillStyle = C.surface;
        ctx.fillRect(0, 0, W, H);
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        // Total, as a detector would record it, under the two contributions
        trace(s.total);
        ctx.strokeStyle = 'rgba(102, 114, 124, 0.35)';
        ctx.lineWidth = 5;
        ctx.stroke();
        traps.forEach((t, k) => {
          trace(s.parts[k]);
          ctx.lineTo(x(n - 1), y(0));
          ctx.lineTo(x(0), y(0));
          ctx.closePath();
          ctx.globalAlpha = 0.1;
          ctx.fillStyle = t.color;
          ctx.fill();
          ctx.globalAlpha = 1;
          trace(s.parts[k]);
          ctx.strokeStyle = t.color;
          ctx.lineWidth = 2;
          ctx.stroke();
        });

        ctx.strokeStyle = C.axis;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(m.l, Math.round(y(0)) + 0.5);
        ctx.lineTo(W - m.r, Math.round(y(0)) + 0.5);
        ctx.stroke();

        // Peak markers, each labelled with its trap energy
        ctx.font = '500 10.5px ' + UI_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        traps.forEach((t, k) => {
          let best = 0;
          s.parts[k].forEach((val, i) => {
            if (val > s.parts[k][best]) best = i;
          });
          const px = x(best);
          const py = y(s.parts[k][best]);
          ctx.beginPath();
          ctx.arc(px, py, 5.5, 0, 2 * Math.PI);
          ctx.fillStyle = C.surface;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(px, py, 3.5, 0, 2 * Math.PI);
          ctx.fillStyle = t.color;
          ctx.fill();
          // White halo keeps the label legible where it crosses a curve
          const label = t.E / 1000 + ' kJ/mol';
          const lx = clamp(px, 30, W - 30);
          ctx.strokeStyle = C.surface;
          ctx.lineWidth = 3;
          ctx.strokeText(label, lx, py - 7);
          ctx.fillStyle = C.ink;
          ctx.fillText(label, lx, py - 7);
        });

        ctx.font = '400 10.5px ' + UI_FONT;
        ctx.fillStyle = C.ink3;
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        ctx.fillText(T_MIN + ' K', m.l, H - 6);
        ctx.textAlign = 'right';
        ctx.fillText(T_MAX + ' K', W - m.r, H - 6);
        ctx.textAlign = 'center';
        ctx.fillText('temperature', W / 2, H - 6);
        ctx.restore();
      }
    };
  }

  /* ---------- shared behaviour: sizing, slow loop, pointer and keys ---------- */

  // One switch for every figure. The "Pause the figures" button flips it, and
  // a reduced-motion setting in the operating system starts it paused.
  const motion = {
    paused: reduceMotion.matches,
    listeners: [],
    set(paused) {
      motion.paused = paused;
      motion.listeners.forEach((fn) => fn());
    }
  };
  if (reduceMotion.addEventListener) {
    reduceMotion.addEventListener('change', () => motion.set(reduceMotion.matches));
  }

  function mount(canvas, fig) {
    const ctx = canvas.getContext('2d');
    const readout = canvas.parentElement.querySelector('[data-readout]');
    const REST = fig.rest == null ? 0.5 : fig.rest;
    const LO = fig.lo == null ? 0 : fig.lo;
    const HI = fig.hi == null ? 1 : fig.hi;
    const PERIOD = fig.period || 10; // seconds for one full back-and-forth
    // Back and forth between LO and HI. The default eases at both ends; a
    // 'triangle' wave moves at constant speed and pauses for `hold` seconds at
    // each end, which suits a series of discrete frames.
    const TRIANGLE = fig.wave === 'triangle';
    const HOLD = TRIANGLE ? clamp((fig.hold || 0) / PERIOD, 0, 0.45) : 0; // fraction of the period
    const RAMP = 0.5 - HOLD;
    function loopValue(p) {
      if (!TRIANGLE) return LO + (HI - LO) * (0.5 - 0.5 * Math.cos(p));
      const u = p / (2 * Math.PI);
      let f;
      if (u < HOLD) f = 0;
      else if (u < 0.5) f = (u - HOLD) / RAMP;
      else if (u < 0.5 + HOLD) f = 1;
      else f = 1 - (u - 0.5 - HOLD) / RAMP;
      return LO + (HI - LO) * f;
    }
    function phaseOf(val) {
      const f = clamp((val - LO) / (HI - LO), 0, 1);
      if (TRIANGLE) return 2 * Math.PI * (HOLD + f * RAMP);
      return Math.acos(1 - 2 * f);
    }
    let W = 0;
    let H = 0;
    let v = REST;
    let target = REST;
    let phase = phaseOf(REST);
    let hovering = false;
    let dragging = false;
    let keyed = false;
    let resumeTimer = 0;
    let visible = !('IntersectionObserver' in window);
    let raf = 0;
    let last = 0;
    let shown = '';
    let drawnKey = null;

    const playing = () => !motion.paused && !hovering && !dragging && !keyed;

    // Redraw only when the picture would change, unless forced (resize, font
    // or image loaded). A tilt frame changes three times a second, not sixty.
    function render(force) {
      if (!W) return;
      const key = fig.key ? fig.key(v, W, H) : v;
      if (!force && key === drawnKey) return;
      drawnKey = key;
      ctx.clearRect(0, 0, W, H);
      fig.draw(ctx, W, H, v);
      if (readout && fig.readout) {
        const text = fig.readout(v);
        if (text !== shown) readout.textContent = shown = text;
      }
    }

    function resize() {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h || (w === W && h === H)) return;
      W = w;
      H = h;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (fig.resize) fig.resize(W, H, dpr);
      render(true);
    }

    function frame(t) {
      raf = 0;
      // Capped, so a stalled tab does not jump, but loose enough that slow
      // devices still keep up.
      const dt = Math.min((t - last) / 1000, 0.25);
      last = t;
      if (playing()) {
        phase = (phase + (dt * 2 * Math.PI) / PERIOD) % (2 * Math.PI);
        target = loopValue(phase);
      }
      v += (target - v) * (1 - Math.exp(-dt / 0.12));
      if (!playing() && Math.abs(target - v) < 0.0005) v = target;
      render();
      if (visible && (playing() || v !== target)) raf = requestAnimationFrame(frame);
    }

    function kick() {
      if (raf || !visible) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }

    // Pick the loop up again from wherever the reader left the figure.
    function resume() {
      if (!playing()) return;
      phase = phaseOf(v);
      kick();
    }

    function steer(value) {
      target = clamp(value, 0, 1);
      kick();
    }

    const fromX = (e) => {
      const rect = canvas.getBoundingClientRect();
      return (e.clientX - rect.left) / rect.width;
    };
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') hovering = true;
      if (hovering || dragging) steer(fromX(e));
    });
    canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      hovering = false;
      resume();
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      clearTimeout(resumeTimer);
      dragging = true;
      steer(fromX(e));
    });
    const release = () => {
      if (!dragging) return;
      dragging = false;
      resumeTimer = setTimeout(resume, 1500);
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      keyed = true;
      steer(target + (e.key === 'ArrowRight' ? 0.1 : -0.1));
    });
    canvas.addEventListener('blur', () => {
      if (!keyed) return;
      keyed = false;
      resume();
    });

    motion.listeners.push(() => {
      if (motion.paused) {
        target = v; // stop where it is
        render();
      } else {
        resume();
      }
    });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          visible = entry.isIntersecting;
          kick();
        });
      }).observe(canvas);
    }

    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
    else window.addEventListener('resize', resize);
    resize();
    if (fig.ready) fig.ready.then(() => render(true));
    return () => render(true);
  }

  /* ---------- start ---------- */

  const FIGURES = {
    tilt: recordedTilt,
    noise: shotNoise,
    graphene: grapheneDensity,
    tds: desorption
  };

  function build(canvas) {
    try {
      const redraw = mount(canvas, FIGURES[canvas.dataset.fig]());
      // Canvas labels use the web font, so repaint once it has loaded.
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);
    } catch (err) {
      console.error('Figure failed to initialise:', err);
    }
  }

  function start() {
    // Build each figure only as it nears the screen, so readers who never
    // scroll to the research section do not pay for the graphene relaxation
    // or download the tilt series.
    const canvases = [...document.querySelectorAll('canvas[data-fig]')].filter((c) => FIGURES[c.dataset.fig]);
    if ('IntersectionObserver' in window) {
      const near = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          near.unobserve(entry.target);
          build(entry.target);
        });
      }, { rootMargin: '600px 0px' });
      canvases.forEach((c) => near.observe(c));
    } else {
      canvases.forEach(build);
    }

    const toggle = document.querySelector('[data-role="motion"]');
    if (toggle) {
      const sync = () => {
        toggle.textContent = motion.paused ? 'Play the figures' : 'Pause the figures';
      };
      toggle.addEventListener('click', () => motion.set(!motion.paused));
      motion.listeners.push(sync);
      sync();
      toggle.hidden = false;
    }

    const year = document.querySelector('[data-role="year"]');
    if (year) year.textContent = String(new Date().getFullYear());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
