// Device-local storage: settings (localStorage), projects + audio/video blobs (IndexedDB). Nothing leaves the phone except API calls the user configures.
const SKEY = 'reelstudio.settings.v1';
export const FIELDS = {
  llmBaseUrl: '', llmKey: '', llmModel: '', elevenBaseUrl: 'https://api.elevenlabs.io', elevenKey: '', elevenVoiceId: '',
  elevenModel: 'eleven_multilingual_v2', deepgramBaseUrl: 'https://api.deepgram.com', deepgramKey: '', seriesTag: 'عارف ليه؟',
};
export function getSettings() { let s = {}; try { s = JSON.parse(localStorage.getItem(SKEY) || '{}'); } catch {} const o = {}; for (const k in FIELDS) o[k] = (s[k] !== undefined && s[k] !== '') ? s[k] : FIELDS[k]; return o; }
export function saveSettings(patch) { const s = JSON.parse(localStorage.getItem(SKEY) || '{}'); for (const k in FIELDS) if (k in patch && typeof patch[k] === 'string') s[k] = patch[k].trim(); localStorage.setItem(SKEY, JSON.stringify(s)); }
export function clearKeys() { const s = JSON.parse(localStorage.getItem(SKEY) || '{}'); for (const k of ['llmKey', 'elevenKey', 'deepgramKey']) delete s[k]; localStorage.setItem(SKEY, JSON.stringify(s)); }

let dbp = null;
function open() {
  return dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('reelstudio', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('projects', { keyPath: 'id' }); r.result.createObjectStore('blobs'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
}
const tx = async (store, mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(store, mode); const out = fn(t.objectStore(store)); t.oncomplete = () => res(out?.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
export const putProject = p => { const { ctrl, ...rest } = p; return tx('projects', 'readwrite', s => s.put(JSON.parse(JSON.stringify(rest)))); };
export const allProjects = () => tx('projects', 'readonly', s => s.getAll());
export const delProject = async id => { await tx('projects', 'readwrite', s => s.delete(id)); for (const k of ['voice', 'upload', 'video']) await tx('blobs', 'readwrite', s => s.delete(`${id}:${k}`)); };
export const putBlob = (id, k, b) => tx('blobs', 'readwrite', s => s.put(b, `${id}:${k}`));
export const getBlob = (id, k) => tx('blobs', 'readonly', s => s.get(`${id}:${k}`));
export const delBlob = (id, k) => tx('blobs', 'readwrite', s => s.delete(`${id}:${k}`));
