// Browser port of the Reel Studio v1 libs: icons, storyboard repair, character alignment, LLM/ElevenLabs/Deepgram clients, SFX.
// ---- icons ----
let LIB = null;
export async function loadIcons() { if (!LIB) { const parts = await Promise.all(Array.from({length:7},(_,i)=>fetch(new URL('./icons-'+(i+1)+'.json', import.meta.url)).then(r=>r.json()))); LIB = {_licenses: parts[0]._licenses, icons: Object.assign({}, ...parts.map(p=>p.icons))}; } return LIB; }
function lib() { if (!LIB) throw new Error('icons not loaded'); return LIB; }
const SYN = { organ: 'heart-organ', cell: 'cell', virus: 'virus', bacteria: 'bacteria', gene: 'dna', energy: 'bolt', electricity: 'bolt', power: 'bolt', fire: 'flame', water: 'drop', blood: 'blood-drop', bone: 'bone', muscle: 'arm', sleep: 'moon', time: 'clock', hormone: 'molecule', protein: 'molecule', oxygen: 'wind', air: 'wind', food: 'apple', sugar: 'cube', temperature: 'temperature', heat: 'flame', cold: 'snowflake', light: 'bulb', sun: 'sun', earth: 'world', space: 'planet', star: 'star', stress: 'mood-sad', pain: 'bandage', medicine: 'pill', pills: 'pill', germ: 'bacteria', immune: 'shield', shield: 'shield', signal: 'wave', neuron: 'nerve', nerves: 'nerve', lung: 'lungs', kidney: 'kidneys', skin: 'hand-finger', sound: 'volume', speed: 'gauge', chart: 'chart-bar', clock: 'clock', question: 'question', brain: 'brain', heart: 'heart-organ', eye: 'eye' };
const sing = w => w.replace(/ies$/, 'y').replace(/s$/, '');
export function resolveIcon(name) {
  const L = lib().icons; let q = String(name || '').toLowerCase().trim().replace(/[^a-z0-9\- ]+/g, '').replace(/\s+/g, '-');
  if (!q) return 'atom';
  const cands = [q, sing(q), SYN[q], SYN[sing(q)]].filter(Boolean);
  for (const c of cands) { if (L[c]) return c; if (L['t-' + c]) return 't-' + c; if (L['h-' + c]) return 'h-' + c; }
  let best = null, bs = 0;
  for (const [k, v] of Object.entries(L)) {
    if (k === '_licenses') continue;
    let s = 0; const kk = k.replace(/^[th]-/, ''), tags = (v.g || '').split(',');
    if (kk.startsWith(q + '-') || kk.endsWith('-' + q)) s = 5; else if (kk.includes(q)) s = 3;
    else if (tags.includes(q)) s = 2.5; else if (tags.some(t => t.includes(q) && q.length > 3)) s = 1;
    if (s) { s += v.l === 'handdrawn' ? .6 : v.l === 'health' ? .3 : 0; s -= kk.length / 100; }
    if (s > bs) { bs = s; best = k; }
  }
  return best || 'atom';
}
export function iconsFor(keys) {
  const L = lib().icons, out = { __fallback: { vb: '0 0 24 24', k: 's', d: L.atom.d } };
  for (const k of new Set(keys)) if (L[k]) out[k] = { vb: L[k].vb, k: L[k].k, d: L[k].d, l: L[k].l };
  return out;
}
// ---- storyboard ----
// Prompts, validation and repair for the storyboard stage.
export const TYPES = ['intro', 'question', 'concept', 'process', 'compare', 'stat', 'recap'];
export const TEMPLATES = ['body', 'zoom', 'flow', 'cycle', 'timeline', 'chart', 'layers', 'cards', 'meter'];
export const ALLOWED = {
  intro: ['intro'], question: ['question'],
  concept: ['body', 'zoom', 'layers', 'cards'], process: ['flow', 'cycle', 'timeline', 'zoom'],
  compare: ['cards', 'chart', 'layers'], stat: ['chart', 'meter'], recap: ['cards', 'flow', 'layers'],
};
export const MIN_ITEMS = { intro: 1, question: 1, body: 1, zoom: 2, flow: 2, cycle: 3, timeline: 2, chart: 2, layers: 2, cards: 1, meter: 1 };
export const TONES = ['accent', 'blue', 'good', 'warn', 'underline'];
export const MIN_SCENE_SEC = 1.7;

export function numberedWords(words) { return words.map((w, i) => `${i}:${w.text}`).join(' '); }

export function storyboardPrompt(words, duration) {
  return [
    { role: 'system', content: `You are a storyboard director for short vertical Arabic science explainer reels (dark technical illustration style). Reply with ONE JSON object only, no markdown, no commentary.
Schema: {"scenes":[{"type":"intro|question|concept|process|compare|stat|recap","template":"body|zoom|flow|cycle|timeline|chart|layers|cards|meter (intro/question use their own)","at":<wordIndex where scene starts>,"title":"short Arabic title (max 5 words)","items":[{"icon":"simple English noun","label":"short Arabic label (max 3 words)","value":"optional number/text","at":<optional wordIndex>}],"value":<optional number 0-100 for meter>,"unit":"optional"}],"accents":[[wordIndex,"accent|blue|good|warn|underline"]]}
Rules: first scene = intro at word 0 (hook). The «عارف ليه؟» line = a question scene. Then concept/process/compare/stat scenes, last scene recap. Scene length >= 2 seconds (~5 words). Total video ${duration.toFixed(1)}s, ${words.length} words. Never use the same template 3 times in a row. Templates: body = an organ inside a body outline (items[0].icon = organ name like heart/lungs/brain); zoom = macro to micro nested levels (2-4 items); flow = A to B to C (2-4 items); cycle = loop (3-5 items); timeline = events with value as time label; chart = bars, items need numeric value; layers = stacked layers; cards = 2-4 cards; meter = gauge, value 0-100, unit. Icons: simple English nouns (heart, lungs, brain, sugar, battery, cell, dna...). accents: 3-8 important words (tone warn only for danger/warnings). Keep Arabic labels short.` },
    { role: 'user', content: `Words (index:word):\n${numberedWords(words)}` },
  ];
}
export function reviewPrompt(words, duration, board) {
  return [
    { role: 'system', content: `You are a critical editor reviewing a storyboard JSON for a ${duration.toFixed(1)}s vertical Arabic science reel. Improve weak scene choices: wrong template for the content, missing visual metaphor, repeated templates, scene starts that do not match the spoken words, vague icons. Keep the same JSON schema. Reply with ONE complete improved JSON object only, no commentary.` },
    { role: 'user', content: `Words (index:word):\n${numberedWords(words)}\n\nCurrent storyboard:\n${JSON.stringify(board)}` },
  ];
}
export function extractJson(text) {
  const t = String(text).replace(/```(?:json)?/gi, '');
  const a = t.indexOf('{'); if (a < 0) throw new Error('no JSON object in LLM answer');
  let depth = 0, inStr = false, esc = false;
  for (let i = a; i < t.length; i++) {
    const c = t[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return JSON.parse(t.slice(a, i + 1)); }
  }
  throw new Error('unterminated JSON in LLM answer');
}
const str = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function repairStoryboard(raw, words, duration) {
  const notes = [], N = words.length; raw = raw && typeof raw === 'object' ? raw : {};
  let list = (Array.isArray(raw.scenes) ? raw.scenes : []).filter(s => s && typeof s === 'object');
  if (!list.length) notes.push('no scenes from LLM: built a fallback storyboard');
  let scenes = list.map(s => {
    let type = String(s.type || '').toLowerCase(); if (!TYPES.includes(type)) { notes.push(`unknown type "${type}" -> concept`); type = 'concept'; }
    let at = Math.round(Number(s.at)); if (!Number.isFinite(at)) at = 0; at = Math.min(N - 1, Math.max(0, at));
    const items = (Array.isArray(s.items) ? s.items : []).filter(x => x && typeof x === 'object').slice(0, 6).map(x => ({
      icon: str(x.icon, 30).toLowerCase() || 'atom', label: str(x.label, 28), value: x.value === undefined || x.value === null ? '' : str(x.value, 14),
      ...(Number.isInteger(x.at) && x.at >= 0 && x.at < N ? { at: x.at } : {}) }));
    return { type, template: String(s.template || '').toLowerCase(), at, title: str(s.title, 44), items, value: s.value === undefined ? undefined : Number(s.value), unit: str(s.unit, 8) };
  });
  scenes.sort((a, b) => a.at - b.at);
  // drop duplicate starts, drop scenes that are too short
  const t0 = i => words[i]?.start ?? 0, kept = [];
  for (const s of scenes) { if (kept.length && s.at <= kept[kept.length - 1].at) { notes.push(`dropped duplicate start at ${s.at}`); continue; } kept.push(s); }
  scenes = [];
  for (let i = 0; i < kept.length; i++) {
    const s = kept[i];
    if (scenes.length && t0(s.at) - t0(scenes[scenes.length - 1].at) < MIN_SCENE_SEC) { notes.push(`dropped too-short scene before word ${s.at}`); continue; }
    scenes.push(s);
  }
  while (scenes.length > 1 && duration - t0(scenes[scenes.length - 1].at) < MIN_SCENE_SEC) { notes.push('dropped too-short last scene'); scenes.pop(); }
  const maxScenes = Math.max(2, Math.floor(duration / 2.2)); while (scenes.length > maxScenes) { notes.push('too many scenes: dropped one'); scenes.splice(scenes.length - 2, 1); }
  // first scene = intro at 0
  if (!scenes.length || scenes[0].at !== 0) {
    scenes.unshift({ type: 'intro', template: 'intro', at: 0, title: scenes[0]?.title ? '' : str(words.slice(0, 4).map(w => w.text).join(' '), 40), items: [{ icon: 'atom', label: '', value: '' }] });
    notes.push('inserted intro at word 0');
    if (scenes.length > 1 && t0(scenes[1].at) - 0 < MIN_SCENE_SEC) { notes.push('dropped scene too close to inserted intro'); scenes.splice(1, 1); }
  } else if (scenes[0].type !== 'intro') { scenes[0].type = 'intro'; notes.push('first scene forced to intro'); }
  if (scenes[0].type === 'intro') scenes[0].template = 'intro';
  // template validation per scene
  scenes.forEach((s, i) => {
    const al = ALLOWED[s.type];
    if (!al.includes(s.template)) { const d = al[0]; if (s.template) notes.push(`scene ${i}: template "${s.template}" not valid for ${s.type} -> ${d}`); s.template = d; }
    if (!s.title) s.title = s.items[0]?.label || str(words.slice(s.at, s.at + 3).map(w => w.text).join(' '), 30);
    if (!s.items.length) s.items = [{ icon: s.type === 'question' ? 'question' : 'atom', label: s.title, value: '' }];
  });
  // item-count sanity: switch to a fitting template
  const fit = s => { const need = MIN_ITEMS[s.template] || 1; return s.items.length >= need; };
  scenes.forEach((s, i) => {
    if (fit(s) || s.type === 'intro' || s.type === 'question') return;
    const alt = ALLOWED[s.type].find(t => MIN_ITEMS[t] <= s.items.length) || 'cards';
    notes.push(`scene ${i}: not enough items for ${s.template} -> ${alt}`); s.template = alt;
  });
  // no template three times in a row
  const pick = (s, avoid) => ALLOWED[s.type].find(t => !avoid.includes(t) && MIN_ITEMS[t] <= s.items.length) || (TEMPLATES.find(t => !avoid.includes(t) && MIN_ITEMS[t] <= s.items.length && ALLOWED.concept.concat(ALLOWED.process, ALLOWED.compare, ALLOWED.stat).includes(t)));
  for (let i = 2; i < scenes.length; i++) if (scenes[i].template === scenes[i - 1].template && scenes[i].template === scenes[i - 2].template) {
    const alt = pick(scenes[i], [scenes[i].template, scenes[i + 1]?.template].filter(Boolean)) || pick(scenes[i], [scenes[i].template]);
    if (alt) { notes.push(`scene ${i}: template ${scenes[i].template} 3x in a row -> ${alt}`); scenes[i].template = alt; if (!ALLOWED[scenes[i].type].includes(alt)) scenes[i].type = 'concept'; }
  }
  // chart/meter data
  scenes.forEach(s => {
    if (s.template === 'chart') s.items.forEach((it, i) => { if (!Number.isFinite(+it.value) || it.value === '') it.value = String((i + 1) * 10); });
    if (s.template === 'meter') { if (!Number.isFinite(s.value)) s.value = Number.isFinite(+s.items[0].value) && s.items[0].value !== '' ? +s.items[0].value : 50; s.value = Math.min(100, Math.max(0, s.value)); } else if (!Number.isFinite(s.value)) delete s.value;
    s.items.forEach(it => { it.iconKey = resolveIcon(it.icon); });
    if (s.template === 'body') s.organ = s.items[0].icon;
  });
  // accents
  const seen = new Set(), accents = [];
  for (const a of Array.isArray(raw.accents) ? raw.accents : []) {
    if (!Array.isArray(a)) continue; const i = Math.round(Number(a[0])); let tone = String(a[1] || 'accent').toLowerCase();
    if (!Number.isFinite(i) || i < 0 || i >= N || seen.has(i)) { notes.push('dropped invalid accent'); continue; }
    if (!TONES.includes(tone)) tone = 'accent'; seen.add(i); accents.push([i, tone]);
  }
  accents.sort((a, b) => a[0] - b[0]);
  return { scenes, accents, notes };
}
// Scene timing from word timings.
export function timeScenes(board, words, duration) {
  const sc = board.scenes.map((s, i) => ({ ...s, start: i === 0 ? 0 : words[s.at].start }));
  sc.forEach((s, i) => { s.end = i < sc.length - 1 ? sc[i + 1].start : duration; s.items = s.items.map(it => ({ ...it, rt: it.at != null && words[it.at] ? Math.max(0, words[it.at].start - s.start) : undefined })); });
  return sc;
}
// ---- align ----
// Align timed words/characters onto the script's own tokens with character-level LCS.
const TASHKEEL = /[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g;
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export function normChar(c) {
  c = c.toLowerCase().replace(TASHKEEL, '');
  if (!c) return '';
  if ('أإآٱ'.includes(c)) return 'ا';
  if (c === 'ى' || c === 'ئ') return 'ي';
  if (c === 'ة') return 'ه';
  if (c === 'ؤ') return 'و';
  const d = AR_DIGITS.indexOf(c); if (d >= 0) return String(d);
  return /[\p{L}\p{N}]/u.test(c) ? c : '';
}
export function tokenize(script) {
  const raw = String(script).split(/\s+/).filter(Boolean), toks = [];
  for (const t of raw) {
    const norm = [...t].map(normChar).join('');
    if (!norm && toks.length) toks[toks.length - 1].text += ' ' + t; else if (norm) toks.push({ text: t, norm });
  }
  return toks;
}
export function charsFromWords(words) { // distribute chars evenly inside each timed word
  const out = [];
  for (const w of words) {
    const cs = [...w.text]; const n = Math.max(1, cs.length), d = (w.end - w.start) / n;
    cs.forEach((c, i) => out.push({ c, s: w.start + i * d, e: w.start + (i + 1) * d }));
    out.push({ c: ' ', s: w.end, e: w.end });
  }
  return out;
}
export function align(script, timedChars) {
  const toks = tokenize(script);
  const A = []; toks.forEach((t, ti) => [...t.norm].forEach(c => A.push({ c, ti })));
  const B = []; timedChars.forEach(x => { const n = normChar(x.c); if (n) B.push({ c: n, s: x.s, e: x.e }); });
  const n = A.length, m = B.length, W = m + 1, dp = new Uint16Array((n + 1) * W);
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
    dp[i * W + j] = A[i - 1].c === B[j - 1].c ? dp[(i - 1) * W + j - 1] + 1 : Math.max(dp[(i - 1) * W + j], dp[i * W + j - 1]);
  const match = new Array(n).fill(-1); let i = n, j = m;
  while (i > 0 && j > 0) {
    if (A[i - 1].c === B[j - 1].c && dp[i * W + j] === dp[(i - 1) * W + j - 1] + 1) { match[i - 1] = j - 1; i--; j--; }
    else if (dp[(i - 1) * W + j] >= dp[i * W + j - 1]) i--; else j--;
  }
  const words = toks.map(t => ({ text: t.text, start: null, end: null, hit: 0, len: t.norm.length }));
  A.forEach((a, k) => { const w = words[a.ti]; if (match[k] < 0) return; const b = B[match[k]]; w.hit++; w.start = w.start === null ? b.s : Math.min(w.start, b.s); w.end = w.end === null ? b.e : Math.max(w.end, b.e); });
  // fill unmatched tokens by interpolation
  const total = B.length ? B[B.length - 1].e : 0;
  for (let k = 0; k < words.length; k++) {
    if (words[k].start !== null) continue;
    let a = k - 1; while (a >= 0 && words[a].start === null) a--; let b = k + 1; while (b < words.length && words[b].start === null) b++;
    const t0 = a >= 0 ? words[a].end : 0, t1 = b < words.length ? words[b].start : Math.max(total, t0 + .3);
    const run = words.slice(a + 1, b), L = run.reduce((s, w) => s + w.len, 0) || 1; let cur = t0;
    for (const w of run) { w.start = cur; w.end = cur + (t1 - t0) * w.len / L; cur = w.end; w.interp = true; }
    k = b - 1;
  }
  let prev = 0;
  for (const w of words) { w.start = Math.max(w.start, prev); w.end = Math.max(w.end, w.start + .08); prev = w.start; w.cov = +(w.hit / w.len).toFixed(2); w.weak = !!w.interp || w.cov < .6; delete w.hit; delete w.len; delete w.interp; w.start = +w.start.toFixed(3); w.end = +w.end.toFixed(3); }
  const matched = match.filter(x => x >= 0).length;
  return { words, coverage: n ? +(matched / n).toFixed(3) : 0, weak: words.map((w, i) => w.weak ? i : -1).filter(i => i >= 0) };
}
// ---- llm ----
// OpenAI-compatible streaming chat client (FreeLLMAPI or any other base URL).
export class ThinkStripper {
  constructor() { this.buf = ''; this.inThink = false; }
  push(s) {
    this.buf += s; let out = '';
    for (;;) {
      if (this.inThink) {
        const i = this.buf.indexOf('</think>');
        if (i < 0) { this.buf = this.buf.slice(Math.max(0, this.buf.length - 8)); return out; }
        this.buf = this.buf.slice(i + 8); this.inThink = false;
      } else {
        const i = this.buf.indexOf('<think>');
        if (i >= 0) { out += this.buf.slice(0, i); this.buf = this.buf.slice(i + 7); this.inThink = true; continue; }
        let keep = 0; for (let k = Math.min(6, this.buf.length); k > 0; k--) if ('<think>'.startsWith(this.buf.slice(-k))) { keep = k; break; }
        out += this.buf.slice(0, this.buf.length - keep); this.buf = this.buf.slice(this.buf.length - keep); return out;
      }
    }
  }
  end() { const r = this.inThink ? '' : this.buf; this.buf = ''; return r; }
}
export function stripThink(s) {
  let t = String(s).replace(/<think>[\s\S]*?<\/think>/g, '');
  if (t.includes('</think>')) t = t.slice(t.lastIndexOf('</think>') + 8);
  return t.replace(/<think>[\s\S]*$/, '').trim();
}
export async function streamChat({ baseUrl, key, model, messages, temperature = 0.8, onToken, signal }) {
  const url = baseUrl.replace(/\/+$/, '') + '/chat/completions';
  const headers = { 'content-type': 'application/json' }; if (key) headers.authorization = 'Bearer ' + key;
  const r = await fetch(url, { method: 'POST', headers, signal, body: JSON.stringify({ model: model || 'auto', messages, temperature, stream: true }) });
  if (!r.ok) throw new Error(`LLM HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const ct = r.headers.get('content-type') || '';
  const strip = new ThinkStripper(); let raw = '', clean = '';
  const emit = d => { if (!d) return; raw += d; const c = strip.push(d); if (c) { clean += c; onToken?.(c); } };
  if (!ct.includes('text/event-stream')) { // non-streaming fallback
    const j = await r.json(); emit(j.choices?.[0]?.message?.content || '');
  } else {
    const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i; while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue; const p = line.slice(5).trim(); if (p === '[DONE]') continue;
        try { const d = JSON.parse(p).choices?.[0]?.delta?.content; if (d) emit(d); } catch {}
      }
    }
  }
  const tail = strip.end(); if (tail) { clean += tail; onToken?.(tail); }
  return stripThink(raw) || clean.trim();
}
// ---- voice / timing APIs ----
const h = (key) => ({ 'xi-api-key': key });
export async function listVoices({ baseUrl, key }) {
  const r = await fetch(baseUrl.replace(/\/+$/, '') + '/v1/voices', { headers: h(key) });
  if (!r.ok) throw new Error(`ElevenLabs voices HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  return (j.voices || []).map(v => ({ id: v.voice_id, name: v.name, category: v.category, labels: v.labels || {} }));
}
export async function tts({ baseUrl, key, voiceId, model, text, signal }) {
  const url = `${baseUrl.replace(/\/+$/, '')}/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`;
  const r = await fetch(url, { method: 'POST', signal, headers: { ...h(key), 'content-type': 'application/json' },
    body: JSON.stringify({ text, model_id: model || 'eleven_multilingual_v2', voice_settings: { stability: .5, similarity_boost: .75, style: .15, use_speaker_boost: true } }) });
  if (!r.ok) throw new Error(`ElevenLabs TTS HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json(), a = j.alignment || j.normalized_alignment;
  if (!j.audio_base64 || !a) throw new Error('ElevenLabs response has no audio_base64/alignment');
  const chars = a.characters.map((c, i) => ({ c, s: a.character_start_times_seconds[i], e: a.character_end_times_seconds[i] }));
  const bin = atob(j.audio_base64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return { audio: new Blob([u8], { type: 'audio/mpeg' }), chars };
}
export async function deepgramWords({ baseUrl, key, blob, signal }) {
  const url = baseUrl.replace(/\/+$/, '') + '/v1/listen?model=nova-3&language=ar&punctuate=true&smart_format=false';
  const r = await fetch(url, { method: 'POST', signal, headers: { authorization: 'Token ' + key, 'content-type': blob.type || 'audio/mpeg' }, body: blob });
  if (!r.ok) throw new Error(`Deepgram HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json(), w = j.results?.channels?.[0]?.alternatives?.[0]?.words || [];
  return w.map(x => ({ text: x.punctuated_word || x.word, start: x.start, end: x.end }));
}
// Soft synthesized whoosh + tick on scene cuts (deterministic). Returns mono Float32Array.
export function buildSfx(cuts, totalSec, sr = 44100) {
  const n = Math.ceil(totalSec * sr), buf = new Float32Array(n); let seed = 1337;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296 * 2 - 1;
  for (const t of cuts) {
    const t0 = Math.max(0, t - 0.18), dur = 0.34; let lp = 0;
    for (let i = 0; i < dur * sr; i++) {
      const idx = Math.floor(t0 * sr) + i; if (idx >= n) break; const p = i / (dur * sr);
      const env = Math.sin(Math.PI * p) ** 2, cutoff = 0.02 + 0.30 * p * p; lp += cutoff * (rnd() - lp);
      buf[idx] += lp * env * 1.6;
    }
    const k0 = Math.floor(t * sr);
    for (let i = 0; i < 0.05 * sr; i++) { const idx = k0 + i; if (idx >= n) break; buf[idx] += Math.sin(2 * Math.PI * 2400 * i / sr) * Math.exp(-i / (0.008 * sr)) * 0.5; }
  }
  return buf;
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export class Cancelled extends Error { constructor() { super('cancelled'); this.cancelled = true; } }
export function parseScript(text, topic) {
  const m = text.match(/^\s*\**\s*(TITLE|SCRIPT|SOURCES)\s*\**\s*:\**/gim);
  if (!m) return { title: topic, text: text.trim(), sources: '' };
  const sec = {}; const re = /^\s*\**\s*(TITLE|SCRIPT|SOURCES)\s*\**\s*:\**[ \t]*/gim; let a, last = null, lastIdx = 0;
  while ((a = re.exec(text))) { if (last) sec[last] = text.slice(lastIdx, a.index).trim(); last = a[1].toUpperCase(); lastIdx = re.lastIndex; }
  if (last) sec[last] = text.slice(lastIdx).trim();
  const clean = s => (s || '').replace(/```/g, '').replace(/\*\*/g, '').trim();
  return { title: clean(sec.TITLE) || topic, text: clean(sec.SCRIPT) || text.trim(), sources: clean(sec.SOURCES) };
}
export const SCRIPT_STYLE = "# دليل أسلوب السكريبت (سلسلة «عارف ليه؟»)\n\nده الملف اللي بيتبعت للـ LLM كتعليمات النظام في مرحلة السكريبت. تقدر تعدّله.\n\n## الصوت واللهجة\n- مصري عامّي بسيط، زي ما واحد صاحبك بيشرحلك. من غير فصحى تقيلة.\n- المصطلحات العلمية الإنجليزي تفضل بالإنجليزي زي ما هي: DNA, neuron, insulin, cortisol, oxygen.\n- جمل قصيرة. سطر = فكرة واحدة. مفيش جملة أطول من ١٢ كلمة.\n\n## البنية\n1. **Hook**: جملة أولى صادمة أو فضولية في أقل من ٣ ثواني.\n2. **السؤال الثابت**: «عارف ليه؟» بالنص ده بالظبط، بعد الهوك مباشرة.\n3. **الشرح**: فكرة علمية واحدة بس، مع **تشبيه واحد بسيط** من الحياة اليومية. سطور قصيرة.\n4. **Recap**: ملخص في جملة أو اتنين، وآخر سطر يقفل الفكرة.\n\n## قواعد\n- الطول المستهدف: حوالي 2.6 كلمة في الثانية (يعني 10 ثواني ≈ 26 كلمة، 60 ثانية ≈ 156 كلمة).\n- من غير إيموجي، من غير ترقيم أو نقاط، من غير توجيهات تصوير.\n- من غير أرقام كتيرة. لو رقم لازم، اكتبه بالحروف زي ما بتنطقه.\n- معلومة صحيحة علميًا. لو مش متأكد، اكتب الصياغة الحذرة.\n\n## شكل الإخراج (بالظبط)\n```\nTITLE: عنوان قصير\nSCRIPT:\nنص السكريبت هنا، سطر لكل جملة.\nSOURCES:\n- مصدر أو اتنين (اسم الجهة/الموقع)\n```\n";
