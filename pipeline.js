// The 5-stage pipeline (script -> voice -> timing -> storyboard -> render), ported from the v1 server to run in the browser.
import { getSettings, putProject, allProjects, delProject, putBlob, getBlob, delBlob } from './db.js';
import { uid, Cancelled, streamChat, tts, deepgramWords, align, charsFromWords, tokenize, storyboardPrompt, reviewPrompt, extractJson, repairStoryboard, timeScenes, parseScript, SCRIPT_STYLE, loadIcons, iconsFor } from './core.js';
import { renderReel } from './encode.js';

export const STAGES = ['script', 'voice', 'timing', 'storyboard', 'render'];
export const LENGTHS = [10, 20, 30, 45, 60];
const WPS = 2.6, TAIL = 0.5;
export const projects = new Map();
export const ev = { state: () => {}, log: () => {}, llm: () => {}, progress: () => {}, frame: () => {} }; // UI hooks
const blank = () => ({ status: 'idle', log: [] });
const save = p => putProject(p).catch(() => {});
function pushState(p) { save(p); ev.state(p); }
function log(p, stage, line) { const l = p.stages[stage].log; l.push(`${new Date().toLocaleTimeString('en-GB')} ${line}`); if (l.length > 300) l.shift(); ev.log(p, stage, line); }

export async function loadAll() {
  for (const p of await allProjects()) { for (const s of STAGES) if (p.stages[s].status === 'running') { p.stages[s].status = 'error'; p.stages[s].error = 'interrupted'; p.stages[s].log.push('interrupted (page was closed or reloaded)'); } projects.set(p.id, p); }
}
export const list = () => [...projects.values()].sort((a, b) => b.createdAt - a.createdAt);
export function create({ topic, lengthSec = 10, approvals = {}, voiceMode = 'tts', scriptText = '', voiceId = '', autostart = true }) {
  topic = String(topic || '').trim(); if (!topic) throw new Error('اكتب الموضوع');
  lengthSec = LENGTHS.includes(+lengthSec) ? +lengthSec : 10;
  const id = uid(), p = { id, topic, lengthSec, createdAt: Date.now(), voiceMode: voiceMode === 'upload' ? 'upload' : 'tts', voiceId: String(voiceId || ''), scriptText: String(scriptText || ''),
    approvals: Object.fromEntries(STAGES.map(s => [s, approvals[s] === 'wait' ? 'wait' : 'auto'])), stages: Object.fromEntries(STAGES.map(s => [s, blank()])), started: false };
  projects.set(id, p); pushState(p); if (autostart) start(id); return p;
}
export async function remove(id) { const p = projects.get(id); if (!p) return; p.ctrl?.abort(); projects.delete(id); await delProject(id); }
export function setApprovals(id, a) { const p = projects.get(id); for (const s of STAGES) if (a[s]) p.approvals[s] = a[s] === 'wait' ? 'wait' : 'auto'; pushState(p); }
export function start(id) { const p = projects.get(id); p.started = true; advance(p); }
function advance(p) {
  if (!p.started || p.ctrl) return;
  for (const s of STAGES) { const st = p.stages[s].status; if (st === 'done') continue; if (st === 'idle') return void runStage(p, s); return; }
}
function reset(p, from) { for (const s of STAGES.slice(STAGES.indexOf(from))) { p.stages[s].status = 'idle'; delete p.stages[s].error; } }
export function rerun(id, stage) {
  const p = projects.get(id); if (p.ctrl) throw new Error('فيه مرحلة شغالة: الغيها الأول');
  reset(p, stage); p.started = true; p.stages[stage].log = []; pushState(p); advance(p);
}
export function approve(id, stage) {
  const p = projects.get(id), st = p.stages[stage]; if (st.status !== 'review') throw new Error('المرحلة مش مستنية موافقة');
  st.status = 'done'; log(p, stage, 'approved'); pushState(p); advance(p);
}
export function cancel(id) { projects.get(id)?.ctrl?.abort(); }
export function edit(id, stage, data) {
  const p = projects.get(id); if (p.ctrl) throw new Error('فيه مرحلة شغالة: الغيها الأول');
  if (stage === 'script') {
    const text = String(data.text ?? '').trim(); if (!text) throw new Error('السكريبت فاضي');
    p.script = { ...(p.script || {}), title: String(data.title ?? p.script?.title ?? p.topic), text, sources: data.sources ?? p.script?.sources ?? '', edited: true };
  } else if (stage === 'storyboard') {
    if (!p.timing) throw new Error('شغّل مرحلة التوقيت الأول');
    p.storyboard = { ...repairStoryboard(data, p.timing.words, p.voice.duration + TAIL), edited: true };
  } else throw new Error('المرحلة دي مش قابلة للتعديل');
  reset(p, STAGES[STAGES.indexOf(stage) + 1]); p.stages[stage].status = 'review'; log(p, stage, 'edited by user: awaiting approval'); pushState(p);
}
export async function saveUpload(id, file) {
  const p = projects.get(id); await putBlob(id, 'upload', file); p.upload = { name: file.name, type: file.type || 'audio/mpeg' }; p.voiceMode = 'upload'; pushState(p);
}
async function runStage(p, stage) {
  const st = p.stages[stage], ctrl = new AbortController(); p.ctrl = ctrl; st.status = 'running'; delete st.error; pushState(p);
  const L = line => log(p, stage, line);
  let wl = null; try { wl = await navigator.wakeLock?.request('screen'); } catch {}
  try {
    await STAGE_FN[stage](p, { L, signal: ctrl.signal, settings: getSettings(), progress: (pct, extra) => ev.progress(p, stage, pct, extra) });
    st.status = p.approvals[stage] === 'wait' ? 'review' : 'done'; L(st.status === 'review' ? 'done: waiting for your approval' : 'done');
  } catch (e) {
    if (e.cancelled || ctrl.signal.aborted) { st.status = 'idle'; L('cancelled'); }
    else { st.status = 'error'; st.error = String(e.message || e); L('ERROR: ' + st.error); }
  } finally { p.ctrl = null; try { await wl?.release(); } catch {} pushState(p); }
  if (st.status === 'done') advance(p);
}
const need = (v, msg) => { if (!v) throw new Error(msg); return v; };
const llmCfg = s => ({ baseUrl: need(s.llmBaseUrl, 'اكتب رابط الـ LLM (Base URL) في الإعدادات'), key: s.llmKey, model: need(s.llmModel, 'اكتب اسم الموديل في الإعدادات') });
async function audioDuration(blob) { const ctx = new OfflineAudioContext(1, 1, 44100); return (await ctx.decodeAudioData(await blob.arrayBuffer())).duration; }

const STAGE_FN = {
  async script(p, { L, signal, settings }) {
    if (p.scriptText.trim()) { p.script = { title: p.topic, text: p.scriptText.trim(), sources: '', edited: true }; L('using the script text you supplied (no LLM call)'); return; }
    const n = Math.round(p.lengthSec * WPS), c = llmCfg(settings); L(`asking the LLM (${c.baseUrl}) for ~${n} words`);
    const text = await streamChat({ ...c, signal, messages: [{ role: 'system', content: SCRIPT_STYLE }, { role: 'user', content: `الموضوع: ${p.topic}\nالمدة: ${p.lengthSec} ثانية = حوالي ${n} كلمة بالظبط (±10%).\nاكتب TITLE / SCRIPT / SOURCES.` }], onToken: t => ev.llm(p, 'script', t) });
    p.script = parseScript(text, p.topic); const wc = tokenize(p.script.text).length;
    L(`script: ${wc} words (target ${n})`); if (Math.abs(wc - n) > n * .35) L(`warning: length is far from the target of ${n} words`);
    if (!wc) throw new Error('the LLM returned an empty script');
  },
  async voice(p, { L, signal, settings }) {
    delete p.voice; delete p.chars; await delBlob(p.id, 'voice');
    if (p.voiceMode === 'upload') {
      const up = await getBlob(p.id, 'upload'); need(up, 'مفيش ملف صوت. ارفع ملف أو غيّر لـ ElevenLabs.'); L(`decoding uploaded voice-over (${p.upload.name})`);
      const blob = new Blob([up], { type: p.upload.type }); p.voice = { source: 'upload', duration: await audioDuration(blob) }; await putBlob(p.id, 'voice', blob);
    } else {
      const voiceId = p.voiceId || settings.elevenVoiceId; need(settings.elevenKey, 'مفتاح ElevenLabs ناقص (الإعدادات)'); need(voiceId, 'اختار صوت (الإعدادات ← تحميل الأصوات)');
      L(`ElevenLabs TTS with timestamps, voice ${voiceId}`);
      const r = await tts({ baseUrl: settings.elevenBaseUrl, key: settings.elevenKey, voiceId, model: settings.elevenModel, text: p.script.text, signal });
      p.chars = r.chars; await putBlob(p.id, 'voice', r.audio); p.voice = { source: 'tts', duration: await audioDuration(r.audio) };
    }
    L(`voice: ${p.voice.duration.toFixed(2)}s`); if (p.voice.duration > p.lengthSec + 8) L(`warning: voice is much longer than the chosen ${p.lengthSec}s`);
  },
  async timing(p, { L, signal, settings }) {
    let chars;
    if (p.voice.source === 'tts') { chars = p.chars; L(`using ${chars.length} character timings from ElevenLabs`); }
    else {
      need(settings.deepgramKey, 'مفتاح Deepgram ناقص (الإعدادات): لازم لملف الصوت المرفوع');
      L('Deepgram nova-3 (ar) word timing'); const w = await deepgramWords({ baseUrl: settings.deepgramBaseUrl, key: settings.deepgramKey, blob: await getBlob(p.id, 'voice'), signal });
      if (!w.length) throw new Error('Deepgram returned no words'); L(`Deepgram: ${w.length} words`); chars = charsFromWords(w);
      if (!p.script?.text?.trim()) p.script = { title: p.topic, text: w.map(x => x.text).join(' '), sources: '' };
    }
    const r = align(p.script.text, chars); p.timing = { words: r.words, coverage: r.coverage, weak: r.weak };
    L(`aligned ${r.words.length} script words, character coverage ${(r.coverage * 100).toFixed(1)}%`);
    L(r.weak.length ? `weak words (${r.weak.length}): ` + r.weak.map(i => r.words[i].text).join('، ') : 'no weak words');
  },
  async storyboard(p, { L, signal, settings }) {
    await loadIcons(); const words = p.timing.words, dur = p.voice.duration + TAIL, c = llmCfg(settings);
    const ask = async (messages, label) => { L(label); return streamChat({ ...c, signal, messages, temperature: .5, onToken: t => ev.llm(p, 'storyboard', t) }); };
    let raw1 = null;
    for (let k = 0; k < 2 && !raw1; k++) { try { raw1 = extractJson(await ask(storyboardPrompt(words, dur), k ? 'retrying storyboard' : 'LLM: first storyboard pass')); } catch (e) { if (e.cancelled || signal.aborted) throw e; L('could not parse the JSON: ' + e.message); } }
    let fixed = repairStoryboard(raw1, words, dur); fixed.notes.forEach(n => L('repair: ' + n)); L(`pass 1: ${fixed.scenes.length} scenes`);
    try {
      const raw2 = extractJson(await ask(reviewPrompt(words, dur, { scenes: fixed.scenes.map(({ type, template, at, title, items, value, unit }) => ({ type, template, at, title, items: items.map(({ icon, label, value, at }) => ({ icon, label, value, at })), value, unit })), accents: fixed.accents }), 'LLM: self-review pass'));
      const f2 = repairStoryboard(raw2, words, dur); f2.notes.forEach(n => L('repair (review): ' + n)); if (f2.scenes.length >= 2) { fixed = f2; L(`review: ${fixed.scenes.length} scenes`); }
    } catch (e) { if (e.cancelled || signal.aborted) throw e; L('self-review failed, keeping pass 1: ' + e.message); }
    p.storyboard = fixed; L('templates: ' + fixed.scenes.map(s => s.template).join(' → '));
  },
  async render(p, { L, signal, settings, progress }) {
    const lib = await loadIcons(); void lib;
    const words = p.timing.words, dur = +(p.voice.duration + TAIL).toFixed(3), scenes = timeScenes(p.storyboard, words, dur);
    const icons = iconsFor(scenes.flatMap(s => s.items.map(i => i.iconKey))); L(`icons used: ${Object.keys(icons).length - 1}`);
    const tones = new Array(words.length).fill(null); for (const [i, t] of p.storyboard.accents) tones[i] = t;
    const data = { duration: dur, fps: 30, words: words.map(w => ({ text: w.text, start: w.start, end: w.end })), tones, scenes, icons, seriesTag: settings.seriesTag };
    const voice = await getBlob(p.id, 'voice'); await delBlob(p.id, 'video'); p.render = { file: null };
    const r = await renderReel({ data, voiceBlob: voice, signal, log: L, force: p.forceMediaRecorder ? 'mediarecorder' : null,
      onProgress: (f, tot) => progress(f / tot, { frame: f, total: tot }), onPreview: cv => ev.frame(p, cv) });
    await putBlob(p.id, 'video', r.blob);
    p.render = { file: `reel.${r.ext}`, ext: r.ext, mime: r.mime, bytes: r.blob.size, width: r.width, height: r.height, method: r.method, seconds: r.seconds, duration: dur }; L(`rendered in ${r.seconds}s (${r.method}, ${r.width}x${r.height}, ${(r.blob.size / 1e6).toFixed(1)} MB)`);
  },
};
export { getBlob };
