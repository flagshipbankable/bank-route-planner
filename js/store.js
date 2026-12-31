// The only file that reads and writes saved data. Everything lives in
// IndexedDB on this device. Records are sync-ready: each has an id, an
// updatedAt time, and a deleted flag instead of a real delete.
//
//   trips     one per date: the planned stops, then what really happened
//   visits    one per branch visit: who, what was said, follow-up
//   partners  one per branch you want to keep up with
//   prefs     the month-by-month focus and other choices

const DB_NAME = 'bank-route-planner';
export const SCHEMA_VERSION = 1;
const KINDS = ['trips', 'visits', 'partners', 'prefs'];
const STORES = { meta: { keyPath: 'key' }, trips: { keyPath: 'id' }, visits: { keyPath: 'id' }, partners: { keyPath: 'id' }, prefs: { keyPath: 'id' } };

let dbPromise = null;
const listeners = new Set();

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, SCHEMA_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const [name, def] of Object.entries(STORES)) {
        if (db.objectStoreNames.contains(name)) continue;
        const store = db.createObjectStore(name, { keyPath: def.keyPath });
        for (const [indexName, keyPath] of def.indexes || []) store.createIndex(indexName, keyPath);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // If another tab upgrades the database later, step aside cleanly.
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    request.onerror = () => { dbPromise = null; reject(request.error); };
    request.onblocked = () => reject(new Error('The app is open in another tab. Close it and try again.'));
  });
  return dbPromise;
}

// Runs fn inside one transaction and resolves when it has fully committed,
// so a save is only reported once it's actually on disk.
async function run(storeNames, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Save was cancelled.'));
    const fail = (error) => {
      try { tx.abort(); } catch { /* already finished */ }
      reject(error);
    };
    let value;
    try {
      value = fn(tx);
    } catch (error) {
      fail(error);
      return;
    }
    Promise.resolve(value).then((v) => { result = v; }, fail);
  });
}

const req = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

// Tells the screens something was saved, and waits until they've caught up,
// so a screen never opens before the record it needs is there.
async function changed(what) {
  await Promise.all([...listeners].map(async (fn) => {
    try { await fn(what); } catch (error) { console.error(error); }
  }));
}

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const newId = () => crypto.randomUUID();
export const now = () => new Date().toISOString();

// ---- Outbox: what changed on this device and hasn't been sent yet
// Every local save notes the record in the meta store, in the same
// transaction as the save, so nothing changed here is ever missed by sync.
// One note per record: saving it again just updates the note's time.

// The stores sync copies between devices, and each one's key field.
export const SYNCED_STORES = { trips: 'id', visits: 'id', partners: 'id', prefs: 'id' };
const OUTBOX = 'outbox:';
const outboxKey = (storeName, id) => `${OUTBOX}${storeName}:${id}`;
const outboxRange = () => IDBKeyRange.bound(OUTBOX, `${OUTBOX}￿`);
// Sync settings and progress live in the meta store under these keys. They
// never go into backup files (the token stays on this device).
const PRIVATE_META = new Set(['sync', 'syncState']);
const isPrivateMeta = (key) => PRIVATE_META.has(key) || String(key).startsWith(OUTBOX);

function queue(tx, storeName, id, stamp) {
  tx.objectStore('meta').put({ key: outboxKey(storeName, id), store: storeName, id, at: stamp });
}

// ---- Records

// Everything saved, for the screens to work from.
export async function readAll() {
  const lists = await run(KINDS, 'readonly', (tx) => Promise.all(KINDS.map((n) => req(tx.objectStore(n).getAll()))));
  return Object.fromEntries(KINDS.map((n, i) => [n, lists[i].filter((r) => !r.deleted)]));
}

// Saves several records together: all of them, or none.
// items: [{ store, record }]
export async function save(items) {
  const stamp = now();
  const written = items.map(({ store, record }) => ({ store, record: { ...record, id: record.id || newId(), createdAt: record.createdAt || stamp, updatedAt: stamp } }));
  await run([...KINDS, 'meta'], 'readwrite', (tx) => {
    for (const { store, record } of written) {
      if (!SYNCED_STORES[store]) throw new Error(`Unknown record type: ${store}`);
      tx.objectStore(store).put(record);
      queue(tx, store, record.id, stamp);
    }
  });
  await changed('records');
  return written.map((w) => w.record);
}
export const saveOne = async (store, record) => (await save([{ store, record }]))[0];
// A deleted record stays, marked deleted and emptied, so other devices drop it too.
export const remove = (store, id) => save([{ store, record: { id, deleted: true } }]);

// ---- Backup

export async function exportAll() {
  const lists = await run(KINDS, 'readonly', (tx) => Promise.all(KINDS.map((n) => req(tx.objectStore(n).getAll()))));
  return { format: 'routes-backup', formatVersion: 1, schemaVersion: SCHEMA_VERSION, exportedAt: now(), ...Object.fromEntries(KINDS.map((n, i) => [n, lists[i]])) };
}

// Replaces everything on this device in one step: either all of the backup
// goes in, or nothing changes. If sync is on it stays on, and the newest
// copy of each record wins on every device.
export async function replaceAll(backup) {
  const stamp = now();
  await run([...KINDS, 'meta'], 'readwrite', async (tx) => {
    const meta = tx.objectStore('meta');
    const keep = (await req(meta.getAll())).filter((m) => PRIVATE_META.has(m.key));
    for (const n of [...KINDS, 'meta']) tx.objectStore(n).clear();
    for (const m of keep) meta.put(m.key === 'syncState' ? restartedState(m) : m);
    for (const n of KINDS) for (const r of backup[n] || []) { tx.objectStore(n).put(r); if (keep.some((m) => m.key === 'sync')) queue(tx, n, r.id, stamp); }
  });
  await changed('records');
}

// ---- Sync settings and progress (this device only)
// "sync" holds the data repo's name, the token, the encryption key
// (cryptoKey: "key" is taken, it names the meta record), and this
// device's ID. "syncState" holds progress: which files have been read, the
// next file number, and when sync last finished.

const getMeta = (key) => run(['meta'], 'readonly', (tx) => req(tx.objectStore('meta').get(key))).then((r) => r || null);

export const getSyncConfig = () => getMeta('sync');
export const getSyncState = () => getMeta('syncState');

const freshState = () => ({ key: 'syncState', seq: 0, applied: {}, skipped: {}, snapshotSha: null, changesSha: null, configSha: null, lastSyncAt: null });

// Forget what's been read, so the next sync reads everything again. The file
// number keeps counting up, so this device never reuses a file name.
function restartedState(state) {
  return { ...freshState(), seq: state.seq || 0, lastSyncAt: state.lastSyncAt || null };
}

export async function saveSyncConfig(config, { restart = false } = {}) {
  await run(['meta'], 'readwrite', async (tx) => {
    const meta = tx.objectStore('meta');
    meta.put({ ...config, key: 'sync' });
    const state = await req(meta.get('syncState'));
    if (!state || restart) meta.put(state ? restartedState(state) : freshState());
  });
  changed('syncConfig');
}

// patch is an object to merge in, or a function from old state to new.
export async function updateSyncState(patch) {
  return run(['meta'], 'readwrite', async (tx) => {
    const meta = tx.objectStore('meta');
    const current = (await req(meta.get('syncState'))) || freshState();
    const next = { ...(typeof patch === 'function' ? patch(current) : { ...current, ...patch }), key: 'syncState' };
    meta.put(next);
    return next;
  });
}

// The next file number for this device's change files.
export async function nextSyncSeq() {
  return (await updateSyncState((s) => ({ ...s, seq: (s.seq || 0) + 1 }))).seq;
}

// Turns sync off on this device. With removeData, everything the app keeps
// on this device is cleared too. The data repo isn't touched either way.
export async function clearSync({ removeData = false } = {}) {
  const names = removeData ? [...KINDS, 'meta'] : ['meta'];
  await run(names, 'readwrite', (tx) => {
    if (removeData) {
      for (const n of names) tx.objectStore(n).clear();
      return;
    }
    const meta = tx.objectStore('meta');
    meta.delete('sync');
    meta.delete('syncState');
    meta.delete(outboxRange());
  });
  await changed('syncConfig');
  if (removeData) await changed('sync');
}

// Every synced record, deleted ones included, so deletes reach other devices.
export async function allSyncedRecords() {
  const names = Object.keys(SYNCED_STORES);
  const lists = await run(names, 'readonly', (tx) => Promise.all(names.map((n) => req(tx.objectStore(n).getAll()))));
  return names.flatMap((n, i) => lists[i].map((record) => ({ store: n, record })));
}

// Queues every record to send, for the first sync from this device.
export async function queueEverything() {
  const names = Object.keys(SYNCED_STORES);
  const stamp = now();
  await run([...names, 'meta'], 'readwrite', async (tx) => {
    for (const n of names) {
      for (const r of await req(tx.objectStore(n).getAll())) queue(tx, n, r[SYNCED_STORES[n]], stamp);
    }
  });
}

// What's waiting to be sent, each with its record as it is now.
export async function getOutbox() {
  const names = Object.keys(SYNCED_STORES);
  return run([...names, 'meta'], 'readonly', async (tx) => {
    const notes = await req(tx.objectStore('meta').getAll(outboxRange()));
    const out = [];
    for (const note of notes) {
      if (!SYNCED_STORES[note.store]) continue;
      const record = await req(tx.objectStore(note.store).get(note.id));
      if (record) out.push({ note, store: note.store, record });
    }
    return out;
  });
}

export async function outboxCount() {
  return run(['meta'], 'readonly', (tx) => req(tx.objectStore('meta').count(outboxRange())));
}

// After a change file is safely on GitHub: clear the notes it covered,
// unless that record changed again meanwhile (then it goes in the next file).
export async function clearOutbox(notes) {
  await run(['meta'], 'readwrite', async (tx) => {
    const meta = tx.objectStore('meta');
    for (const n of notes) {
      const current = await req(meta.get(n.key));
      if (current && current.at === n.at) meta.delete(n.key);
    }
  });
}

// Record text with its fields in a fixed order, so two copies with the same
// content always compare equal.
function stableText(value) {
  if (Array.isArray(value)) return `[${value.map(stableText).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableText(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

// Which copy of a record wins: the one changed most recently. If both were
// changed in the same millisecond, the larger text wins, so every device
// makes the same choice. Identical copies change nothing.
export function isNewer(incoming, local) {
  if (!local) return true;
  const a = incoming.updatedAt || '';
  const b = local.updatedAt || '';
  if (a !== b) return a > b;
  const ta = stableText(incoming);
  const tb = stableText(local);
  return ta !== tb && ta > tb;
}

// Applies records that came from another device, in one step. The newest copy
// of each record wins.
export async function mergeRemote(items) {
  const stores = Object.keys(SYNCED_STORES);
  const applied = await run([...stores, 'meta'], 'readwrite', async (tx) => {
    const meta = tx.objectStore('meta');
    const done = [];
    for (const item of items) {
      const record = item && item.record;
      if (!SYNCED_STORES[item && item.store] || !record || typeof record !== 'object' || typeof record.id !== 'string') continue;
      const os = tx.objectStore(item.store);
      const local = await req(os.get(record.id));
      if (!isNewer(record, local)) continue;
      os.put(record);
      done.push({ store: item.store, record });
      // A newer copy from elsewhere replaces any unsent change here.
      meta.delete(outboxKey(item.store, record.id));
    }
    return done;
  });
  if (applied.length) await changed('sync');
  return { applied };
}

// ---- Storage protection
// Asks the browser not to clear the app's data on its own. iOS decides
// whether to grant it; Home Screen apps are more likely to get it.

export async function requestPersistence() {
  if (!navigator.storage || !navigator.storage.persist) return null;
  try {
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function isPersisted() {
  if (!navigator.storage || !navigator.storage.persisted) return null;
  try {
    return await navigator.storage.persisted();
  } catch {
    return null;
  }
}
