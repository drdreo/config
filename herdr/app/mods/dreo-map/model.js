const states = ['pending', 'in_progress', 'completed'];
const names = new Map([['pi', 'Pi'], ['claude', 'Claude Code'], ['claude-code', 'Claude Code'], ['codex', 'Codex']]);

// The Pi publisher caps its UTF-8 envelope at 16,000 bytes. Do not retain
// or count malformed, oversized, or previous-process tasks.
export function plan(terminal, app) {
  if (app !== 'pi') return {note: 'No plan reported'};
  const raw = terminal.labels?.['dreo.todos'];
  if (!raw || typeof raw !== 'string') return {note: 'No checklist reported'};
  let bytes = 0;
  for (const ch of raw) {
    const n = ch.codePointAt(0);
    bytes += n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4;
    if (bytes > 16000) return {note: 'Checklist too large'};
  }
  let data;
  try { data = JSON.parse(raw); } catch { return {note: 'Invalid checklist'}; }
  if (!Number.isSafeInteger(data?.pid) || data.pid < 1) return {note: 'Invalid checklist'};
  if (!terminal.foreground?.pid) return {note: 'Checklist owner unavailable'};
  if (data.pid !== terminal.foreground.pid) return {note: 'Stale checklist · process changed'};
  if (data.overflow === true && !('items' in data)) return {note: 'Checklist too large'};
  if ('overflow' in data || !Array.isArray(data.items) || !data.items.every(i =>
    Array.isArray(i) && i.length === 2 && states.includes(i[0]) && typeof i[1] === 'string')) return {note: 'Invalid checklist'};
  const counts = {pending: 0, in_progress: 0, completed: 0};
  for (const [state] of data.items) counts[state]++;
  return {items: data.items, counts, total: data.items.length};
}

// One owner per live terminal: its pane, else the nearest ancestor with a
// pane. Herdr IDs are machine-qualified. A title, repo or cwd is never a key.
export function workMap(spaces, panes, terminals) {
  const groups = spaces.map(space => ({space, rows: [], reports: 0, total: 0, done: 0}));
  const tabs = new Map(groups.flatMap(group => group.space.tabs.map(tab => [tab.id, {group, tab}])));
  const byPane = new Map(panes.filter(p => p.terminal && tabs.has(p.tab)).map(p => [p.terminal, p]));
  const live = new Map(terminals.filter(t => t.state === 'live').map(t => [t.address, t]));
  const coords = new Map();
  for (const {space} of groups) {
    const coord = space.tabs.filter(t => t.name === 'Coordinator');
    if (space.machine != null || coord.length !== 1) continue;
    const roots = panes.filter(p => p.tab === coord[0].id && p.terminal);
    const root = roots.length === 1 && live.get(roots[0].terminal);
    if (root && !root.parent) coords.set(space.id, root.address);
  }
  for (const t of live.values()) {
    const pane = byPane.get(t.address);
    const app = t.report?.app || t.app || t.program?.key;
    if (!pane && !(t.program?.agent || t.report?.app || t.app || t.status)) continue;
    let anchor = t;
    const seen = new Set();
    while (anchor && !byPane.has(anchor.address) && !seen.has(anchor.address)) {
      seen.add(anchor.address);
      anchor = live.get(anchor.parent);
    }
    const source = byPane.get(anchor?.address);
    if (!source) continue;
    const {group, tab} = tabs.get(source.tab);
    const {space} = group;
    const info = plan(t, app);
    if (info.items) { group.reports++; group.total += info.total; group.done += info.counts.completed; }
    const labels = t.labels || {};
    // pr-session and pr-update are opaque invalidation tokens, not counts.
    // The existing store independently verifies the binding when asked.
    const prKey = pane && app === 'pi' && /^t[a-z0-9]+$/.test(t.address) && coords.has(space.id) &&
      coords.get(space.id) === t.parent && labels['herdr.space'] === space.id && labels['herdr.tab'] === tab.id &&
      /^[0-9a-f]{32}$/.test(labels['dreo.pr-session']) && Number.isSafeInteger(t.foreground?.pid)
      ? JSON.stringify([space.id, tab.id, t.address, t.created_ms, t.foreground.pid, labels['dreo.pr-session'], labels['dreo.pr-update']]) : null;
    const status = ['working','blocked','done','idle','error'].includes(t.status) ? t.status : null;
    group.rows.push({tab, status, address: t.address, name: pane?.name || t.name, source: names.get(app) || t.program?.name || 'Terminal', info, prKey,
      jump: pane ? ['pane.focus', {pane: pane.pane}] : ['terminal.peek', {terminal: t.address}]});
  }
  for (const g of groups) g.rows.sort((a,b) => a.tab.index - b.tab.index);
  return groups;
}

// The installed local store emits canonical lowercase GitHub PR URLs; reject
// any unexpected output rather than interpreting it as an empty result.
export function prCount(stdout) {
  const urls = JSON.parse(stdout);
  if (!Array.isArray(urls) || !urls.every(s => typeof s === 'string' &&
    /^https:\/\/github\.com\/[a-z\d][a-z\d-]{0,38}\/(?!\.{1,2}\/)[a-z\d._-]{1,100}\/pull\/[1-9]\d{0,9}$/.test(s) && Number(s.split('/').pop()) <= 2147483647)) throw Error('Invalid PR membership');
  return new Set(urls).size;
}
