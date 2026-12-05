import { View, div, PathBuilder } from 'gpui-kit';
import { v_flex, h_flex } from 'gpui-base';
import { spaces, panes, terminals, run, theme, exec, home, appHome } from 'herdr';
import { workMap, prCount } from './model.js';
import { graph, taskText } from './canvas.js';
import { Camera } from './camera.js';

const compact = s => s.replace(/\s+/g,' ').trim() || '(untitled task)';
const text = (value,color) => div().text_color(color).truncate().child(value);
const ink = (state,t) => ({completed:t.done,in_progress:t.working,pending:t.muted,working:t.working,blocked:t.blocked,error:t.blocked,done:t.done,idle:t.idle}[state] || t.dim);
const toggle = (set,key,cx) => { if (set.has(key)) set.delete(key); else set.add(key); cx.notify(); };
function button(id,title,action,t,z=1) {
  return div().id(id).px(5*z).py(2*z).rounded(4*z).text_color(t.accent).cursor_pointer()
    .hover(el=>el.bg(t.hover)).on_click((_e,cx)=>action(cx)).child(title);
}
function dot(color,size) { return div().size(size).flex_none().rounded_full().bg(color); }
function bar(counts,width,z,t) {
  const total = counts.completed+counts.in_progress+counts.pending;
  const meter = h_flex().flex_none().rounded_full().overflow_hidden().w(width*z).h(4*z).bg(t.border);
  for (const state of ['completed','in_progress','pending']) if (counts[state])
    meter.child(div().h_full().flex_none().w(width*z*counts[state]/total).bg(ink(state,t)));
  return meter;
}

// Draw behind the hit targets. One bounded native path per edge, so a long
// branch doesn't create a raster surface the size of the whole graph.
function wire(a,b,side,z,color) {
  let points;
  if (!side) {
    const x=a.x+a.w/2, y=a.y+a.h, end=b.x+b.w/2, mid=(y+b.y)/2;
    points=[[x,y],[x,mid],[end,mid],[end,b.y]];
  } else {
    const rail=b.x-13, end=b.y+b.h/2;
    const start=a.kind==='tab' ? [a.x,a.y+a.h/2] : [rail,a.y+a.h];
    points=[start,[rail,start[1]],[rail,start[1]+4],[rail,start[1]+8],
      [rail,end-5],[rail,end],[rail+4,end],[b.x,end]];
  }
  const xs=points.map(p=>p[0]), ys=points.map(p=>p[1]);
  const x=Math.min(...xs)-2, y=Math.min(...ys)-2, w=Math.max(...xs)-x+2, h=Math.max(...ys)-y+2;
  const p=points.map(([px,py])=>[`${(px-x)/w*100}%`,`${(py-y)/h*100}%`]);
  const path=PathBuilder.stroke(1.7*z).move_to(...p[0]).cubic_bezier_to(...p[3],...p[1],...p[2]);
  if (side) path.line_to(...p[4]).cubic_bezier_to(...p[7],...p[5],...p[6]);
  return window.paint_path(path.build(),color).absolute().left(x*z).top(y*z).w(w*z).h(h*z);
}

export default class WorkMap extends View {
  init() { this.folded=new Set(); this.expanded=new Set(); this.pages=new Map(); this.prs=new Map(); this.camera=new Camera(); }

  // Deliberate, local-only membership read on click. Never query GitHub.
  readPRs(row,cx) {
    const entry={label:'Reading…',busy:true}; this.prs.set(row.prKey,entry); cx.notify();
    cx.spawn(async cx=>{
      try {
        const result=await exec(home()+'/.local/bin/dreo-pr-store',['list',row.address],{cwd:home(),timeout:10000});
        if (result.code!==0) throw Error('Read failed');
        const n=prCount(result.stdout);
        entry.label=`${n ? `${n} recorded PR${n===1?'':'s'}` : 'No PRs returned'} · ${new Date().toISOString().slice(11,16)} UTC`;
      } catch { entry.label='PR count unavailable'; }
      entry.busy=false; cx.notify();
    });
  }

  node(n,t,z) {
    const d=n.data, fixed=el=>el.absolute().left(n.x*z).top(n.y*z).w(n.w*z).h(n.h*z).overflow_hidden();
    const box=(color,bg)=>fixed(v_flex().id(n.id).justify_center().px(9*z).gap(2*z).rounded(9*z).border_1().border_color(color).bg(bg));
    const label=(title,color)=>text(title,color).text_size(10*z).font_semibold();
    const click=fn=>cx=>{if (!this.camera.moved) fn(cx);};
    const control=(id,title,action)=>button(id,title,click(action),t,z);
    if (n.kind==='space') {
      const {space}=d, name=`${space.index}. ${space.name}${space.machine ? ` · ${space.machine}` : ''}`;
      return box(t.accent,t.raised).cursor_pointer().hover(el=>el.bg(t.hover)).tooltip('Click to fold or expand this space')
        .on_click((_e,cx)=>{if (!this.camera.moved) toggle(this.folded,space.id,cx);})
        .child(label(`${this.folded.has(space.id)?'▸':'▾'}  SPACE`,t.accent))
        .child(text(name,t.foreground).text_size(15*z).font_semibold())
        .child(text(`${d.rows.length} live · ${d.reports} reporting${d.total ? ` · ${d.done}/${d.total} done` : ''}`,t.muted).text_size(10*z));
    }
    if (n.kind==='tab') return box(t.border,t.chrome).cursor_pointer().hover(el=>el.bg(t.hover))
      .tooltip('Go to tab: '+d.name).on_click(()=>{if (!this.camera.moved) run('tab.select',{id:d.id});})
      .child(label('TAB',t.dim)).child(text(d.name,t.foreground).font_semibold());
    if (n.kind==='task') {
      const title=`${taskText[d.state]}: ${compact(d.subject)}`, color=ink(d.state,t);
      return box(color,t.surface).tooltip(title).child(h_flex().items_center().gap(6*z).child(dot(color,6*z)).child(text(title,t.foreground).flex_1().min_w(0)));
    }
    if (n.kind==='pages') {
      const step=delta=>cx=>{this.pages.set(d.address,d.page+delta);cx.notify();};
      const nav=fixed(h_flex().id(n.id).items_center().gap(4*z));
      if (d.page) nav.child(control('prev-'+d.address,'‹ Prev',step(-1)));
      nav.child(text(`${d.page+1}/${d.count}`,t.muted));
      if (d.page+1<d.count) nav.child(control('next-'+d.address,'Next ›',step(1)));
      return nav;
    }
    const {info,address,status}=d, c=info.counts;
    const color=!c || !info.total ? t.border : c.in_progress ? t.working : c.completed===info.total ? t.done : t.muted;
    const card=box(color,t.surface);
    const head=h_flex().items_center().gap(5*z).child(label(d.source,t.accent));
    if (status) head.child(dot(ink(status,t),6*z)).child(label('Session '+status,t.muted));
    card.child(head).child(text(d.name && d.name!==address ? `${d.name} · ${address}` : address,t.foreground).text_size(13*z).font_semibold());
    if (info.total) {
      card.child(bar(c,n.w-22,z,t)).child(text(`${c.completed}/${info.total} done · ${c.in_progress} active · ${c.pending} pending`,t.muted));
      const preview=info.items.find(([s])=>s==='in_progress') || info.items.find(([s])=>s==='pending') || info.items.at(-1);
      const detail=`${taskText[preview[0]]}: ${compact(preview[1])}`;
      card.child(text(detail,ink(preview[0],t)).tooltip(detail));
    } else card.child(text(info.note || 'Empty checklist',t.muted));
    const actions=h_flex().items_center().gap(2*z).child(control('go-'+address,'Open ↗',()=>run(...d.jump)));
    if (info.total) actions.child(control('items-'+address,this.expanded.has(address)?'Hide tasks':`Tasks (${info.total})`,cx=>toggle(this.expanded,address,cx)));
    const read=this.prs.get(d.prKey);
    if (d.prKey && appHome()===home()+'/.config/herdr-app' && !read?.busy) actions.child(control('prs-'+address,read?'Recount PRs':'PR count',cx=>this.readPRs(d,cx)));
    card.child(actions); if (read) card.child(text(read.label,t.dim));
    return card;
  }

  overview(g,t) {
    const c=this.camera,w=108,h=40,k=Math.min((w-6)/g.w,(h-6)/g.h),ox=(w-g.w*k)/2,oy=(h-g.h*k)/2;
    const mini=div().id('map-overview').relative().w(w).h(h).flex_none().overflow_hidden().bg(t.surface).rounded(4).cursor_pointer()
      .tooltip('Click to center the map at this point').on_mouse_down('left',(e,cx)=>{
        if (!e.local_position) return;
        c.go({x:(e.local_position.x-ox)/k,y:(e.local_position.y-oy)/k}); cx.notify();
      });
    for (const n of g.nodes) mini.child(div().absolute().left(ox+n.x*k).top(oy+n.y*k).w(Math.max(1,n.w*k)).h(Math.max(1,n.h*k))
      .bg(n.kind==='space'?t.accent:t.muted));
    // Clip the viewfinder before drawing it: at Fit it can extend far beyond
    // the map in one axis, and its visible outline should remain meaningful.
    const left=Math.max(0,ox-c.x*k/c.zoom),top=Math.max(0,oy-c.y*k/c.zoom);
    const right=Math.min(w,ox+(c.width-c.x)*k/c.zoom),bottom=Math.min(h,oy+(c.height-c.y)*k/c.zoom);
    if (right>left && bottom>top) mini.child(div().absolute().left(left).top(top).w(right-left).h(bottom-top).border_1().border_color(t.accent));
    return mini;
  }

  render() {
    const groups=workMap(spaces(),panes(),terminals()),t=theme(),c=this.camera,z=c.zoom;
    const keys=new Set(groups.flatMap(g=>g.rows.map(r=>r.prKey)));
    for (const key of this.prs.keys()) if (!keys.has(key)) this.prs.delete(key);
    const g=graph(groups,{width:c.width/0.9,folded:this.folded,expanded:this.expanded,pages:this.pages});
    const byId=new Map(g.nodes.map(n=>[n.id,n]));
    const root=v_flex().size_full().min_w(0).min_h(0).bg(t.canvas).text_color(t.foreground);
    const toolbar=h_flex().flex_none().items_center().flex_wrap().gap(6).px(10).py(6).text_size(12).bg(t.chrome);
    const zoom=factor=>cx=>{c.zoomAt(factor);cx.notify();};
    toolbar.child(text('Work Map',t.foreground).text_size(16).font_semibold()).child(text(`${groups.length} spaces`,t.muted))
      .child(div().flex_1()).child(this.overview(g,t)).child(button('fit-map','Fit map',cx=>{c.fit(g);cx.notify();},t))
      .child(button('zoom-out','−',zoom(z/1.25),t)).child(button('zoom-reset',`${Math.round(z*100)}%`,zoom(1),t)).child(button('zoom-in','+',zoom(z*1.25),t));
    root.child(toolbar);
    root.child(div().flex_none().px(10).py(4).text_size(11).text_color(t.muted).child('Drag or two-finger scroll to pan  ·  Wheel or pinch to zoom  ·  Click the overview to jump'));
    const viewport=div().id('map-viewport').relative().flex_1().min_h(0).min_w(0).overflow_hidden().bg(t.canvas)
      .on_size_change(({width,height},cx)=>{if(width>0 && height>0 && (width!==c.width || height!==c.height)){c.width=width;c.height=height;cx.notify();}})
      .on_scroll_wheel((e,cx)=>{c.wheel(e);cx.stop_propagation();cx.notify();})
      .on_pinch((e,cx)=>{if(e.delta){c.zoomAt(c.zoom*(1+e.delta),e.local_position);cx.stop_propagation();cx.notify();}});
    if (c.drag) viewport.cursor_grabbing(); else viewport.cursor_grab();
    for (const b of ['left','middle']) viewport.on_mouse_down(b,(e,cx)=>{c.down(e);cx.notify();})
      .on_mouse_up(b,(e,cx)=>{if(c.up(e.button)) cx.notify();});
    if (c.drag) viewport.on_window_mouse_move((e,cx)=>{if(c.move(e)) cx.notify();})
      .on_window_mouse_up(c.drag.button,(e,cx)=>{if(c.up(e.button)) cx.notify();});
    if (!groups.length) return root.child(viewport.child(div().p(14).text_color(t.muted).child('No spaces available.')));
    const plane=div().absolute().left(c.x).top(c.y).w(g.w*z).h(g.h*z).text_size(11*z);
    for (const e of g.edges) {
      const a=byId.get(e.from),b=byId.get(e.to);
      plane.child(wire(a,b,e.side,z,b.kind==='task' ? ink(b.data.state,t) : a.kind==='space' ? t.accent : t.dim));
    }
    for (const n of g.nodes) plane.child(this.node(n,t,z));
    return root.child(viewport.child(plane));
  }
}
