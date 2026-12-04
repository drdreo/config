// Anchor at the sole live root in the unique Coordinator tab, never at the
// focused terminal. A headless helper inherits its nearest lead's task tab.
export function context(space, panes, terminals) {
  const coords = space?.tabs.filter(t => t.name === 'Coordinator') ?? [];
  if (coords.length !== 1) return null;
  const coord = coords[0];
  const roots = panes.filter(p => p.tab === coord.id && p.terminal);
  if (roots.length !== 1) return null;
  const live = terminals.filter(t => t.state === 'live');
  const root = live.find(a => a.address === roots[0].terminal);
  if (!root || root.parent) return null;
  const tabs = new Map(panes.map(p => [p.terminal, p.tab]));
  const groups = new Map(space.tabs.filter(t => t !== coord && (coord.active || t.active)).map(tab => [tab.id, {tab, rows: []}]));
  const children = new Map();
  for (const agent of live) {
    if (!children.has(agent.parent)) children.set(agent.parent, []);
    children.get(agent.parent).push(agent);
  }
  for (const lead of children.get(root.address) ?? []) {
    const group = groups.get(tabs.get(lead.address));
    if (!group) continue;
    const pending = [lead];
    while (pending.length) {
      const agent = pending.pop();
      if (tabs.has(agent.address) && tabs.get(agent.address) !== group.tab.id) continue;
      if (agent === lead || agent.app || agent.program?.agent || agent.status) group.rows.push({agent});
      pending.push(...(children.get(agent.address) ?? []));
    }
  }
  const tasks = [...groups.values()].filter(g => g.rows.length);
  if (!coord.active && !tasks.length) return null;
  const tab = coord.active ? coord : tasks[0].tab;
  return {key: JSON.stringify([space.id, tab.id, root.address]), coordinator: coord.active, title: coord.active ? space.name : tab.name, tasks};
}

const states = ['in_progress', 'pending', 'completed'];
export function feed(agent) {
  if ((agent.report?.app || agent.app || agent.program?.key) !== 'pi') return {missing: true};
  const raw = agent.labels?.['dreo.todos'];
  if (typeof raw !== 'string') return {missing: true};
  // Match the producer's UTF-8 byte limit before parsing an untrusted label.
  let bytes = 0;
  for (const ch of raw) {
    const cp = ch.codePointAt(0);
    bytes += cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
    if (bytes > 16000) return {overflow: true};
  }
  let data;
  try { data = JSON.parse(raw); } catch { return {missing: true}; }
  if (!Number.isSafeInteger(data?.pid) || data.pid < 1 || data.pid !== agent.foreground?.pid) return {missing: true};
  if (data.overflow === true && !('items' in data)) return {overflow: true};
  if ('overflow' in data || !Array.isArray(data.items) || !data.items.every(item => Array.isArray(item) && item.length === 2 && states.includes(item[0]) && typeof item[1] === 'string')) return {missing: true};
  return {items: data.items};
}
