import { getSettings, saveSettings, clearKeys, FIELDS } from './db.js';
import * as P from './pipeline.js';
import { streamChat, listVoices } from './core.js';
import { probeSupport, renderStill } from './encode.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STAGES = P.STAGES;
const NAMES = { script: '١. السكريبت', voice: '٢. الصوت', timing: '٣. توقيت الكلمات', storyboard: '٤. الستوري بورد', render: '٥. الريندر' };
const STATUS = { idle: 'جاهز', running: 'شغّال', review: 'مستني موافقتك', done: 'خلص', error: 'خطأ' };
let cur = null, videoUrl = null;
const alertErr = e => alert(e.message || e);

// ---------- navigation
function show(v) { $('#viewMain').classList.toggle('hidden', v !== 'main'); $('#viewSet').classList.toggle('hidden', v !== 'set'); $('#navMain').classList.toggle('on', v === 'main'); $('#navSet').classList.toggle('on', v === 'set'); if (v === 'set') loadSettings(); else keyBanner(); }
$('#navMain').onclick = () => show('main'); $('#navSet').onclick = () => show('set');
function keyBanner() { const s = getSettings(); $('#keyBanner').classList.toggle('hidden', !!(s.llmKey && s.elevenKey)); }

// ---------- settings
const SKEYS = Object.keys(FIELDS);
function loadSettings() { const s = getSettings(); for (const k of SKEYS) $('#s_' + k).value = s[k] || ''; capabilities(); }
const readSettings = () => { const b = {}; for (const k of SKEYS) b[k] = $('#s_' + k).value; saveSettings(b); };
$('#llmPreset').onchange = e => { if (e.target.value) $('#s_llmBaseUrl').value = e.target.value; };
$('#saveSet').onclick = () => { readSettings(); $('#saveOut').textContent = 'اتحفظ ✓'; };
$('#clearKeys').onclick = () => { if (!confirm('تمسح كل المفاتيح من التلفون؟')) return; clearKeys(); loadSettings(); $('#saveOut').textContent = 'اتمسحت'; };
$('#testLlm').onclick = async () => {
  readSettings(); const s = getSettings(), o = $('#testLlmOut'); o.textContent = '...';
  try { if (!s.llmBaseUrl || !s.llmModel) throw new Error('اكتب Base URL والموديل'); const r = await streamChat({ baseUrl: s.llmBaseUrl, key: s.llmKey, model: s.llmModel, messages: [{ role: 'user', content: 'قول مرحبا بكلمة واحدة' }] }); o.textContent = 'رد: ' + r.slice(0, 60); }
  catch (e) { o.textContent = 'فشل: ' + e.message + (e instanceof TypeError ? ' (غالبًا الخدمة مش بتسمح بالاتصال من المتصفح CORS، أو الرابط غلط)' : ''); }
};
$('#loadVoices').onclick = async () => {
  readSettings(); const s = getSettings(), o = $('#voicesOut'); o.textContent = '...';
  try { const voices = await listVoices({ baseUrl: s.elevenBaseUrl, key: s.elevenKey }); const sel = $('#voiceSel');
    sel.innerHTML = voices.map(v => `<option value="${esc(v.id)}">${esc(v.name)} (${esc(v.category || '')})</option>`).join(''); sel.classList.remove('hidden'); o.textContent = voices.length + ' صوت';
    sel.onchange = () => { $('#s_elevenVoiceId').value = sel.value; }; if (!$('#s_elevenVoiceId').value && voices[0]) { sel.value = voices[0].id; sel.onchange(); } }
  catch (e) { o.textContent = 'فشل: ' + e.message; }
};
async function capabilities() {
  const s = await probeSupport(), m = (ok, t) => `<div class="${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'} ${t}</div>`;
  $('#caps').innerHTML = m(s.webcodecs, 'WebCodecs (ريندر سريع)') + m(!!s.video, s.video ? `فيديو ${s.video.codec} حتى ${s.video.width}×${s.video.height}` : 'مفيش ترميز فيديو') + m(!!s.audio, s.audio ? `صوت ${s.audio.kind === 'aac' ? 'AAC' : 'Opus (مفيش AAC في المتصفح ده)'}` : 'مفيش ترميز صوت') + m(s.mediaRecorder, 'MediaRecorder (الاحتياطي)') + m(!!navigator.storage?.persist, 'تخزين دائم') + m('wakeLock' in navigator, 'منع انطفاء الشاشة أثناء الريندر');
}

// ---------- new project
$('#approvalBoxes').innerHTML = STAGES.map(s => `<label><input type="checkbox" data-s="${s}"> ${NAMES[s].slice(3)}</label>`).join('');
$('#voiceMode').onchange = () => { const up = $('#voiceMode').value === 'upload'; $('#voiceUp').classList.toggle('hidden', !up); $('#voiceTts').classList.toggle('hidden', up); };
$('#createBtn').onclick = async () => {
  $('#createErr').textContent = ''; const btn = $('#createBtn'); btn.disabled = true;
  try {
    const approvals = {}; document.querySelectorAll('#approvalBoxes input').forEach(i => approvals[i.dataset.s] = i.checked ? 'wait' : 'auto');
    const mode = $('#voiceMode').value, file = $('#voiceFile').files[0]; if (mode === 'upload' && !file) throw new Error('اختار ملف الصوت');
    const p = P.create({ topic: $('#topic').value, lengthSec: +$('#length').value, voiceMode: mode, voiceId: $('#voiceId').value, scriptText: $('#scriptText').value, approvals, autostart: mode !== 'upload' });
    p.forceMediaRecorder = $('#forceRec').checked;
    if (mode === 'upload') { await P.saveUpload(p.id, file); P.start(p.id); }
    $('#topic').value = ''; openProject(p.id);
  } catch (e) { $('#createErr').textContent = e.message; } finally { btn.disabled = false; }
};

// ---------- project list
function loadList() {
  const ps = P.list();
  $('#projList').innerHTML = ps.length ? ps.map(p => `<div class="item" data-id="${p.id}"><span>${esc(p.topic)} <small class="muted">${p.lengthSec}s</small></span><span class="dots">${STAGES.map(s => `<i class="dot st-${p.stages[s].status}"></i>`).join('')}</span></div>`).join('') : '<p class="muted">لسه مفيش مشاريع.</p>';
  document.querySelectorAll('#projList .item').forEach(e => e.onclick = () => openProject(e.dataset.id));
}
$('#pBack').onclick = () => { cur = null; $('#projView').classList.add('hidden'); $('#newCard').classList.remove('hidden'); loadList(); };
$('#pDel').onclick = async () => { if (!confirm('تحذف المشروع؟')) return; await P.remove(cur.id); $('#pBack').onclick(); };

// ---------- project view
function openProject(id) {
  cur = P.projects.get(id); $('#projView').classList.remove('hidden'); $('#newCard').classList.add('hidden'); $('#stages').innerHTML = '';
  for (const e of ['#vid', '#live', '#dl', '#shareBtn']) $(e).classList.add('hidden'); $('#outInfo').textContent = ''; paint(); window.scrollTo(0, 0);
}
P.ev.state = p => { if (cur && cur.id === p.id) paint(); else if (!cur) loadList(); };
P.ev.log = (p, stage, line) => { if (cur?.id !== p.id) return; const l = document.querySelector(`#st-${stage} .log`); if (l) { l.textContent += line + '\n'; l.scrollTop = l.scrollHeight; } };
P.ev.llm = (p, stage, text) => { if (cur?.id !== p.id) return; const l = document.querySelector(`#st-${stage} .llm`); if (l) { l.classList.remove('hidden'); l.textContent += text; l.scrollTop = l.scrollHeight; } };
P.ev.progress = (p, stage, pct, d) => { if (cur?.id !== p.id) return; const b = document.querySelector(`#st-${stage} .bar > i`); if (b) { b.parentElement.classList.remove('hidden'); b.style.width = (pct * 100).toFixed(1) + '%'; } const t = document.querySelector(`#st-${stage} .ptxt`); if (t && d?.total) t.textContent = `${d.frame}/${d.total} frame`; };
P.ev.frame = (p, cv) => { if (cur?.id !== p.id) return; const lv = $('#live'); lv.classList.remove('hidden'); lv.getContext('2d').drawImage(cv, 0, 0, lv.width, lv.height); };

function paint() {
  const p = cur; $('#pTitle').textContent = p.topic; $('#pMeta').textContent = `${p.lengthSec} ثانية · ${p.voiceMode === 'upload' ? 'صوتك' : 'ElevenLabs'}`;
  const host = $('#stages');
  for (const s of STAGES) {
    const st = p.stages[s]; let el = $('#st-' + s);
    if (!el) { el = document.createElement('div'); el.id = 'st-' + s; el.className = 'stage'; el.innerHTML = `<div class="between"><strong>${NAMES[s]}</strong><span class="badge"></span></div><div class="ctl"></div><div class="body"></div><div class="actions"></div><div class="bar hidden"><i></i></div><small class="ptxt muted"></small><div class="llm hidden"></div><div class="log"></div>`; host.appendChild(el); el.querySelector('.log').textContent = st.log.join('\n') + (st.log.length ? '\n' : ''); }
    el.className = 'stage s-' + st.status; el.querySelector('.badge').textContent = STATUS[st.status] + (st.error ? ': ' + st.error.slice(0, 80) : '');
    const ctl = el.querySelector('.ctl');
    if (!ctl.firstChild) { ctl.innerHTML = `<label style="margin:4px 0">بعد المرحلة دي: <select class="appr" style="display:inline-block;width:auto"><option value="auto">كمّل تلقائي</option><option value="wait">استنى موافقتي</option></select></label>`; const ap = ctl.querySelector('.appr'); ap.onchange = () => P.setApprovals(p.id, { [s]: ap.value }); }
    ctl.querySelector('.appr').value = p.approvals[s];
    body(el.querySelector('.body'), s, st); actions(el.querySelector('.actions'), s, st);
  }
  outputs();
}
async function outputs() {
  const p = cur, r = p.stages.render.status === 'done' && p.render?.file; for (const e of ['#vid', '#dl', '#shareBtn']) $(e).classList.toggle('hidden', !r);
  if (!r) return; $('#live').classList.add('hidden');
  if (!p.__url) { const b = await P.getBlob(p.id, 'video'); if (!b) return; p.__blob = b; p.__url = URL.createObjectURL(b); }
  $('#vid').src = p.__url; $('#dl').href = p.__url; $('#dl').download = `reel-${p.id}.${p.render.ext}`;
  $('#outInfo').textContent = `${p.render.width}×${p.render.height} · ${(p.render.bytes / 1e6).toFixed(1)} MB · ${p.render.method} · ${p.render.seconds} ث` + (p.render.ext === 'webm' ? ' · WebM (مش MP4)' : '');
  const file = new File([p.__blob], `reel-${p.id}.${p.render.ext}`, { type: p.render.mime }); const can = navigator.canShare?.({ files: [file] });
  $('#shareBtn').classList.toggle('hidden', !can); $('#shareBtn').onclick = () => navigator.share({ files: [file] }).catch(() => {});
}
function actions(box, s, st) {
  const p = cur, b = [], run = f => () => { try { f(); } catch (e) { alertErr(e); } };
  if (st.status === 'running') b.push(['إلغاء', run(() => P.cancel(p.id)), 'danger']);
  if (st.status === 'review') b.push(['موافقة وكمّل ✓', run(() => P.approve(p.id, s)), 'primary']);
  if (st.status !== 'running' && p.started !== false) b.push([st.status === 'idle' ? 'شغّل' : 'أعد التشغيل', run(() => { const l = document.querySelector(`#st-${s} .log`); if (l) l.textContent = ''; const m = document.querySelector(`#st-${s} .llm`); if (m) m.textContent = ''; P.rerun(p.id, s); }), '']);
  if (!p.started) b.push(['ابدأ المشروع', run(() => P.start(p.id)), 'primary']);
  box.innerHTML = ''; for (const [t, f, c] of b) { const e = document.createElement('button'); e.textContent = t; e.className = c; if (c === 'primary') e.style.width = 'auto'; e.onclick = f; box.appendChild(e); }
}
function body(box, s, st) {
  const p = cur; const ta = box.querySelector('textarea'); if (ta && (document.activeElement === ta || box.dataset.dirty === '1')) return;
  if (s === 'script' && p.script) {
    box.innerHTML = `<label>العنوان<input class="t" value="${esc(p.script.title)}"></label><textarea class="big">${esc(p.script.text)}</textarea><small class="muted">${esc(p.script.sources || '')}</small><div class="bactions"><button class="sv">احفظ التعديل</button></div>`;
    box.querySelector('textarea').oninput = () => box.dataset.dirty = '1';
    box.querySelector('.sv').onclick = () => { box.dataset.dirty = ''; try { P.edit(p.id, 'script', { title: box.querySelector('.t').value, text: box.querySelector('textarea').value }); } catch (e) { alertErr(e); } };
  } else if (s === 'voice' && p.voice) {
    box.innerHTML = `<audio controls style="width:100%"></audio><small class="muted">${p.voice.duration.toFixed(2)} ث · ${p.voice.source === 'upload' ? 'ملف مرفوع' : 'ElevenLabs'}</small>`;
    P.getBlob(p.id, 'voice').then(b => { const a = box.querySelector('audio'); if (b && a) a.src = URL.createObjectURL(b); });
  } else if (s === 'timing' && p.timing) {
    box.innerHTML = `<small class="muted">تغطية الحروف ${(p.timing.coverage * 100).toFixed(1)}% · كلمات ضعيفة: ${p.timing.weak.length}</small><div class="words">${p.timing.words.map(w => `<span class="wd ${w.weak ? 'weak' : ''}">${esc(w.text)}<small>${w.start.toFixed(2)}</small></span>`).join('')}</div>`;
  } else if (s === 'storyboard' && p.storyboard) {
    const j = JSON.stringify({ scenes: p.storyboard.scenes.map(({ type, template, at, title, items, value, unit }) => ({ type, template, at, title, items: items.map(({ icon, label, value, at }) => ({ icon, label, value, at })), value, unit })), accents: p.storyboard.accents }, null, 1);
    box.innerHTML = `<small class="muted">${p.storyboard.scenes.map(x => x.template).join(' → ')}</small><details><summary>عدّل JSON</summary><textarea class="big" dir="ltr" style="font:12px monospace">${esc(j)}</textarea><div class="bactions"><button class="sv">احفظ (مع الإصلاح التلقائي)</button></div></details>`;
    const t = box.querySelector('textarea'); t.oninput = () => box.dataset.dirty = '1';
    box.querySelector('.sv').onclick = () => { try { const v = JSON.parse(t.value); box.dataset.dirty = ''; P.edit(p.id, 'storyboard', v); } catch (e) { alert('JSON غلط: ' + e.message); } };
  } else if (s === 'render' && p.render?.file) box.innerHTML = `<small class="muted">اتعمل في ${p.render.seconds} ث</small>`;
  else box.innerHTML = '';
}

// ---------- install / service worker / persistence
let deferred = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#installBox').classList.remove('hidden'); });
$('#installBtn').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#installBox').classList.add('hidden'); };
window.addEventListener('appinstalled', () => $('#installBox').classList.add('hidden'));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.().catch(() => {});

window.__rs = { renderStill, P, probeSupport }; // test hooks
await P.loadAll(); loadList(); keyBanner();
