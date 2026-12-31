// Backup files: checking one before import, and handing one to the user.
import { SCHEMA_VERSION } from './store.js';

const KINDS = ['trips', 'visits', 'partners', 'prefs'];

export function checkBackup(data) {
  if (!data || typeof data !== 'object' || data.format !== 'routes-backup') return { ok: false, error: 'That file isn’t a backup from this app.' };
  if (data.formatVersion !== 1 || !(data.schemaVersion <= SCHEMA_VERSION)) return { ok: false, error: 'That backup came from a newer version. Update the app first, then try again.' };
  if (KINDS.some((k) => !Array.isArray(data[k]) || data[k].some((r) => !r || typeof r.id !== 'string'))) return { ok: false, error: 'That backup is damaged, so nothing was changed.' };
  const live = (k) => data[k].filter((r) => !r.deleted).length;
  return { ok: true, backup: data, summary: { exportedAt: data.exportedAt || '', trips: live('trips'), visits: live('visits'), partners: live('partners') } };
}
export const backupName = (date) => `routes-backup-${date}.json`;

// On iPhone this opens the Share sheet ("Save to Files" is there). Elsewhere
// it downloads the file. Returns 'shared', 'downloaded' or 'cancelled'.
export async function handOver(name, text) {
  const file = new File([text], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; } catch (error) { if (error && error.name === 'AbortError') return 'cancelled'; }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}
