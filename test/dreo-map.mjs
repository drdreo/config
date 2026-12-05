import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {graph, PAGE} from '../herdr/app/mods/dreo-map/canvas.js';
import {plan, workMap, prCount} from '../herdr/app/mods/dreo-map/model.js';

const space = (id, index, names) => ({id, index, name: 'monorepo', folder: '/same/repo', machine: null,
  tabs: names.map((name,i) => ({id: id+i, index: i+1, name}))});
const spaces = [space('s',1,['Coordinator','Build']), space('u',2,['Build']), space('v',3,['Map'])];
const pane = (terminal, tab) => ({terminal, tab, pane:'p'+terminal, cwd:'/same/repo'});
const panes = [pane('t0','s0'),pane('t1','s1'),pane('t2','s1'),pane('t3','u0'),pane('t4','u0'),{tab:'v0',pane:'pm',mod:'dreo-map'}];
const pi = (address,parent,items) => ({address,parent,report:{app:'pi'},program:{agent:true},state:'live',foreground:{pid:20},
  labels: items && {'dreo.todos':JSON.stringify({pid:20,items})}});
const lead = pi('t1','t0',[['in_progress','Fix build'],['completed','Read spec'],['pending','Run tests']]);
Object.assign(lead.labels,{'herdr.space':'s','herdr.tab':'s1','dreo.pr-session':'a'.repeat(32)});
const native = (address,app) => ({...pi(address,null,[['completed','old Pi item']]),status:'done',report:{app}});
const terminals = [pi('t0',null),lead,native('t2','claude-code'),pi('t3',null,[]),native('t4','codex'),pi('t5','t1',[['pending','Review fixture']]),
  pi('cycle','cycle',[]),pi('outside',null,[['pending','Unowned']]),{...pi('old','t1',[]),state:'finished'}];

test('spaces with identical repo, space and tab names; split sessions and a headless child are counted exactly once', () => {
  const [s,u,v] = workMap(spaces,panes,terminals);
  assert.deepEqual([s,u,v].map(g => [g.space.id,g.rows.map(r => r.address),g.reports,g.done,g.total]),[
    ['s',['t0','t1','t2','t5'],2,1,4],['u',['t3','t4'],1,0,0],['v',[],0,0,0]]);
  assert.deepEqual(s.rows[1].jump,['pane.focus',{pane:'pt1'}]);
  assert.deepEqual(s.rows[3].jump,['terminal.peek',{terminal:'t5'}]);
  assert.equal(u.rows[0].info.total,0);
  for (const [r,source] of [[s.rows[2],'Claude Code'],[u.rows[1],'Codex']]) {
    assert.equal(r.source,source); assert.deepEqual(r.info,{note:'No plan reported'});
  }
  assert.equal(s.rows[0].info.note,'No checklist reported');
  assert.deepEqual(s.rows[1].info.counts,{pending:1,in_progress:1,completed:1});
});
test('stale, invalid, oversized and missing PID are not empty or completed checklists', () => {
  const read = raw => plan({...lead,labels:{'dreo.todos':raw}},'pi');
  assert.match(read('{"pid":19,"items":[]}').note,/Stale/);
  assert.match(plan({...lead,foreground:null},'pi').note,/unavailable/);
  for (const raw of ['{','null','{}','{"pid":20,"items":[["idle","x"]]}']) assert.match(read(raw).note,/Invalid/);
  for (const raw of ['{"pid":20,"overflow":true}','界'.repeat(5400)]) assert.match(read(raw).note,/too large/);
});
test('local bound lead only; PR count dedupes the same URL, keys change on rebinding', () => {
  const row = (ss,pp,tt) => workMap(ss,pp,tt).flatMap(g => g.rows).find(r=>r.address==='t1');
  const key = row(spaces,panes,terminals).prKey;
  assert.ok(key);
  assert.equal(row([{...spaces[0],machine:'vps'}],panes,terminals).prKey,null);
  assert.equal(row(spaces,[...panes,pane('other','s0')],terminals).prKey,null);
  const changed = (k,v) => terminals.map(t => t===lead?{...t,labels:{...t.labels,[k]:v}}:t);
  assert.equal(row(spaces,panes,changed('herdr.tab','u0')).prKey,null);
  for (const [k,v] of [['dreo.pr-update','new'],['dreo.pr-session','b'.repeat(32)]]) assert.notEqual(row(spaces,panes,changed(k,v)).prKey,key);
  const a = 'https://github.com/acme/a/pull/42', b = a.replace('/a/', '/b/');
  assert.equal(prCount(JSON.stringify([a,a,b])),2); assert.equal(prCount('[]'),0);
  for (const x of ['{}','invalid','[42]',JSON.stringify([a,'not a PR'])]) assert.throws(()=>prCount(x));
});

test('canvas is a forest of real space/tab/session/task edges; no overlap or repo edges',()=>{
  const groups=workMap(spaces,panes,terminals);
  for(const width of [400,1300]) {
    const g=graph(groups,{width,folded:new Set(['u']),expanded:new Set(['t1']),pages:new Map()});
    const pairs=g.edges.map(e=>[e.from,e.to]);
    assert.deepEqual(pairs.filter(([from])=>from==='tab-s1'),[['tab-s1','session-t1'],['tab-s1','session-t2'],['tab-s1','session-t5']]);
    assert.deepEqual(pairs.filter(([from])=>from==='session-t1').length,3);
    assert.ok(!pairs.some(([from,to])=>from==='group-u'||to==='session-t3'));
    assert.equal(new Set(g.nodes.map(n=>n.id)).size,g.nodes.length);
    for (const [i,a] of g.nodes.entries()) {
      assert.ok(a.x>=0 && a.x+a.w<=g.w && a.y>=0 && a.y+a.h<=g.h);
      for(const b of g.nodes.slice(i+1)) assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y,`${a.id} overlaps ${b.id}`);
    }
  }
  const a=pi('big',null,Array.from({length:PAGE+2},(_,i)=>['pending','Item '+i]));
  const g=graph(workMap(spaces,[pane('big','u0')],[a]),{width:600,folded:new Set(),expanded:new Set(['big']),pages:new Map([['big',99]])});
  assert.deepEqual(g.nodes.filter(n=>n.kind==='task').map(n=>n.data.subject),['Item '+PAGE,'Item '+(PAGE+1)]);
});

// Exercise the actual view with populated records (native check can have an
// empty world). Capture text/actions only; no files, helpers or network.
const commands = [], reads = [];
const element = () => {
  const node = {kids:[],events:{},style:{}};
  const el = new Proxy(node, {get(n,k) { if (k in n) return n[k]; return (v,fn) => {
    if(k==='child') n.kids.push(v); if(k==='id') n.idValue=v; if(k==='on_click') n.click=v;
    if(k.startsWith('on_')) n.events[fn ? `${k}:${v}` : k]=fn||v;
    if(['left','top','w','h'].includes(k)) n.style[k]=v; return el;
  }; }}); return el;
};
const flat = n => typeof n==='string' ? [n] : [n,...n.kids.flatMap(flat)];
globalThis.mapFixture = {spaces,panes,terminals,element,run:(...args)=>commands.push(args),
  exec:(...args)=>{reads.push(args);return {code:0,stdout:'[]'};}};
globalThis.window={paint_path:()=>element()};
const fake = {
  'gpui-kit':'export class View{};export const div=globalThis.mapFixture.element,PathBuilder={stroke:div};',
  'gpui-base':'export const v_flex=globalThis.mapFixture.element,h_flex=v_flex;',
  herdr:`const f=globalThis.mapFixture;export const spaces=()=>f.spaces,panes=()=>f.panes,terminals=()=>f.terminals,theme=()=>({}),run=f.run,exec=f.exec,home=()=>'/fixture',appHome=()=>home()+'/.config/herdr-app';`,
};
registerHooks({resolve(s,c,next){return Object.hasOwn(fake,s)?{shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(fake[s])}:next(s,c);}});
const {default: MapView} = await import('../herdr/app/mods/dreo-map/main.js');
test('palette opens a standalone tab; interactive render, navigation, explicit PR read and invalidation',async()=>{
  const manifest=JSON.parse(readFileSync(new URL('../herdr/app/mods/dreo-map/mod.json',import.meta.url)));
  assert.equal(manifest.place,'none'); assert.deepEqual(manifest.palette[0].args,{name:'Map',mod:'dreo-map'});
  const view=new MapView();view.init();const tree=()=>flat(view.render());
  let pending; const cx={notify(){},spawn(fn){pending=fn(cx);}};
  const click=id=>tree().find(n=>n.idValue===id).click({},cx);
  assert.ok(tree().includes('Active: Fix build')); assert.ok(tree().includes('Empty checklist'));
  const codex=flat(tree().find(n=>n.idValue==='session-t4'));assert.ok(codex.includes('Codex') && codex.includes('Session done') && codex.includes('No plan reported')); assert.deepEqual(reads,[]);
  click('zoom-in');assert.equal(view.camera.zoom,1.125);click('zoom-reset');assert.equal(view.camera.zoom,1);
  click('go-t3'); assert.deepEqual(commands,[['pane.focus',{pane:'pt3'}]]);
  click('items-t1'); assert.ok(tree().includes('Pending: Run tests')); click('group-s'); assert.ok(!tree().includes('Active: Fix build')); click('group-s');
  click('prs-t1'); await pending; assert.deepEqual(reads[0].slice(0,2),['/fixture/.local/bin/dreo-pr-store',['list','t1']]);
  const stamp=tree().find(n=>typeof n==='string'&&n.startsWith('No PRs returned'));assert.ok(stamp);
  lead.labels['dreo.pr-update']='changed'; assert.ok(!tree().includes(stamp));delete lead.labels['dreo.pr-update'];
});

test('canvas gestures actually translate the rendered plane, preserve cursor anchor, recover with Fit and navigate via overview',()=>{
  const view=new MapView();view.init();const c=view.camera,cx={notify(){},stop_propagation(){}};
  const get=id=>flat(view.render()).find(n=>n.idValue===id), viewport=()=>get('map-viewport');
  const send=(kind,event)=>viewport().events[kind](event,cx), plane=()=>viewport().kids[0].style;
  const pos=(x,y)=>({x,y});
  send('on_size_change',{width:530,height:375});
  send('on_mouse_down:left',{button:'left',position:pos(230,110)});
  send('on_window_mouse_move',{pressed_button:'left',position:pos(110,200)});
  assert.deepEqual([plane().left,plane().top],[-120,90]);
  send('on_window_mouse_up:left',{button:'left'});assert.equal(c.drag,null);
  const before=commands.length;get('go-t3').click({},cx);assert.equal(commands.length,before,'releasing a drag must not open the target');
  send('on_mouse_down:left',{button:'left',position:pos(20,25)});send('on_mouse_up:left',{button:'left'});
  get('go-t3').click({},cx);assert.equal(commands.length,before+1,'next ordinary click works');
  send('on_scroll_wheel',{delta:pos(-23,47),modifiers:{}});assert.deepEqual([plane().left,plane().top],[-143,137]);
  const anchor=pos(95,65), under=()=>[(anchor.x-c.x)/c.zoom,(anchor.y-c.y)/c.zoom];
  const point=under();send('on_scroll_wheel',{delta:pos(0,20),delta_lines:pos(0,1),local_position:anchor});
  assert.ok(c.zoom>0.9);send('on_pinch',{delta:0.2,local_position:anchor});
  assert.ok(under().every((n,i)=>Math.abs(n-point[i])<1e-8));
  send('on_mouse_down:middle',{button:'middle',position:pos(20,25)});
  send('on_window_mouse_move',{position:pos(500,500)});assert.equal(c.drag,null,'lost mouse-up does not leave canvas grabbing');
  get('fit-map').click({},cx);let p=plane();assert.ok(p.left>=0 && p.top>=0 && p.left+p.w<=530 && p.top+p.h<=375);
  get('map-overview').events['on_mouse_down:left']({local_position:pos(12,12)},cx);
  assert.notDeepEqual([plane().left,plane().top],[p.left,p.top]);
});
