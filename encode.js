// In-browser render: canvas frames -> WebCodecs (H.264/VP9) + AAC/Opus -> MP4 (mp4-muxer).
// Fallback when WebCodecs is missing or fails: real-time canvas.captureStream + MediaRecorder.
import { Muxer, ArrayBufferTarget } from './mp4-muxer.mjs';
import { buildSfx, Cancelled } from './core.js';
import { buildScenes, updateScenes } from './scene.js';
import { Rasteriser } from './raster.js';

const FPS = 30;
const VCODECS = [
  ['avc', 'avc1.64002A'], ['avc', 'avc1.640032'], ['avc', 'avc1.4D002A'], ['avc', 'avc1.42002A'],
  ['avc', 'avc1.640028'], ['avc', 'avc1.64001F'], ['avc', 'avc1.42001F'], ['vp9', 'vp09.00.40.08'], ['vp9', 'vp09.00.31.08'],
];
export async function probeSupport() {
  const r = { webcodecs: typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined', video: null, audio: null, mediaRecorder: typeof MediaRecorder !== 'undefined' };
  if (!r.webcodecs) return r;
  for (const [w, h] of [[1080, 1920], [720, 1280]]) {
    for (const [kind, codec] of VCODECS) {
      try { const s = await VideoEncoder.isConfigSupported({ codec, width: w, height: h, bitrate: 6e6, framerate: FPS, ...(kind === 'avc' ? { avc: { format: 'avc' } } : {}) }); if (s.supported) { r.video = { kind, codec, width: w, height: h }; break; } } catch {}
    }
    if (r.video) break;
  }
  for (const [kind, codec, sr] of [['aac', 'mp4a.40.2', 44100], ['opus', 'opus', 48000]]) {
    try { const s = await AudioEncoder.isConfigSupported({ codec, sampleRate: sr, numberOfChannels: 1, bitrate: 128000 }); if (s.supported) { r.audio = { kind, codec, sampleRate: sr }; break; } } catch {}
  }
  return r;
}

async function decodeAudio(blob) {
  const buf = await blob.arrayBuffer(); const oc = new OfflineAudioContext(1, 1, 44100);
  return oc.decodeAudioData(buf);
}
// voice + whoosh/tick SFX, normalised to about -14 LUFS (unweighted approximation), soft-limited
export async function mixAudio(voiceBlob, cuts, duration, sampleRate) {
  const voice = await decodeAudio(voiceBlob), n = Math.ceil(duration * sampleRate);
  const oc = new OfflineAudioContext(1, n, sampleRate);
  const vs = oc.createBufferSource(); vs.buffer = voice; vs.connect(oc.destination); vs.start(0);
  const sfx = buildSfx(cuts, duration, sampleRate), sb = oc.createBuffer(1, sfx.length, sampleRate); sb.copyToChannel(sfx, 0);
  const ss = oc.createBufferSource(), g = oc.createGain(); g.gain.value = 0.18; ss.buffer = sb; ss.connect(g); g.connect(oc.destination); ss.start(0);
  const out = (await oc.startRendering()).getChannelData(0).slice();
  const blk = Math.floor(sampleRate * .4); let sum = 0, cnt = 0;
  for (let i = 0; i + blk <= out.length; i += blk) { let e = 0; for (let k = 0; k < blk; k++) e += out[i + k] * out[i + k]; e /= blk; if (e > 1e-7) { sum += e; cnt++; } }
  if (cnt) { const lufs = -0.691 + 10 * Math.log10(sum / cnt), gain = Math.min(4, Math.pow(10, (-14 - lufs) / 20));
    for (let i = 0; i < out.length; i++) { let x = out[i] * gain; const a = Math.abs(x); if (a > .7) x = Math.sign(x) * (.7 + .3 * Math.tanh((a - .7) / .3)) * .84 / .84; out[i] = Math.max(-.84, Math.min(.84, x)); } }
  return { samples: out, voiceDuration: voice.duration };
}

async function nextTick() { await new Promise(r => setTimeout(r, 0)); }

async function encodeWebCodecs({ raster, canvas, duration, mixed, cfg, audioCfg, signal, onProgress, onPreview }) {
  const total = Math.ceil(duration * FPS);
  const muxer = new Muxer({ target: new ArrayBufferTarget(), fastStart: 'in-memory', firstTimestampBehavior: 'offset',
    video: { codec: cfg.kind, width: cfg.width, height: cfg.height, frameRate: FPS },
    audio: { codec: audioCfg.kind, numberOfChannels: 1, sampleRate: audioCfg.sampleRate } });
  let err = null;
  const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: e => { err = e; } });
  venc.configure({ codec: cfg.codec, width: cfg.width, height: cfg.height, bitrate: cfg.width >= 1080 ? 8e6 : 5e6, framerate: FPS, latencyMode: 'quality', ...(cfg.kind === 'avc' ? { avc: { format: 'avc' } } : {}) });
  const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: e => { err = e; } });
  aenc.configure({ codec: audioCfg.codec, sampleRate: audioCfg.sampleRate, numberOfChannels: 1, bitrate: 128000 });
  const S = mixed.samples, AC = 4096; let apos = 0;
  const feedAudio = until => { // until: seconds
    const lim = Math.min(S.length, Math.floor(until * audioCfg.sampleRate));
    while (apos < lim) { const nf = Math.min(AC, S.length - apos); const data = new Float32Array(AC); data.set(S.subarray(apos, apos + nf));
      aenc.encode(new AudioData({ format: 'f32-planar', sampleRate: audioCfg.sampleRate, numberOfFrames: nf, numberOfChannels: 1, timestamp: Math.round(apos / audioCfg.sampleRate * 1e6), data: data.subarray(0, nf) })); apos += nf; }
  };
  try {
    for (let f = 0; f < total; f++) {
      if (signal?.aborted) throw new Cancelled(); if (err) throw err;
      const t = f / FPS; updateScenes(raster.objs, raster.data, t); raster.drawFrame(t);
      const vf = new VideoFrame(canvas, { timestamp: Math.round(f * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
      venc.encode(vf, { keyFrame: f % 60 === 0 }); vf.close();
      if (f % 15 === 0) feedAudio(t + 1.5);
      while (venc.encodeQueueSize > 6) { if (err) throw err; await new Promise(r => setTimeout(r, 4)); }
      if (f % 6 === 0 || f === total - 1) { onProgress?.(f + 1, total); if (f % 15 === 0) onPreview?.(canvas, f); await nextTick(); }
    }
    feedAudio(duration + 1); await venc.flush(); await aenc.flush(); if (err) throw err;
    muxer.finalize();
    return new Blob([muxer.target.buffer], { type: 'video/mp4' });
  } finally { try { venc.close(); } catch {} try { aenc.close(); } catch {} }
}

async function recordRealtime({ raster, canvas, duration, mixed, sampleRate, signal, onProgress, onPreview }) {
  const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mime = types.find(t => MediaRecorder.isTypeSupported(t)); if (!mime) throw new Error('MediaRecorder: no supported video type');
  const ac = new AudioContext({ sampleRate }); const dest = ac.createMediaStreamDestination();
  const ab = ac.createBuffer(1, mixed.samples.length, sampleRate); ab.copyToChannel(mixed.samples, 0);
  const src = ac.createBufferSource(); src.buffer = ab; src.connect(dest);
  const stream = canvas.captureStream(FPS); dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6e6, audioBitsPerSecond: 128000 }); const chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const stopped = new Promise(r => { rec.onstop = r; });
  await ac.resume(); rec.start(500); const t0 = ac.currentTime + 0.1; src.start(t0);
  await new Promise((res, rej) => {
    const step = () => {
      if (signal?.aborted) return rej(new Cancelled());
      const t = Math.max(0, ac.currentTime - t0); updateScenes(raster.objs, raster.data, Math.min(t, duration)); raster.drawFrame(Math.min(t, duration));
      onProgress?.(Math.min(Math.round(t * FPS), Math.ceil(duration * FPS)), Math.ceil(duration * FPS));
      if (t >= duration) return res(); requestAnimationFrame(step);
    }; requestAnimationFrame(step);
  }).finally(() => { try { rec.stop(); } catch {} src.stop?.(); ac.close(); });
  await stopped; return { blob: new Blob(chunks, { type: mime.split(';')[0] }), mime };
}

export async function renderReel({ data, voiceBlob, onProgress, onPreview, signal, log = () => {}, force = null, maxWidth = 1080 }) {
  const t0 = performance.now();
  await Promise.all(['400', '500', '700'].map(w => document.fonts.load(`${w} 30px "IBM Plex Sans Arabic"`, 'عارف ليه؟ ABC')));
  const sup = await probeSupport(); log(`WebCodecs: ${sup.webcodecs ? 'yes' : 'no'}; video: ${sup.video ? sup.video.codec + ' ' + sup.video.width + 'x' + sup.video.height : 'none'}; audio: ${sup.audio ? sup.audio.kind : 'none'}; MediaRecorder: ${sup.mediaRecorder ? 'yes' : 'no'}`);
  let useWC = sup.webcodecs && sup.video && sup.audio && force !== 'mediarecorder';
  let cfg = sup.video; if (cfg && cfg.width > maxWidth) cfg = { ...cfg, width: 720, height: 1280 };
  const width = useWC ? cfg.width : (maxWidth >= 1080 ? 1080 : 720), height = useWC ? cfg.height : (maxWidth >= 1080 ? 1920 : 1280);
  const sampleRate = useWC ? sup.audio.sampleRate : 44100;
  log('mixing voice + SFX, normalising loudness');
  const mixed = await mixAudio(voiceBlob, data.scenes.slice(1).map(s => s.start), data.duration, sampleRate);
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-10000px;top:0;width:648px;height:770px;pointer-events:none'; document.body.appendChild(host);
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  try {
    const objs = buildScenes(data, host), raster = new Rasteriser(canvas, data, objs);
    let blob, mime = 'video/mp4', method;
    if (useWC) {
      try { log(`encoding ${Math.ceil(data.duration * FPS)} frames at ${width}x${height} (${cfg.codec}), ${FPS} fps`); method = `WebCodecs ${cfg.codec} + ${sup.audio.kind}`;
        blob = await encodeWebCodecs({ raster, canvas, duration: data.duration, mixed, cfg, audioCfg: sup.audio, signal, onProgress, onPreview });
      } catch (e) { if (e.cancelled || signal?.aborted) throw e; log('WebCodecs failed: ' + (e.message || e) + ' -> trying MediaRecorder'); useWC = false; }
    }
    if (!useWC) {
      if (!sup.mediaRecorder) throw new Error('This browser has neither WebCodecs nor MediaRecorder. Use Chrome on Android.');
      log('real-time recording with MediaRecorder: keep this screen open until it finishes'); method = 'MediaRecorder';
      const r = await recordRealtime({ raster, canvas, duration: data.duration, mixed, sampleRate, signal, onProgress, onPreview }); blob = r.blob; mime = r.mime;
    }
    return { blob, mime, ext: mime.includes('mp4') ? 'mp4' : 'webm', width, height, method, seconds: +((performance.now() - t0) / 1000).toFixed(1) };
  } finally { host.remove(); }
}

// render a single frame (used by tests / template contact sheets)
export async function renderStill(data, ts, scale = 1.5) {
  await Promise.all(['400', '500', '700'].map(w => document.fonts.load(`${w} 30px "IBM Plex Sans Arabic"`, 'عارف')));
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-10000px;top:0'; document.body.appendChild(host);
  const canvas = document.createElement('canvas'); canvas.width = 720 * scale; canvas.height = 1280 * scale;
  const objs = buildScenes(data, host), raster = new Rasteriser(canvas, data, objs), out = [];
  for (const t of ts) { updateScenes(objs, data, t); raster.drawFrame(t); out.push(canvas.toDataURL('image/png')); }
  host.remove(); return out;
}
