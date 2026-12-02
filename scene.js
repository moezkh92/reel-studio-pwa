// Scene templates ported unchanged from Reel Studio v1 render.html (deterministic: everything depends only on t).
const NS = 'http://www.w3.org/2000/svg';
const C = { bg: '#0C1014', card: '#161C22', elev: '#202830', text: '#F4F3EE', sec: '#9AA5AE',
  accent: '#27B8C7', blue: '#5978FF', good: '#36C98F', warn: '#F28A30' };
const TONES = { accent: C.accent, blue: C.blue, good: C.good, warn: C.warn, underline: C.accent };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, p) => a + (b - a) * p;
const easeOut = p => 1 - Math.pow(1 - p, 3);
const easeInOut = p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
const easeBack = p => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };

let ICONS = {};
export const setIcons = i => { ICONS = i; };

function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in (attrs || {})) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
function text(parent, str, x, y, o = {}) {
  const t = el('text', { x, y, 'text-anchor': o.anchor || 'middle', 'font-size': o.size || 30, 'font-weight': o.weight || 600,
    fill: o.fill || C.text, direction: 'rtl', 'dominant-baseline': 'middle' }, parent);
  t.textContent = str; return t;
}
function wrap(str, max) {
  const words = String(str || '').split(/\s+/).filter(Boolean), lines = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > max && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) lines.push(cur); return lines.slice(0, 3);
}
function multiText(parent, str, x, y, max, o = {}) {
  const lines = wrap(str, max), lh = (o.size || 30) * 1.3, g = el('g', {}, parent);
  lines.forEach((l, i) => text(g, l, x, y + (i - (lines.length - 1) / 2) * lh, o)); return g;
}
function icon(parent, name, cx, cy, size, color) {
  const ic = ICONS[name] || ICONS.__fallback;
  const g = el('g', {}, parent);
  const inner = el('g', {}, g);
  const vb = (ic.vb || '0 0 24 24').split(/\s+/).map(Number), s = size / Math.max(vb[2], vb[3]);
  inner.setAttribute('transform', `translate(${-vb[2] * s / 2 - vb[0] * s},${-vb[3] * s / 2 - vb[1] * s}) scale(${s})`);
  if (ic.k === 's') { inner.setAttribute('fill', 'none'); inner.setAttribute('stroke', color); inner.setAttribute('stroke-width', 2); inner.setAttribute('stroke-linecap', 'round'); inner.setAttribute('stroke-linejoin', 'round'); }
  else { inner.setAttribute('fill', color); }
  inner.innerHTML = ic.d;
  g.__set = (x, y, sc, op) => { g.setAttribute('transform', `translate(${x},${y}) scale(${sc})`); g.setAttribute('opacity', op); };
  g.__set(cx, cy, 1, 1); g.__pos = [cx, cy];
  return g;
}
// item reveal: ghost before, pop (overshoot) at rt
function rev(lt, rt) {
  if (lt < rt) { const g = clamp((lt - (rt - .8)) / .45) * .16; return { op: g, sc: .82, p: 0, on: false }; }
  const p = clamp((lt - rt) / .5);
  return { op: lerp(.16, 1, clamp((lt - rt) / .18)), sc: lerp(.82, 1, easeBack(p)), p, on: true };
}
function place(g, r, lx, ly) { g.setAttribute('transform', `translate(${lx},${ly}) scale(${r.sc}) translate(${-lx},${-ly})`); g.setAttribute('opacity', r.op); }
function drawOn(path, p) { const L = path.__len || (path.__len = path.getTotalLength()); path.setAttribute('stroke-dasharray', L); path.setAttribute('stroke-dashoffset', L * (1 - clamp(p))); }

function rtOf(sc, i, n) {
  const it = sc.items[i];
  if (it.rt != null) return clamp(it.rt, 0.15, Math.max(0.3, sc.dur - 0.3));
  const span = Math.max(0.5, Math.min(1.2, (sc.dur - 1.0) / Math.max(1, n)));
  return Math.min(.45 + i * span, Math.max(.3, sc.dur - .4));
}
function card(g, x, y, w, h, fill, r = 22) {
  return el('rect', { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: r, fill: fill || C.elev, stroke: 'rgba(255,255,255,.07)' }, g);
}

// ---------- templates: each returns update(lt) ----------
const T = {};
T.intro = (g, sc) => {
  const cy = 250, ring = el('circle', { cx: 324, cy, r: 150, fill: 'none', stroke: C.accent, 'stroke-width': 4, transform: `rotate(-90 324 ${cy})` }, g);
  const ring2 = el('circle', { cx: 324, cy, r: 188, fill: 'none', stroke: C.blue, 'stroke-width': 2, 'stroke-dasharray': '4 14', opacity: .6 }, g);
  const ic = icon(g, sc.items[0].iconKey, 324, cy, 190, C.accent);
  multiText(g, sc.title, 324, 560, 16, { size: 56, weight: 700 });
  const bar = el('rect', { x: 264, y: 660, width: 120, height: 6, rx: 3, fill: C.accent }, g);
  return lt => {
    drawOn(ring, easeInOut(clamp(lt / .9)));
    ring2.setAttribute('transform', `rotate(${lt * 12} 324 ${cy})`);
    const r = rev(lt, .15); ic.__set(324, cy, r.sc * (1 + .03 * Math.sin(lt * 3)), Math.max(.5, r.op));
    bar.setAttribute('width', 120 * easeOut(clamp((lt - .5) / .5)));
  };
};
T.question = (g, sc) => {
  const cy = 235, ring = el('circle', { cx: 324, cy, r: 150, fill: 'none', stroke: C.blue, 'stroke-width': 4 }, g);
  const q = text(g, '؟', 324, cy + 14, { size: 250, weight: 700, fill: C.accent });
  multiText(g, sc.title, 324, 560, 16, { size: 52, weight: 700 });
  return lt => { drawOn(ring, easeInOut(clamp(lt / .9))); const r = rev(lt, .2); q.setAttribute('opacity', Math.max(.3, r.op)); q.setAttribute('transform', `translate(324,${cy}) scale(${r.sc}) translate(-324,${-cy})`); };
};
const ORGAN = { heart: [304, 215], 'heart-organ': [304, 215], lungs: [324, 205], lung: [324, 205], brain: [324, 88], stomach: [340, 285], liver: [298, 280], kidneys: [324, 305], kidney: [324, 305], intestine: [324, 325], bone: [324, 250], eye: [324, 82], nose: [324, 98], mouth: [324, 112], ear: [378, 88] };
T.body = (g, sc) => {
  const body = el('g', { fill: '#26323C', stroke: '#41505C', 'stroke-width': 3 }, g);
  el('circle', { cx: 324, cy: 90, r: 44 }, body);
  el('path', { d: 'M262 150 Q324 130 386 150 L402 330 Q404 372 392 372 L256 372 Q244 372 246 330 Z' }, body);
  el('path', { d: 'M258 156 L212 330 Q206 352 224 354 L242 346 L262 220 Z' }, body);
  el('path', { d: 'M390 156 L436 330 Q442 352 424 354 L406 346 L386 220 Z' }, body);
  el('path', { d: 'M262 372 L270 560 Q272 580 290 580 L316 580 L322 372 Z' }, body);
  el('path', { d: 'M386 372 L378 560 Q376 580 358 580 L332 580 L326 372 Z' }, body);
  const first = sc.items[0], key = (sc.organ || first.icon || '').toLowerCase();
  const pos = ORGAN[key] || ORGAN[Object.keys(ORGAN).find(k => key.includes(k))] || [324, 250];
  const ring = el('circle', { cx: pos[0], cy: pos[1], r: 46, fill: 'none', stroke: C.accent, 'stroke-width': 3 }, g);
  const ring2 = el('circle', { cx: pos[0], cy: pos[1], r: 46, fill: 'none', stroke: C.accent, 'stroke-width': 2 }, g);
  const ic = icon(g, first.iconKey, pos[0], pos[1], 62, C.accent);
  const ln = el('path', { d: `M${pos[0] + 40} ${pos[1]} L 470 ${pos[1]} L 480 ${pos[1] - 40}`, fill: 'none', stroke: C.accent, 'stroke-width': 3 }, g);
  const lab = multiText(g, first.label, 560, pos[1] - 60, 9, { size: 28, weight: 700, anchor: 'middle' });
  const chips = sc.items.slice(1, 4).map((it, i) => {
    const cg = el('g', {}, g), cy = 628 + (i - (Math.min(3, sc.items.length - 1) - 1) / 2) * 0, cx = 324 + (i - (Math.min(3, sc.items.length - 1) - 1) / 2) * 200;
    card(cg, cx, 660, 186, 70, C.elev, 18); icon(cg, it.iconKey, cx + 62, 660, 32, C.sec); text(cg, it.label, cx - 14, 660, { size: 22, fill: C.text });
    return { cg, cx };
  });
  return lt => {
    const p = rev(lt, .25); const pulse = (lt * .9) % 1;
    ic.__set(pos[0], pos[1], p.sc, Math.max(.4, p.op));
    ring.setAttribute('r', 46 + 4 * Math.sin(lt * 4)); ring2.setAttribute('r', 46 + 40 * pulse); ring2.setAttribute('opacity', (1 - pulse) * .6 * (p.on ? 1 : 0));
    drawOn(ln, easeOut(clamp((lt - .5) / .5))); lab.setAttribute('opacity', clamp((lt - .8) / .3));
    chips.forEach((c, i) => { const r = rev(lt, rtOf(sc, i + 1, sc.items.length)); place(c.cg, r, c.cx, 660); });
  };
};
T.zoom = (g, sc) => {
  const n = Math.min(3, sc.items.length), cx = 324, cy = 340, R = 300, step = (R - 80) / Math.max(1, n - 1), rings = [];
  const root = el('g', {}, g);
  for (let i = 0; i < n; i++) {
    const r = n === 1 ? 160 : R - i * step * (n > 1 ? 1 : 0) * (i === 0 ? 0 : 1) - (i > 0 ? 0 : 0);
    const rr = R - i * ((R - 100) / Math.max(1, n - 1)); const it = sc.items[i], gg = el('g', {}, root);
    const circ = el('circle', { cx, cy, r: rr, fill: i % 2 ? '#1B232B' : '#202830', stroke: i % 2 ? C.blue : C.accent, 'stroke-width': 3 }, gg);
    const top = cy - rr + 34, last = i === n - 1;
    const ic = icon(gg, it.iconKey, cx, last ? cy - 20 : top, last ? 84 : 56, i % 2 ? C.blue : C.accent);
    const lab = text(gg, it.label, cx, last ? cy + 56 : top + 46, { size: 26, weight: 700 });
    rings.push({ gg, circ, ic, rr, cy: last ? cy - 20 : top, lab, last });
  }
  return lt => {
    rings.forEach((o, i) => {
      const r = rev(lt, rtOf(sc, i, n)); place(o.gg, r, cx, cy);
      o.circ.setAttribute('stroke-dasharray', r.on ? 'none' : '6 10');
    });
    const z = 1 + .22 * easeInOut(clamp(lt / Math.max(1, sc.dur))); root.setAttribute('transform', `translate(${cx},${cy}) scale(${z}) translate(${-cx},${-cy})`);
  };
};
T.flow = (g, sc) => {
  const n = Math.min(4, sc.items.length), top = 40, hgt = 120, gap = n > 1 ? (690 - hgt * n) / (n - 1) : 0, nodes = [], arrows = [];
  for (let i = 0; i < n; i++) {
    const cy = top + hgt / 2 + i * (hgt + gap), gg = el('g', {}, g), it = sc.items[i];
    card(gg, 324, cy, 500, hgt, C.elev, 26); el('rect', { x: 74, y: cy - hgt / 2, width: 8, height: hgt, fill: i % 2 ? C.blue : C.accent, rx: 4 }, gg);
    icon(gg, it.iconKey, 524, cy, 64, i % 2 ? C.blue : C.accent); text(gg, it.label, 300, cy, { size: 34, weight: 700 });
    nodes.push({ gg, cy });
    if (i < n - 1) {
      const y0 = cy + hgt / 2 + 6, y1 = y0 + gap - 12, a = el('path', { d: `M324 ${y0} L324 ${y1} M308 ${y1 - 16} L324 ${y1} L340 ${y1 - 16}`, fill: 'none', stroke: C.accent, 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
      arrows.push(a);
    }
  }
  return lt => {
    nodes.forEach((o, i) => place(o.gg, rev(lt, rtOf(sc, i, n)), 324, o.cy));
    arrows.forEach((a, i) => { const t0 = rtOf(sc, i + 1, n) - .3; drawOn(a, easeOut(clamp((lt - t0) / .4))); });
  };
};
T.cycle = (g, sc) => {
  const n = Math.max(3, Math.min(6, sc.items.length)), cx = 324, cy = 320, R = 215, items = [];
  for (let i = 0; i < n; i++) items.push(sc.items[i % sc.items.length]);
  const ang = i => -Math.PI / 2 + i * 2 * Math.PI / n, pt = (a, r = R) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const arcs = [], nodes = [];
  for (let i = 0; i < n; i++) {
    const a0 = ang(i) + .42, a1 = ang(i + 1) - .42, [x0, y0] = pt(a0), [x1, y1] = pt(a1);
    arcs.push(el('path', { d: `M${x0} ${y0} A${R} ${R} 0 0 1 ${x1} ${y1}`, fill: 'none', stroke: C.accent, 'stroke-width': 4, 'stroke-linecap': 'round' }, g));
  }
  for (let i = 0; i < n; i++) {
    const [x, y] = pt(ang(i)), gg = el('g', {}, g);
    el('circle', { cx: x, cy: y, r: 66, fill: C.elev, stroke: i % 2 ? C.blue : C.accent, 'stroke-width': 3 }, gg);
    icon(gg, items[i].iconKey, x, y - 8, 46, i % 2 ? C.blue : C.accent); text(gg, items[i].label, x, y + 40, { size: 20 });
    nodes.push({ gg, x, y });
  }
  const dot = el('circle', { r: 9, fill: C.good }, g);
  const mid = text(g, sc.value != null && sc.value !== '' ? String(sc.value) : '', cx, cy, { size: 40, weight: 700, fill: C.sec });
  return lt => {
    nodes.forEach((o, i) => place(o.gg, rev(lt, rtOf(sc, i, n)), o.x, o.y));
    arcs.forEach((a, i) => drawOn(a, easeOut(clamp((lt - rtOf(sc, Math.min(i + 1, n - 1), n) + .2) / .5))));
    const a = ang(0) + lt * .9, [x, y] = pt(a); dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('opacity', clamp((lt - .6) / .3));
  };
};
T.timeline = (g, sc) => {
  const n = Math.min(5, sc.items.length), x = 470, y0 = 50, y1 = 670, step = n > 1 ? (y1 - y0) / (n - 1) : 0;
  const line = el('path', { d: `M${x} ${y0 - 20} L${x} ${y1 + 20}`, stroke: C.accent, 'stroke-width': 4, fill: 'none', 'stroke-linecap': 'round' }, g);
  const rows = [];
  for (let i = 0; i < n; i++) {
    const y = y0 + i * step, gg = el('g', {}, g), it = sc.items[i];
    el('circle', { cx: x, cy: y, r: 14, fill: C.card, stroke: C.accent, 'stroke-width': 4 }, gg);
    el('circle', { cx: x, cy: y, r: 6, fill: C.accent }, gg);
    text(gg, it.value != null && it.value !== '' ? '\u200E' + String(it.value) : '', x + 30, y, { size: 30, weight: 700, fill: C.accent, anchor: 'end' });
    multiText(gg, it.label, 250, y, 14, { size: 30, anchor: 'middle' });
    rows.push({ gg, y });
  }
  return lt => { drawOn(line, easeInOut(clamp(lt / Math.max(1, sc.dur * .8)))); rows.forEach((o, i) => place(o.gg, rev(lt, rtOf(sc, i, n)), x, o.y)); };
};
T.chart = (g, sc) => {
  const n = Math.min(5, sc.items.length), base = 560, maxH = 380, vals = sc.items.slice(0, n).map((it, i) => (Number.isFinite(+it.value) && it.value !== '' && it.value != null) ? +it.value : (i + 1) * 10);
  const mx = Math.max(...vals, 1), bw = Math.min(100, 520 / n - 22), bars = [], ib = vals.indexOf(mx);
  el('path', { d: `M60 ${base} L588 ${base}`, stroke: '#2B3640', 'stroke-width': 3 }, g);
  for (let i = 0; i < n; i++) {
    const x = 324 + (i - (n - 1) / 2) * (520 / n), gg = el('g', {}, g);
    const rect = el('rect', { x: x - bw / 2, y: base, width: bw, height: 0, rx: 12, fill: i === ib ? C.good : C.accent }, gg);
    const val = text(gg, '\u202A' + String(vals[i]) + (sc.unit ? ' ' + sc.unit : '') + '\u202C', x, base - 30, { size: 28, weight: 700 });
    multiText(gg, sc.items[i].label, x, base + 44, Math.max(7, Math.floor(bw / 9)), { size: 22, fill: C.sec });
    bars.push({ rect, val, x, h: vals[i] / mx * maxH, gg });
  }
  return lt => bars.forEach((b, i) => {
    const rt = rtOf(sc, i, n), p = easeOut(clamp((lt - rt) / .7)), ghost = lt < rt ? .16 : 1;
    b.rect.setAttribute('height', Math.max(.1, b.h * p)); b.rect.setAttribute('y', base - b.h * p);
    b.val.setAttribute('y', base - b.h * p - 24); b.gg.setAttribute('opacity', rev(lt, rt).op);
    if (lt < rt) { b.rect.setAttribute('height', 24); b.rect.setAttribute('y', base - 24); b.val.setAttribute('y', base - 48); }
  });
};
T.layers = (g, sc) => {
  const n = Math.min(5, sc.items.length), h = 96, gap = 22, total = n * h + (n - 1) * gap, y0 = 360 - total / 2, rows = [];
  const shades = ['#2A3947', '#233341', '#1E2B37', '#27404F', '#1B2631'];
  for (let i = 0; i < n; i++) {
    const cy = y0 + h / 2 + i * (h + gap), gg = el('g', {}, g);
    el('rect', { x: 96, y: cy - h / 2 + 10, width: 470, height: h, rx: 20, fill: '#0F1418', opacity: .7 }, gg);
    el('rect', { x: 84, y: cy - h / 2, width: 470, height: h, rx: 20, fill: shades[i % 5], stroke: i % 2 ? C.blue : C.accent, 'stroke-width': 2 }, gg);
    icon(gg, sc.items[i].iconKey, 500, cy, 50, i % 2 ? C.blue : C.accent); text(gg, sc.items[i].label, 290, cy, { size: 32, weight: 700 });
    rows.push({ gg, cy });
  }
  return lt => rows.forEach((o, i) => { const r = rev(lt, rtOf(sc, n - 1 - i, n)); place(o.gg, r, 324, o.cy); o.gg.setAttribute('transform', `translate(${(1 - clamp((lt - rtOf(sc, n - 1 - i, n) + .05) / .5)) * 80},0) ` + o.gg.getAttribute('transform')); });
};
T.cards = (g, sc) => {
  const n = Math.min(4, sc.items.length), cols = n <= 2 ? 1 : 2, w = cols === 1 ? 520 : 296, h = n <= 2 ? 270 : 280, rows = Math.ceil(n / cols), cs = [];
  for (let i = 0; i < n; i++) {
    const col = i % cols, row = Math.floor(i / cols), x = cols === 1 ? 324 : 324 + (col === 0 ? 156 : -156), y = 380 + (row - (rows - 1) / 2) * (h + 24);
    const gg = el('g', {}, g), it = sc.items[i], tone = i % 2 ? C.blue : C.accent;
    card(gg, x, y, w, h, C.elev, 28); el('rect', { x: x - w / 2 + 24, y: y - h / 2, width: w - 48, height: 5, fill: tone, rx: 2 }, gg);
    icon(gg, it.iconKey, x, y - 36, 84, tone); multiText(gg, it.label, x, y + 66, cols === 1 ? 24 : 12, { size: 28, weight: 700 });
    if (it.value != null && it.value !== '') text(gg, String(it.value), x, y + h / 2 - 28, { size: 24, fill: C.sec });
    cs.push({ gg, x, y });
  }
  return lt => cs.forEach((o, i) => place(o.gg, rev(lt, rtOf(sc, i, n)), o.x, o.y));
};
T.meter = (g, sc) => {
  const cx = 324, cy = 400, R = 230, v = clamp((+sc.value || (+(sc.items[0] || {}).value) || 50) / 100);
  const P = a => [cx + R * Math.cos(a), cy + R * Math.sin(a)];
  const arc = (a0, a1) => { const [x0, y0] = P(a0), [x1, y1] = P(a1); return `M${x0} ${y0} A${R} ${R} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1}`; };
  el('path', { d: arc(Math.PI, 2 * Math.PI), fill: 'none', stroke: C.elev, 'stroke-width': 40, 'stroke-linecap': 'round' }, g);
  const fill = el('path', { d: arc(Math.PI, 2 * Math.PI), fill: 'none', stroke: v > .8 ? C.warn : C.accent, 'stroke-width': 40, 'stroke-linecap': 'round' }, g);
  const needle = el('g', {}, g); el('path', { d: `M${cx} ${cy} L${cx + R - 40} ${cy}`, stroke: C.text, 'stroke-width': 6, 'stroke-linecap': 'round' }, needle); el('circle', { cx, cy, r: 16, fill: C.text }, needle);
  const num = text(g, '0', cx, cy + 110, { size: 120, weight: 700 });
  const unit = text(g, sc.unit || '%', cx, cy + 190, { size: 36, fill: C.sec });
  const lab = multiText(g, (sc.items[0] || {}).label || '', cx, cy + 250, 22, { size: 32, weight: 700 });
  const ic = sc.items[0] ? icon(g, sc.items[0].iconKey, cx, cy - 90, 80, C.accent) : null;
  return lt => {
    const p = easeInOut(clamp((lt - .35) / Math.max(.6, Math.min(1.6, sc.dur - .8)))) * v;
    drawOn(fill, p); needle.setAttribute('transform', `rotate(${180 + p * 180} ${cx} ${cy})`);
    num.textContent = String(Math.round(p * 100 * ((+sc.value || 50) > 1 ? 1 : 1)));
    const real = (+sc.value || (+(sc.items[0] || {}).value) || 50); num.textContent = String(Math.round(real * (p / (v || 1))));
    lab.setAttribute('opacity', clamp((lt - .3) / .3)); if (ic) { const r = rev(lt, .2); ic.__set(cx, cy - 90, r.sc, r.op); }
  };
};


export const SC = { C, TONES, clamp, lerp, easeOut, easeInOut, easeBack };

// Builds the (offscreen) SVG scenes. The rasteriser in raster.js draws them to a canvas.
export function buildScenes(data, host) {
  setIcons(data.icons); ICONS.__fallback = ICONS.__fallback || { vb: '0 0 24 24', k: 's', d: '<circle cx="12" cy="12" r="9"/>' };
  const objs = [];
  data.scenes.forEach(sc => {
    sc.dur = sc.end - sc.start;
    const svg = el('svg', { viewBox: '0 0 648 770' }, null); host.appendChild(svg);
    const root = el('g', {}, svg);
    const big = sc.template === 'intro' || sc.template === 'question';
    let tbar = null;
    if (!big) { multiText(root, sc.title, 324, 62, 24, { size: 38, weight: 700 }); tbar = el('rect', { x: 264, y: 104, width: 120, height: 5, rx: 2.5, fill: C.accent }, root); }
    const content = el('g', { transform: big ? '' : 'translate(32.4,108) scale(0.9)' }, root);
    const upd = (T[sc.template] || T.cards)(content, sc);
    objs.push({ sc, svg, root, upd, tbar, op: 0 });
  });
  return objs;
}
// scene visibility/motion for time t (same maths as v1 drawFrame)
export function updateScenes(objs, data, t) {
  for (const o of objs) {
    const sc = o.sc, lt = t - sc.start, last = sc === data.scenes[data.scenes.length - 1];
    let op;
    if (t < sc.start - .35) op = 0;
    else if (t < sc.start) op = clamp((t - (sc.start - .35)) / .35) * .14;
    else op = lerp(.14, 1, clamp(lt / .28));
    if (!last && t > sc.end) op *= 1 - clamp((t - sc.end) / .25);
    o.op = op;
    if (op <= 0.001) continue;
    const z = 1 + .06 * easeOut(clamp(lt / Math.max(1, sc.dur))), lt2 = Math.max(0, lt);
    o.root.setAttribute('transform', `translate(324,385) scale(${z}) translate(-324,-385)`);
    if (o.tbar) o.tbar.setAttribute('width', 120 * easeOut(clamp(lt2 / .5)));
    o.upd(lt2);
  }
}
// caption chunks (same chunking rule as v1)
export function chunkWords(words, duration) {
  const chunks = []; let cur = [];
  const flush = () => { if (cur.length) { chunks.push(cur); cur = []; } };
  words.forEach((w, i) => { cur.push(i); const len = cur.reduce((s, k) => s + words[k].text.length, 0);
    if (/[،,.!؟?:؛…]$/.test(w.text.trim()) || cur.length >= 4 || len > 22) flush(); });
  flush();
  return chunks.map((idx, ci) => {
    const start = words[idx[0]].start, next = chunks[ci + 1] ? words[chunks[ci + 1][0]].start : duration;
    return { idx, start, end: Math.max(next, words[idx[idx.length - 1]].end + .15) };
  });
}
