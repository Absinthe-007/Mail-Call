// Mail Call sync. This runs in your own Google account and keeps your Mail Call log
// in one file in your Google Drive, so your iPhone, iPad and computers stay in step.
// Your gun data, serial numbers, photos and receipts live only in your Drive and on your devices, never on GitHub.

const DATA_FILE_ID = 'PASTE_DATA_FILE_ID';          // "Mail Call Data.json" in your Drive's Mail Call folder
const RECEIPTS_FOLDER_ID = 'PASTE_RECEIPTS_FOLDER_ID'; // Mail Call > Receipts
const PHOTOS_FOLDER_ID = 'PASTE_PHOTOS_FOLDER_ID';     // Mail Call > Photos
const APP_URL = 'https://absinthe-007.github.io/Mail-Call/';
// If the setup link step says to, paste your web app URL here (Deploy > Manage deployments > Web app URL).
const WEB_APP_URL = '';

const COLS = ['firearms', 'ammo', 'gear', 'cleaning', 'receipts', 'settings'];

function doGet() { return out({ ok: true, app: 'mail-call' }); }

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (x) { return out({ ok: false, error: 'bad request' }); }
  const key = PropertiesService.getScriptProperties().getProperty('SYNC_KEY');
  if (!key || !b || b.k !== key) return out({ ok: false, error: 'this device isn’t linked; open your setup link again' });
  if (b.op === 'sync') return out(sync(b.state));
  if (b.op === 'upload') return out(upload(b));
  if (b.op === 'get') return out(getFile(b));
  if (b.op === 'rename') return out(renameFile(b));
  return out({ ok: false, error: 'unknown request' });
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function sync(incoming) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const f = DriveApp.getFileById(DATA_FILE_ID);
    let st;
    try { st = JSON.parse(f.getBlob().getDataAsString()); } catch (x) { st = {}; }
    st = norm(st);
    if (incoming) merge(st, norm(incoming));
    st.app = 'mail-call'; st.v = 1; st.exported = Date.now();
    f.setContent(JSON.stringify(st));
    return { ok: true, state: st };
  } finally { lock.releaseLock(); }
}

function okId(id) { return typeof id === 'string' && /^[A-Za-z0-9_.~:@+-]{1,120}$/.test(id) && id !== '.' && id !== '..'; }

function norm(s) {
  const r = { records: {}, tombs: {} };
  const t = (s && s.tombs) || {};
  for (const k in t) if (typeof t[k] === 'number') r.tombs[k] = t[k];
  for (const c of COLS) {
    let v = (s && s.records && s.records[c]) || {};
    const o = {};
    (Array.isArray(v) ? v : Object.values(v)).forEach(function (x) { if (x && okId(x.id)) o[x.id] = x; });
    r.records[c] = o;
  }
  return r;
}

// Newer edit wins; a deletion wins over anything older than it.
function merge(st, src) {
  for (const c of COLS) for (const rec of Object.values(src.records[c] || {})) {
    const cur = st.records[c][rec.id], t = st.tombs[c + '/' + rec.id] || 0;
    if (t && (rec.upd || 0) <= t) continue;
    if (!cur || (rec.upd || 0) >= (cur.upd || 0)) st.records[c][rec.id] = rec;
  }
  for (const k in src.tombs) {
    const t = src.tombs[k], parts = k.split('/'), c = parts[0], id = parts[1];
    if (COLS.indexOf(c) < 0) continue;
    if (!(st.tombs[k] >= t)) st.tombs[k] = t;
    const cur = st.records[c][id];
    if (cur && (cur.upd || 0) <= t) delete st.records[c][id];
  }
}

function upload(b) {
  const type = String(b.type || '');
  const video = /^video\/(mp4|quicktime|webm|x-m4v|3gpp)$/.test(type);
  if (!video && !/^image\/(jpeg|png|webp|heic|heif)$|^application\/pdf$/.test(type)) return { ok: false, error: 'pictures, videos or PDFs only' };
  const bytes = Utilities.base64Decode(String(b.data || ''));
  if (bytes.length > (video ? 30 : 15) * 1024 * 1024) return { ok: false, error: video ? 'videos can be up to 30 MB' : 'that file is too big' };
  const nm = String(b.name || 'file').replace(/[\/\\]/g, '-').slice(0, 100);
  const name = (/^\d{4}-\d\d-\d\d /.test(nm) ? '' : new Date().toISOString().slice(0, 10) + ' ') + nm;
  let folder;
  if (b.kind === 'range' || b.kind === 'range-video') folder = subFolder('Target Photos');
  else if (video || b.kind === 'video') folder = subFolder('Videos');
  else folder = DriveApp.getFolderById(b.kind === 'photo' ? PHOTOS_FOLDER_ID : RECEIPTS_FOLDER_ID);
  const file = folder.createFile(Utilities.newBlob(bytes, type, name));
  return { ok: true, id: file.getId() };
}

// Only files inside your Mail Call folder can be read or renamed.
function mailCallFile(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{10,100}$/.test(id)) return null;
  const root = DriveApp.getFolderById(PHOTOS_FOLDER_ID).getParents().next().getId();
  let f; try { f = DriveApp.getFileById(id); } catch (x) { return null; }
  const ps = f.getParents();
  while (ps.hasNext()) { const p = ps.next(); if (p.getId() === root) return f; const pp = p.getParents(); while (pp.hasNext()) if (pp.next().getId() === root) return f; }
  return null;
}

function getFile(b) {
  const f = mailCallFile(b.id);
  if (!f) return { ok: false, error: 'that file isn’t in your Mail Call folder' };
  if (f.getSize() > 15 * 1024 * 1024) return { ok: false, error: 'that file is too big to read' };
  return { ok: true, name: f.getName(), type: f.getMimeType(), data: Utilities.base64Encode(f.getBlob().getBytes()) };
}

function renameFile(b) {
  const f = mailCallFile(b.id);
  if (!f) return { ok: false, error: 'that file isn’t in your Mail Call folder' };
  const name = String(b.name || '').replace(/[\/\\]/g, '-').slice(0, 120).trim();
  if (!name) return { ok: false, error: 'no name' };
  f.setName(name);
  return { ok: true, name: name };
}

// A folder inside your Mail Call folder, made the first time it's needed.
function subFolder(n) {
  const parent = DriveApp.getFolderById(PHOTOS_FOLDER_ID).getParents().next();
  const it = parent.getFoldersByName(n);
  return it.hasNext() ? it.next() : parent.createFolder(n);
}

// Run this once after deploying. It emails you the link that links each phone, tablet and computer.
function showSetupLink() {
  const p = PropertiesService.getScriptProperties();
  let k = p.getProperty('SYNC_KEY');
  if (!k) { k = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); p.setProperty('SYNC_KEY', k); }
  const u = WEB_APP_URL || ScriptApp.getService().getUrl() || '';
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u)) {
    Logger.log('First deploy this as a web app (Deploy > New deployment > Web app). If you already did, copy the Web app URL from Deploy > Manage deployments into WEB_APP_URL at the top, save, and run showSetupLink again.');
    return;
  }
  const tok = Utilities.base64EncodeWebSafe(JSON.stringify({ u: u, k: k })).replace(/=+$/, '');
  const link = APP_URL + '#setup=' + tok;
  const me = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail(me, 'Mail Call setup link',
    'Open this link on your iPhone, iPad and each computer to link it to your Mail Call log:\n\n' + link +
    '\n\nKeep this email to yourself: anyone with the link can see and change your Mail Call log, serial numbers included.');
  Logger.log('Setup link emailed to ' + me + '.');
}

// If the setup link ever gets out, run this: old links stop working and a new one is emailed.
function newSetupLink() {
  PropertiesService.getScriptProperties().deleteProperty('SYNC_KEY');
  showSetupLink();
}
