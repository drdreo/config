// Coordinates are logical pixels at 100%. Each space is a separate tree.
// A tab owns a lane; its sessions share a side rail, never a session→session
// edge. Space islands wrap at the viewport; wide spaces can be panned across.
export const PAGE = 5;
const LANE = 258, GAP = 24, PAD = 18;
export const taskText = {pending: 'Pending', in_progress: 'Active', completed: 'Done'};

export function graph(groups, {width, folded, expanded, pages}) {
  const nodes = [], edges = [];
  let x = PAD, y = PAD, shelf = 0, right = PAD;
  for (const group of groups) {
    const {space, rows} = group;
    const lanes = new Map();
    if (!folded.has(space.id)) for (const row of rows) {
      if (!lanes.has(row.tab.id)) lanes.set(row.tab.id, []);
      lanes.get(row.tab.id).push(row);
    }
    const w = Math.max(1, lanes.size) * LANE;
    if (x > PAD && x + w + PAD > width) { x = PAD; y += shelf + GAP; shelf = 0; }
    let bottom = y;
    const node = (kind, id, left, top, w, h, data) => {
      const n = {kind, id, x:left, y:top, w, h, data}; nodes.push(n);
      bottom = Math.max(bottom, top+h); return n;
    };
    const link = (a,b,side=false) => edges.push({from:a.id,to:b.id,side});
    // Keep the hub reachable even when one space fans out past the viewport.
    const center = Math.max(LANE, Math.min(w, width - 2*PAD))/2;
    const hub = node('space','group-'+space.id,x+center-110,y,220,72,group);
    let lane = x;
    for (const [tabId, sessions] of lanes) {
      const tab = node('tab','tab-'+tabId,lane+20,y+116,195,46,sessions[0].tab);
      link(hub,tab);
      let top = tab.y + tab.h + 30;
      for (const row of sessions) {
        const session = node('session','session-'+row.address,lane+22,top,226,137,row);
        link(tab,session,sessions.length > 1);
        top += session.h + 14;
        if (row.info.total && expanded.has(row.address)) {
          const count = Math.ceil(row.info.total/PAGE);
          const page = Math.min(pages.get(row.address) || 0,count-1);
          const items = row.info.items.slice(page*PAGE,(page+1)*PAGE);
          items.forEach(([state,subject],i) => {
            const leaf = node('task',`task-${row.address}-${page*PAGE+i}`,lane+42,top,206,35,{state,subject});
            link(session,leaf,true); top += leaf.h+6;
          });
          if (count > 1) {
            node('pages','pages-'+row.address,lane+42,top,206,28,{address:row.address,page,count}); top += 34;
          }
        }
        top += 8;
      }
      lane += LANE;
    }
    right = Math.max(right,x+w); shelf = Math.max(shelf,bottom-y); x += w+GAP;
  }
  return {nodes,edges,w:right+PAD,h:y+shelf+PAD};
}
