// The Sync part of Settings: set up, status, and fixing problems. The work
// itself is in ../sync.js.
import { html, Sheet, toast, useEffect, useState } from '../ui.js';
import * as sync from '../sync.js';
import { shortDate, clock, officeNow } from '../dates.js';

const STATE = { idle: 'Waiting to sync', syncing: 'Syncing…', ok: 'Up to date', offline: 'Offline', error: 'Not synced' };
const when = (iso) => { if (!iso) return 'Not yet'; const n = officeNow(new Date(iso)); return `${n.date === officeNow().date ? 'Today' : shortDate(n.date)}, ${clock(n.minutes)}`; };
const Field = ({ label, hint, ...rest }) => html`<label class="lab">${label}<input class="inp" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" ...${rest} />${hint && html`<span class="body small" style="font-weight: 400">${hint}</span>`}</label>`;

export function SyncCard() {
  const [s, setS] = useState(sync.getStatus());
  const [panel, setPanel] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => sync.onStatus((x) => setS({ ...x })), []);
  const now = async () => { setBusy(true); await sync.syncNow(); setBusy(false); if (!sync.getStatus().problem) toast('Synced.'); };
  return html`<section class="card col"><h2>Sync</h2>${s.state === 'off' ? html`<p class="body">Keep your phone and laptop in step through your own private GitHub repository. Everything is locked with your passphrase before it leaves this device.</p><button type="button" class="btn" onClick=${() => setPanel('setup')}>Set up sync</button>`
    : html`<dl class="facts"><dt>Status</dt><dd>${STATE[s.state] || ''}</dd><dt>Last synced</dt><dd>${when(s.lastSyncAt)}</dd><dt>Waiting to send</dt><dd>${s.waiting || 0}</dd><dt>Repository</dt><dd>${s.repo}</dd></dl>${s.problem && html`<p class="warn">${s.problem.text}</p>`}
      ${s.problem && s.problem.kind === 'auth' && html`<button type="button" class="btn" onClick=${() => setPanel('token')}>Paste a new token</button>`}${s.problem && s.problem.kind === 'wrong-key' && html`<button type="button" class="btn" onClick=${() => setPanel('pass')}>Enter the passphrase</button>`}
      <div class="pair"><button type="button" class="btn" disabled=${busy} onClick=${now}>${busy ? 'Syncing…' : 'Sync now'}</button><button type="button" class="btn" onClick=${() => setPanel('off')}>Turn off here</button></div>`}
    ${panel && html`<${Panel} kind=${panel} onClose=${() => setPanel(null)} />`}</section>`;
}

function Panel({ kind, onClose }) {
  const [checked, setChecked] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(false);
  const run = (fn) => async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); setBusy(true); setError(''); try { await fn(f); } catch (x) { setError(x.message || String(x)); } setBusy(false); };
  const done = (text) => { onClose(); const p = sync.getStatus().problem; toast(p ? p.text : text); };
  const oops = error && html`<p class="warn" role="alert">${error}</p>`;
  const go = (label) => html`<button type="submit" class="main-btn" disabled=${busy}>${busy ? 'Working…' : label}</button>`;
  if (kind === 'token') return html`<${Sheet} title="Paste a new token" onClose=${onClose}><form class="col wide-gap" onSubmit=${run(async (f) => { await sync.updateToken(f.token); done('Token saved. Synced.'); })}><p class="body">GitHub stopped accepting this device’s token. Make a new one for the same repository, then paste it here.</p><${Field} data-focus name="token" type="password" label="Token" hint="Starts with github_pat_" />${oops}${go('Save and sync')}</form><//>`;
  if (kind === 'pass') return html`<${Sheet} title="Enter the passphrase" onClose=${onClose}><form class="col wide-gap" onSubmit=${run(async (f) => { await sync.updatePassphrase(f.pass); done('Synced.'); })}><p class="body">Sync was set up again with a new passphrase. Enter it here.</p><${Field} data-focus name="pass" type="password" label="Passphrase" />${oops}${go('Save and sync')}</form><//>`;
  if (kind === 'off') return html`<${Sheet} title="Turn off sync on this device" onClose=${onClose}><p class="body">This device stops syncing and forgets the token and passphrase. Your other device and the repository don’t change.</p>${oops}<button type="button" class="main-btn" onClick=${async () => { await sync.turnOff(); done('Sync is off on this device.'); }}>Turn off, keep my data here</button><button type="button" class="btn bad" onClick=${async () => { await sync.turnOff({ removeData: true }); done('Sync is off, and this device’s data was removed.'); }}>Turn off and erase this device’s data</button><//>`;
  if (!checked) return html`<${Sheet} title="Set up sync" onClose=${onClose}><form class="col wide-gap" onSubmit=${run(async (f) => setChecked(await sync.checkRepo(f.repo, f.token)))}>
      <details><summary>How to make the repository and token</summary><ol><li>On github.com, make a new repository set to <b>Private</b>. Use it only for this app’s data.</li><li>Go to Settings → Developer settings → Personal access tokens → Fine-grained tokens, then Generate new token.</li><li>Under Repository access, choose Only select repositories and pick the new one.</li><li>Under Permissions, set Contents to Read and write. Nothing else is needed.</li><li>Copy the token into your password manager. Use the same one on each device.</li></ol></details>
      <${Field} data-focus name="repo" label="Private repository" placeholder="your-name/routes-data" /><${Field} name="token" type="password" label="Token" hint="Starts with github_pat_" />${oops}${go('Continue')}</form><//>`;
  return html`<${Sheet} title=${checked.existing ? 'Enter your passphrase' : 'Choose a passphrase'} onClose=${onClose}><form class="col wide-gap" onSubmit=${run(async (f) => { if (!checked.existing) { const p = sync.passphraseProblem(f.pass, f.again); if (p) throw new Error(p); } await sync.turnOn(checked, f.pass); done('Sync is on. This device is up to date.'); })}>
    <p class="body">${checked.existing ? 'Sync is already set up in this repository. Use the passphrase you chose then.' : 'It locks your data before it leaves this device. You’ll type it once on each device. Save it in your password manager now: if it’s lost, the copy on GitHub can’t be opened.'}</p>
    <${Field} data-focus name="pass" type="password" label="Passphrase" hint=${checked.existing ? '' : `At least ${sync.MIN_PASSPHRASE} characters. A few random words works well.`} />${!checked.existing && html`<${Field} name="again" type="password" label="Type it again" />`}${oops}${go('Turn on sync')}
    ${checked.existing && (again ? html`<p class="body">This removes the synced copy on GitHub so you can choose a new passphrase. Everything on your devices stays.</p><button type="button" class="btn bad" disabled=${busy} onClick=${async () => { setBusy(true); setError(''); try { setChecked(await sync.startOver(checked)); setAgain(false); } catch (x) { setError(x.message); } setBusy(false); }}>Remove it and start over</button>` : html`<button type="button" class="link" onClick=${() => setAgain(true)}>Forgot it? Start over with a new one</button>`)}</form><//>`;
}
