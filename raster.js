// Draws the v1 look straight to a canvas: static stage, SVG scene DOM -> canvas, captions.
import { SC, chunkWords } from './scene.js';
const { C, TONES, clamp, easeOut } = SC;
const FONT = '"IBM Plex Sans Arabic","Noto Sans Arabic",sans-serif';
const W = 720, H = 1280, CARD = { x: 36, y: 116, w: 648, h: 770 };

function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function gridLines(ctx, x, y, w, h, step, color) {
  ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.beginPath();
  for (let gx = x + step - 0.5; gx < x + w; gx += step) { ctx.moveTo(gx, y); ctx.lineTo(gx, y + h); }
  for (let gy = y + step - 0.5; gy < y + h; gy += step) { ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); }
  ctx.stroke();
}
// static layers (background, grid, glow, tag, card, card grid, bar track) drawn once
export function makeBackground(seriesTag, scale) {
  const cv = document.createElement('canvas'); cv.width = W * scale; cv.height = H * scale;
  const ctx = cv.getContext('2d'); ctx.scale(scale, scale);
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  gridLines(ctx, 0, 0, W, H, 40, 'rgba(154,165,174,.055)');
  const g = ctx.createRadialGradient(360, 540, 0, 360, 540, 390);
  g.addColorStop(0, 'rgba(39,184,199,.10)'); g.addColorStop(1, 'rgba(39,184,199,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // series tag (RTL row: dot on the right, pill to its left)
  ctx.fillStyle = C.accent; ctx.beginPath(); ctx.arc(673, 80, 7, 0, Math.PI * 2); ctx.fill();
  ctx.font = `700 26px ${FONT}`; ctx.direction = 'rtl';
  const tw = ctx.measureText(seriesTag || '').width, pw = tw + 36, ph = 44;
  if (seriesTag) {
    ctx.fillStyle = C.elev; rr(ctx, 654 - pw, 80 - ph / 2, pw, ph, 22); ctx.fill();
    ctx.fillStyle = C.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(seriesTag, 654 - pw / 2, 82);
  }
  // card with shadow
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 20; ctx.fillStyle = C.card; rr(ctx, CARD.x, CARD.y, CARD.w, CARD.h, 36); ctx.fill(); ctx.restore();
  ctx.save(); rr(ctx, CARD.x, CARD.y, CARD.w, CARD.h, 36); ctx.clip(); gridLines(ctx, CARD.x, CARD.y, CARD.w, CARD.h, 36, 'rgba(154,165,174,.04)'); ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 1; rr(ctx, CARD.x + .5, CARD.y + .5, CARD.w - 1, CARD.h - 1, 36); ctx.stroke();
  ctx.fillStyle = C.elev; rr(ctx, 40, 1218, 640, 6, 3); ctx.fill();
  return cv;
}

// ---- SVG DOM -> canvas ----
function parseTransform(ctx, s) {
  if (!s) return;
  const re = /(translate|scale|rotate)\(([^)]*)\)/g; let m;
  while ((m = re.exec(s))) {
    const a = m[2].split(/[\s,]+/).filter(Boolean).map(Number);
    if (m[1] === 'translate') ctx.translate(a[0], a[1] || 0);
    else if (m[1] === 'scale') ctx.scale(a[0], a[1] === undefined ? a[0] : a[1]);
    else { const r = a[0] * Math.PI / 180; if (a.length >= 3) { ctx.translate(a[1], a[2]); ctx.rotate(r); ctx.translate(-a[1], -a[2]); } else ctx.rotate(r); }
  }
}
const num = (e, k, d = 0) => { const v = e.getAttribute(k); return v === null || v === '' ? d : +v; };
const path2dCache = new Map();
function pathOf(d) { let p = path2dCache.get(d); if (!p) { p = new Path2D(d); path2dCache.set(d, p); } return p; }
const INH = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'stroke-dasharray', 'stroke-dashoffset'];

function paintShape(ctx, e, st, alpha, pathFn) {
  const fill = st.fill, stroke = st.stroke;
  if (fill && fill !== 'none') { ctx.globalAlpha = alpha * (st['fill-opacity'] ?? 1); ctx.fillStyle = fill === 'currentColor' ? C.text : fill; pathFn('fill'); }
  if (stroke && stroke !== 'none') {
    ctx.globalAlpha = alpha * (st['stroke-opacity'] ?? 1); ctx.strokeStyle = stroke; ctx.lineWidth = +st['stroke-width'] || 1;
    ctx.lineCap = st['stroke-linecap'] || 'butt'; ctx.lineJoin = st['stroke-linejoin'] || 'miter';
    const da = st['stroke-dasharray']; if (da && da !== 'none') { ctx.setLineDash(String(da).split(/[\s,]+/).filter(Boolean).map(Number)); ctx.lineDashOffset = +st['stroke-dashoffset'] || 0; } else ctx.setLineDash([]);
    pathFn('stroke');
  }
}
function walk(ctx, node, parentSt, parentAlpha) {
  for (const e of node.children) {
    const tag = e.tagName.toLowerCase();
    const st = Object.assign({}, parentSt);
    for (const k of INH) { const v = e.getAttribute(k); if (v !== null) st[k] = v; }
    const fo = e.getAttribute('fill-opacity'); if (fo !== null) st['fill-opacity'] = +fo;
    const so = e.getAttribute('stroke-opacity'); if (so !== null) st['stroke-opacity'] = +so;
    const oa = e.getAttribute('opacity'); const alpha = parentAlpha * (oa === null ? 1 : +oa);
    if (alpha <= 0.001) continue;
    ctx.save(); parseTransform(ctx, e.getAttribute('transform'));
    if (tag === 'g') walk(ctx, e, st, alpha);
    else if (tag === 'rect') {
      const x = num(e, 'x'), y = num(e, 'y'), w = num(e, 'width'), h = num(e, 'height'), r = Math.min(num(e, 'rx', num(e, 'ry')), w / 2, h / 2);
      paintShape(ctx, e, st, alpha, mode => { ctx.beginPath(); r > 0 ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); mode === 'fill' ? ctx.fill(st['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero') : ctx.stroke(); });
    } else if (tag === 'circle' || tag === 'ellipse') {
      const cx = num(e, 'cx'), cy = num(e, 'cy'), rx = tag === 'circle' ? num(e, 'r') : num(e, 'rx'), ry = tag === 'circle' ? rx : num(e, 'ry');
      paintShape(ctx, e, st, alpha, mode => { ctx.beginPath(); ctx.ellipse(cx, cy, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2); mode === 'fill' ? ctx.fill() : ctx.stroke(); });
    } else if (tag === 'path') {
      const p = pathOf(e.getAttribute('d') || '');
      paintShape(ctx, e, st, alpha, mode => mode === 'fill' ? ctx.fill(p, st['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero') : ctx.stroke(p));
    } else if (tag === 'line') {
      const x1 = num(e, 'x1'), y1 = num(e, 'y1'), x2 = num(e, 'x2'), y2 = num(e, 'y2');
      paintShape(ctx, e, { ...st, fill: 'none' }, alpha, () => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); });
    } else if (tag === 'polyline' || tag === 'polygon') {
      const pts = (e.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
      paintShape(ctx, e, st, alpha, mode => { ctx.beginPath(); for (let i = 0; i + 1 < pts.length; i += 2) i ? ctx.lineTo(pts[i], pts[i + 1]) : ctx.moveTo(pts[i], pts[i + 1]); if (tag === 'polygon') ctx.closePath(); mode === 'fill' ? ctx.fill() : ctx.stroke(); });
    } else if (tag === 'text') {
      const sz = num(e, 'font-size', 16), anchor = e.getAttribute('text-anchor') || 'start';
      ctx.font = `${e.getAttribute('font-weight') || 400} ${sz}px ${FONT}`; ctx.direction = 'rtl';
      ctx.textAlign = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left'; ctx.textBaseline = 'middle';
      ctx.globalAlpha = alpha; ctx.fillStyle = e.getAttribute('fill') || st.fill || '#000';
      ctx.fillText(e.textContent, num(e, 'x'), num(e, 'y') + sz * 0.04);
    }
    ctx.restore();
  }
}

export class Rasteriser {
  constructor(canvas, data, sceneObjs) {
    this.cv = canvas; this.ctx = canvas.getContext('2d', { alpha: false }); this.scale = canvas.width / W;
    this.data = data; this.objs = sceneObjs; this.bg = makeBackground(data.seriesTag, this.scale);
    this.chunks = chunkWords(data.words, data.duration);
    this.wordW = null;
  }
  measure() { // word widths for caption layout
    const c = this.ctx; c.save(); c.font = `700 58px ${FONT}`; c.direction = 'rtl';
    this.wordW = this.data.words.map(w => c.measureText(w.text).width); c.restore();
  }
  drawFrame(t) {
    const ctx = this.ctx, D = this.data; if (!this.wordW) this.measure();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.drawImage(this.bg, 0, 0);
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    // scenes, clipped to the card
    ctx.save(); rr(ctx, CARD.x, CARD.y, CARD.w, CARD.h, 36); ctx.clip(); ctx.translate(CARD.x, CARD.y);
    for (const o of this.objs) if (o.op > 0.001) walk(ctx, o.svg, { fill: 'black', stroke: 'none' }, o.op);
    ctx.restore(); ctx.globalAlpha = 1;
    // progress bar (fills from the right, like RTL)
    const pct = clamp(t / D.duration); ctx.fillStyle = C.accent; if (pct > 0) { const bw = Math.max(6, 640 * pct); rr(ctx, 680 - bw, 1218, bw, 6, 3); ctx.fill(); }
    this.captions(ctx, t);
  }
  captions(ctx, t) {
    const D = this.data;
    for (const c of this.chunks) {
      if (!(t >= c.start - .06 && t < c.end)) continue;
      const fade = Math.min(1, (t - (c.start - .06)) / .1);
      // layout: words are inline-blocks with 8px side margins, wrapped at 640px, centred, RTL (first word on the right)
      const lines = []; let cur = [], curW = 0;
      for (const i of c.idx) { const w = this.wordW[i] + 16; if (cur.length && curW + w > 640) { lines.push(cur); cur = []; curW = 0; } cur.push(i); curW += w; }
      if (cur.length) lines.push(cur);
      const LH = 58 * 1.55;
      lines.forEach((ln, li) => {
        const total = ln.reduce((s, i) => s + this.wordW[i] + 16, 0); let xr = 360 + total / 2; const top = 920 + li * LH;
        for (const i of ln) {
          const ww = this.wordW[i], bx = xr - 8 - ww, cx = bx + ww / 2, cy = top + LH / 2;
          xr -= ww + 16;
          const w = D.words[i], lit = t >= w.start; let color = 'rgba(154,165,174,.42)', sc = 1, ul = false;
          if (lit) { const p = clamp((t - w.start) / .18), tone = D.tones[i]; color = tone && tone !== 'underline' ? TONES[tone] : C.text; sc = 1 + .12 * (1 - easeOut(p)); ul = tone === 'underline'; }
          ctx.save(); ctx.globalAlpha = fade; ctx.translate(cx, top + LH * .7); ctx.scale(sc, sc); ctx.translate(-cx, -(top + LH * .7));
          ctx.font = `700 58px ${FONT}`; ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color;
          ctx.fillText(w.text, cx, cy + 3);
          if (ul) { ctx.fillStyle = C.accent; ctx.fillRect(bx, top + LH - 4, ww, 5); }
          ctx.restore();
        }
      });
    }
    ctx.globalAlpha = 1;
  }
}
