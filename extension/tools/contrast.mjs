/**
 * WCAG contrast audit for one frame/screen.
 *
 * Every visible text node and every currentColor icon is measured against its
 * effective background: walk up the ancestors until an opaque colour, compositing
 * translucent layers. Normal text needs 4.5:1, large text (>= 24 px, or >= 18.66
 * px bold) and icons need 3:1.
 */

export async function auditContrast(target, label) {
  const result = await target.evaluate(() => {
    const parse = (value) => {
      // Chrome returns a color-mix() result as color(srgb r g b / a), with channels from 0 to 1.
      const srgb = String(value).match(/color\(srgb\s+([^)]+)\)/);
      if (srgb) {
        const parts = srgb[1].split(/[\s/]+/).filter(Boolean).map(Number);
        return { r: parts[0] * 255, g: parts[1] * 255, b: parts[2] * 255, a: parts.length > 3 ? parts[3] : 1 };
      }
      const match = String(value).match(/rgba?\(([^)]+)\)/);
      if (!match) return null;
      const parts = match[1].split(/[,/\s]+/).filter(Boolean).map(Number);
      return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
    };
    const over = (top, bottom) => ({
      r: top.r * top.a + bottom.r * (1 - top.a),
      g: top.g * top.a + bottom.g * (1 - top.a),
      b: top.b * top.a + bottom.b * (1 - top.a),
      a: 1,
    });
    const luminance = ({ r, g, b }) => {
      const channel = (value) => {
        const c = value / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const ratio = (a, b) => {
      const l1 = luminance(a);
      const l2 = luminance(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const backgroundCandidates = (element) => {
      const layers = [];
      let node = element;
      while (node) {
        const bg = parse(getComputedStyle(node).backgroundColor);
        if (bg && bg.a > 0) layers.push(bg);
        if (bg && bg.a >= 0.999) break;
        node = node.parentElement;
      }
      if (!layers.length) return [{ r: 255, g: 255, b: 255, a: 1 }, { r: 0, g: 0, b: 0, a: 1 }];
      const composite = (backdrop) => {
        let base = layers[layers.length - 1];
        if (base.a < 0.999) base = over(base, backdrop);
        for (let index = layers.length - 2; index >= 0; index -= 1) base = over(layers[index], base);
        return base;
      };
      if (layers[layers.length - 1].a >= 0.999) return [composite({ r: 255, g: 255, b: 255, a: 1 })];
      return [composite({ r: 255, g: 255, b: 255, a: 1 }), composite({ r: 0, g: 0, b: 0, a: 1 })];
    };
    const worstContrast = (color, element) => {
      let best = null;
      for (const bg of backgroundCandidates(element)) {
        const fg = color.a < 1 ? over(color, bg) : color;
        const value = ratio(fg, bg);
        if (!best || value < best.value) best = { value, bg };
      }
      return best;
    };
    const visible = (element) => {
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      const box = element.getBoundingClientRect();
      return box.width >= 2 && box.height >= 2;
    };
    const describe = (element) => {
      const id = element.id ? `#${element.id}` : '';
      const cls = typeof element.className === 'string' && element.className.trim()
        ? `.${element.className.trim().split(/\s+/).slice(0, 2).join('.')}`
        : '';
      return `${element.tagName.toLowerCase()}${id}${cls}`;
    };

    const failures = [];
    const seen = [];
    let texts = 0;
    let icons = 0;

    for (const element of Array.from(document.querySelectorAll('body *'))) {
      if (!visible(element)) continue;
      const ownText = Array.from(element.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim())
        .map((node) => (node.textContent ?? '').trim())
        .join(' ');
      if (!ownText) continue;
      const style = getComputedStyle(element);
      const color = parse(style.color);
      if (!color) continue;
      texts += 1;
      const { value, bg } = worstContrast(color, element);
      const size = Number.parseFloat(style.fontSize);
      const weight = Number(style.fontWeight) || 400;
      const large = size >= 24 || (size >= 18.66 && weight >= 700);
      seen.push(value);
      const needed = large ? 3 : 4.5;
      if (value + 0.005 < needed) {
        failures.push({
          kind: 'text',
          element: describe(element),
          text: ownText.slice(0, 48),
          ratio: Number(value.toFixed(2)),
          needed,
          size,
          weight,
          color: style.color,
          background: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
        });
      }
    }

    for (const svg of Array.from(document.querySelectorAll('svg'))) {
      if (!visible(svg)) continue;
      const fill = svg.getAttribute('fill');
      const stroke = svg.getAttribute('stroke');
      const inherited = fill === 'currentColor' || stroke === 'currentColor';
      if (!inherited) continue;
      const host = svg.closest('button, a, [role="tab"], [role="option"]') ?? svg;
      const color = parse(getComputedStyle(host).color);
      if (!color) continue;
      icons += 1;
      const { value } = worstContrast(color, host);
      seen.push(value);
      if (value + 0.005 < 3) {
        failures.push({
          kind: 'icon',
          element: describe(host),
          text: host.getAttribute('aria-label') ?? '',
          ratio: Number(value.toFixed(2)),
          needed: 3,
          color: getComputedStyle(host).color,
        });
      }
    }

    return { texts, icons, failures, minimum: seen.length ? Math.min(...seen) : null };
  });

  return {
    label,
    texts: result.texts,
    icons: result.icons,
    checked: result.texts + result.icons,
    failures: result.failures,
    worst: result.minimum === null ? null : Number(result.minimum.toFixed(2)),
  };
}

export function contrastLine(row) {
  const state = row.failures.length ? 'FAIL' : 'ok';
  return `${state.padEnd(4)}  ${row.label.padEnd(46)} texts ${String(row.texts).padStart(3)}  icons ${String(row.icons).padStart(2)}  worst ${row.worst ?? '-'}`;
}

/** Every visible text node must be set in a sans family (Figtree and its fallbacks). */
export async function auditFonts(target, label) {
  const result = await target.evaluate(() => {
    const families = new Set();
    const serif = [];
    for (const element of document.querySelectorAll('body *')) {
      const ownText = Array.from(element.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim())
        .map((node) => (node.textContent ?? '').trim())
        .join(' ');
      if (!ownText) continue;
      const style = getComputedStyle(element);
      families.add(style.fontFamily);
      if (/(newsreader|georgia|times|serif)/i.test(style.fontFamily) && !/sans-serif/i.test(style.fontFamily)) {
        serif.push({
          element: typeof element.className === 'string' && element.className ? element.className : element.tagName.toLowerCase(),
          family: style.fontFamily,
          text: ownText.slice(0, 40),
        });
      }
    }
    return {
      families: [...families],
      serif,
      figtree: document.fonts.check('400 15px Figtree') && document.fonts.check('700 20px Figtree'),
    };
  });
  return { label, ...result };
}

export function printFontTable(rows) {
  for (const row of rows) {
    console.log(`${row.serif.length ? 'FAIL' : 'ok  '}  ${row.label.padEnd(46)} families ${row.families.length}  figtree ${row.figtree ? 'loaded' : 'missing'}`);
  }
  const serif = rows.flatMap((row) => row.serif.map((entry) => ({ ...entry, label: row.label })));
  if (serif.length) {
    console.table(serif);
    throw new Error(`${serif.length} serif text node(s)`);
  }
}

export function printContrastTable(rows) {
  for (const row of rows) console.log(contrastLine(row));
  const failures = rows.flatMap((row) => row.failures.map((failure) => ({ ...failure, label: row.label })));
  if (failures.length) {
    console.table(failures);
    throw new Error(`${failures.length} contrast failure(s)`);
  }
}
