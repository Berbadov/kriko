/* Dithered sunset sky — 8x8 ordered Bayer dither over a drifting cloud field.
 *
 * Restored from Kriko's original DitherSky palette so both the extension panel
 * and the settings page share the same twilight/sunset backdrop in light and
 * dark themes. Pure 2D canvas, zero network requests, and still when
 * prefers-reduced-motion is active.
 */
(function (root) {
  "use strict";

  const W = 200;
  const H = 280;
  const FW = W * 2;
  const FPS = 12;

  const BAYER = (() => {
    let m = [[0]];
    for (let size = 1; size < 8; size *= 2) {
      const next = Array.from({ length: size * 2 }, () => new Array(size * 2).fill(0));
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const v = m[y][x] * 4;
          next[y][x] = v;
          next[y][x + size] = v + 2;
          next[y + size][x] = v + 3;
          next[y + size][x + size] = v + 1;
        }
      }
      m = next;
    }
    return m.map((row) => row.map((v) => (v + 0.5) / 64));
  })();

  const hex = (h) => [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ];

  const PALETTES = {
    light: {
      sky: ["#3f6be9", "#6a8cf0", "#9db2f6"].map(hex),
      cloud: ["#8f82e6", "#c28fe8", "#f58fb2", "#ffbf9f", "#fff0d4"].map(hex),
    },
    dark: {
      sky: ["#0a0f36", "#16215f", "#2c3c9a"].map(hex),
      cloud: ["#1d2260", "#43347f", "#8a4a97", "#d97aa0", "#f5b9a8"].map(hex),
    },
  };

  function hash(x, y, seed) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2147483647)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function noise(x, y, period, seed) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const xa = ((x0 % period) + period) % period;
    const xb = (((x0 + 1) % period) + period) % period;
    const a = hash(xa, y0, seed);
    const b = hash(xb, y0, seed);
    const c = hash(xa, y0 + 1, seed);
    const d = hash(xb, y0 + 1, seed);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }

  let sharedField = null;
  function getField() {
    if (sharedField) return sharedField;
    const field = new Float32Array(FW * H);
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < FW; x += 1) {
        let value = 0;
        let amp = 0.55;
        let total = 0;
        for (let octave = 0; octave < 5; octave += 1) {
          const cells = 6 * (2 ** octave);
          value += amp * noise((x / FW) * cells, (y / H) * cells * 0.62, cells, octave + 3);
          total += amp;
          amp *= 0.5;
        }
        field[y * FW + x] = value / total;
      }
    }
    sharedField = field;
    return field;
  }

  function mountSunsetSky(canvas, { getTheme = () => "dark", getMotion = () => "standard", reducedMotion = () => false, wide = false } = {}) {
    if (!canvas || typeof canvas.getContext !== "function") {
      return { repaint() {}, destroy() {} };
    }
    let ctx = null;
    try {
      ctx = canvas.getContext("2d");
    } catch (_) {
      ctx = null;
    }
    if (!ctx || typeof ctx.createImageData !== "function") {
      return { repaint() {}, destroy() {} };
    }

    const w = wide ? 320 : W;
    const h = wide ? 180 : H;
    canvas.width = w;
    canvas.height = h;
    const field = getField();
    const image = ctx.createImageData(w, h);
    let offset = Math.random() * FW;
    let timer = null;
    let last = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();

    function speedFor(profile) {
      if (profile === "calm") return 0.9;
      if (profile === "vivid") return 3.6;
      return 2.0;
    }

    function draw() {
      const theme = getTheme() === "light" ? "light" : "dark";
      const { sky, cloud } = PALETTES[theme];
      const ox = Math.floor(offset);
      const data = image.data;
      for (let y = 0; y < h; y += 1) {
        const fy = y / h;
        const row = Math.min(H - 1, Math.floor(fy * H)) * FW;
        for (let x = 0; x < w; x += 1) {
          const fx = x / w;
          const edge = Math.abs(fx - 0.5) * 2;
          const mask = (wide ? 0.24 : 0.34) + (wide ? 1.0 : 0.9) * (edge ** 1.35);
          const fade = Math.max(0, 1 - fy * 1.05);
          const sampleX = (Math.floor(fx * W) + ox) % FW;
          const density = field[row + sampleX] * mask * (0.4 + fade);
          const b = BAYER[y & 7][x & 7];
          let rgb;
          if (density < 0.35) {
            const level = Math.min(2, Math.floor(fy * 2.2 + b * 1.15));
            rgb = sky[level];
          } else {
            const t = (density - 0.35) / 0.35;
            const level = Math.max(0, Math.min(cloud.length - 1, Math.floor(t * (cloud.length - 1) + b)));
            rgb = cloud[level];
          }
          const idx = (y * w + x) * 4;
          data[idx] = rgb[0];
          data[idx + 1] = rgb[1];
          data[idx + 2] = rgb[2];
          data[idx + 3] = 255;
        }
      }
      ctx.putImageData(image, 0, 0);
    }

    function startLoop() {
      if (timer) { clearInterval(timer); timer = null; }
      if (reducedMotion()) return;
      last = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
      timer = setInterval(() => {
        if (typeof document !== "undefined" && document.hidden) {
          last = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
          return;
        }
        const now = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
        const dt = Math.min(500, Math.max(0, now - last)) / 1000;
        last = now;
        offset = (offset + dt * speedFor(getMotion())) % FW;
        draw();
      }, 1000 / FPS);
    }

    draw();
    startLoop();

    return {
      repaint() {
        draw();
        startLoop();
      },
      destroy() {
        if (timer) { clearInterval(timer); timer = null; }
      },
    };
  }

  root.__KrikoSunsetSky = { mountSunsetSky, PALETTES };
})(typeof window !== "undefined" ? window : globalThis);
