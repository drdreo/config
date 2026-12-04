// The tab owns the lead. A peek/focus, remote address or terminal title never does.
export function context(spaces, panes, terminals) {
  const space = spaces.find(s => s.active);
  const tab = space?.tabs.find(t => t.active);
  if (!tab || space.machine !== null) return null;
  const live = new Map(terminals.filter(t => t.state === 'live' && /^t[a-z0-9]+$/.test(t.address)).map(t => [t.address, t]));
  const roots = new Set();
  for (const pane of panes.filter(p => p.tab === tab.id && p.terminal)) {
    let t = live.get(pane.terminal);
    const seen = new Set();
    // A task lead is itself a child of the space coordinator, not the tree root.
    // Walk past kept specialists, but never borrow an ancestor from another tab.
    while (t && !seen.has(t.address)) {
      seen.add(t.address);
      const p = live.get(t.parent), labels = t.labels || {};
      if ((labels['herdr.tab'] && labels['herdr.tab'] !== tab.id) ||
          (labels['herdr.space'] && labels['herdr.space'] !== space.id)) break;
      if (labels['herdr.tab'] === tab.id && labels['herdr.space'] === space.id &&
          (!t.parent || (p && p.labels?.['herdr.tab'] !== tab.id && p.labels?.['herdr.space'] === space.id)) &&
          labels['dreo.pr-session']) { roots.add(t); break; }
      t = p;
    }
  }
  if (roots.size !== 1) return null;
  const [lead] = roots;
  return {lead: lead.address, key: JSON.stringify([space.id, tab.id, lead.address, lead.labels['dreo.pr-session']]),
    update: lead.labels['dreo.pr-update'] || ''};
}

export function shown(node) {
  if (!node || node.hidden) return false;
  if (node.content?.mod === 'dreo-session-prs') return true;
  const kids = node.children || [];
  return node.type === 'stack' ? shown(kids.find(k => k.id === node.active) || kids[0]) : kids.some(shown);
}

export function membership(text) {
  const urls = JSON.parse(text);
  const pattern = /^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]{0,38}\/([A-Za-z0-9_.-]{1,100})\/pull\/([1-9][0-9]{0,9})$/;
  if (!Array.isArray(urls) || !urls.every(url => {
    const match = typeof url === 'string' && pattern.exec(url);
    return match && match[0] === url && !['.', '..'].includes(match[1]) && Number(match[2]) <= 2147483647;
  })) throw Error('Invalid membership');
  return [...new Set(urls)];
}
