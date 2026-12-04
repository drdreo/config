// The tab aggregate may flatten errors into blocked and excludes headless
// descendants. Human waits come from the live Core word, not that aggregate.
export function taskNavigation(space, panes, live) {
  const coords = space.tabs.filter(t => t.name === 'Coordinator');
  if (coords.length !== 1) return [];
  const roots = panes.filter(p => p.tab === coords[0].id && p.terminal);
  if (roots.length !== 1) return [];
  const byId = new Map(live.map(a => [a.address, a]));
  const root = byId.get(roots[0].terminal);
  if (!root || root.parent) return [];
  const paneTab = new Map(panes.map(p => [p.terminal, p.tab]));
  const tasks = new Map(live.filter(a => a.parent === root.address && paneTab.has(a.address)).map(a => [paneTab.get(a.address), new Set()]));
  for (const agent of live) {
    if (agent.status !== 'blocked' && agent.status !== 'error') continue;
    let lead = agent;
    const path = new Set();
    while (lead && lead.parent !== root.address && !path.has(lead.address)) {
      path.add(lead.address);
      lead = byId.get(lead.parent);
    }
    if (lead?.parent !== root.address) continue;
    const tab = paneTab.get(lead.address);
    if ([...path].some(id => paneTab.has(id) && paneTab.get(id) !== tab)) continue;
    tasks.get(tab)?.add(agent.status);
  }
  return space.tabs.filter(tab => tab.id !== coords[0].id && tasks.has(tab.id)).map(tab => {
    const states = tasks.get(tab.id);
    return {...tab, status: states.has('blocked') ? 'blocked' : states.has('error') ? 'error' : tab.status};
  });
}
