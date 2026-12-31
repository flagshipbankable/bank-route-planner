// Starts the app and draws the current screen.
import { html, Toast, toast, useEffect, useState } from './ui.js';
import { render } from './lib/preact.js';
import { S, D, SCREENS, onRender, redraw, reload, restoreDraft, fixScreen, go, set, trip, today } from './state.js';
import { loadData, refreshData } from './data.js';
import * as store from './store.js';
import * as sync from './sync.js';
import { startServiceWorker, applyUpdate } from './sw-client.js';
import { Plan, Towns, Day } from './screens/plan.js';
import { Trip, Note, Branch } from './screens/trip.js';
import { Take } from './screens/take.js';
import { StateMap, Year } from './screens/map.js';
import { Today, Partners, Log, Settings, warmSettings } from './screens/home.js';

const VIEWS = { today: Today, plan: Plan, towns: Towns, day: Day, trip: Trip, take: Take, note: Note, branch: Branch, partners: Partners, map: StateMap, year: Year, log: Log, settings: Settings };
const TAB = { today: 'today', trip: 'today', take: 'today', note: 'today', settings: 'today', plan: 'plan', towns: 'plan', day: 'plan', year: 'plan', partners: 'partners', branch: 'partners', map: 'map', log: 'log' };
const line = (d) => html`<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const TABS = [
  ['today', 'Today', line(html`<path d="M12 3v18M5 5h11l3 3-3 3H5z" />`)],
  ['plan', 'Plan', line(html`<circle cx="6" cy="19" r="2.5" /><circle cx="18" cy="5" r="2.5" /><path d="M8.5 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5" />`)],
  ['partners', 'Partners', line(html`<path d="M12 3l2.7 5.8 6.3.8-4.7 4.3 1.3 6.2L12 17l-5.6 3.1 1.3-6.2L3 9.6l6.3-.8z" />`)],
  ['map', 'Map', line(html`<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15" />`)],
  ['log', 'Log', line(html`<path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h4" />`)],
];

function App() {
  const [, tick] = useState(0);
  const wideNow = () => matchMedia('(min-width: 1000px)').matches;
  const [wide, setWide] = useState(wideNow());
  useEffect(() => { onRender(() => tick((n) => n + 1)); const f = () => setWide(wideNow()); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  fixScreen();
  const View = VIEWS[S.screen];
  const tab = TAB[S.screen];
  const problem = sync.getStatus().problem;
  return html`<div class="app">
    ${S.update && html`<button type="button" class="good" style="border: 0; border-radius: 0; text-align: center; width: 100%" onClick=${() => applyUpdate()}>A new version is ready. Tap to update.</button>`}
    ${problem && problem.needsAction && S.screen !== 'settings' && html`<button type="button" class="due" style="border: 0; border-radius: 0; width: 100%; justify-content: center" onClick=${() => go('settings')}>Sync needs a fix. Tap to see it.</button>`}
    <${View} key=${`${S.screen}${S.visit || ''}`} wide=${wide} />
    <nav class="tabs" aria-label="Main"><div>${TABS.map(([id, label, art]) => html`<button type="button" key=${id} aria-current=${tab === id ? 'page' : 'false'} onClick=${() => go(id, id === 'plan' ? { list: S.road ? null : S.list, road: false, from: 'plan' } : { road: false })}>${art}<span>${label}</span></button>`)}</div></nav>
    <${Toast} /></div>`;
}

const root = document.getElementById('app');
const Boot = ({ text, retry }) => html`<div class="boot"><h1>Routes</h1><p class="body">${text}</p>${retry && html`<button type="button" class="btn" onClick=${() => location.reload()}>Try again</button>`}</div>`;

async function start() {
  render(html`<${Boot} text="Getting the bank list…" />`, root);
  startServiceWorker({ onUpdateReady: () => set({ update: true }) });
  try { await loadData(document.documentElement.dataset.data || 'data/'); } catch (e) {
    console.error(e);
    render(html`<${Boot} retry text="The bank list couldn’t load. The first time you open the app, it needs an internet connection." />`, root);
    return;
  }
  restoreDraft();
  const hash = location.hash.slice(1);
  if (SCREENS.includes(hash)) S.screen = hash;
  await reload();
  // Mid-trip, open straight to the current stop.
  const now = trip(today());
  if (!hash && now && now.status === 'going') Object.assign(S, { screen: 'trip', trip: now.date });
  history.replaceState(null, '', `#${S.screen}`);
  render(null, root);
  render(html`<${App} />`, root);
  store.onChange((what) => (what === 'syncConfig' ? null : reload()));
  sync.onStatus(() => redraw());
  sync.onMerged(({ count }) => { if (count) toast('Updated from your other device.'); });
  sync.startSync();
  store.requestPersistence();
  warmSettings();
  refreshData(document.documentElement.dataset.data || 'data/').then((fresh) => { if (fresh) toast('A newer bank list is ready for next time.'); }).catch(() => {});
  // A new day or a new minute changes what's shown.
  setInterval(() => { if (document.visibilityState === 'visible') redraw(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reload(); });
}
start();
