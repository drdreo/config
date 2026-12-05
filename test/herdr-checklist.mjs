// Run with node --test test/herdr-checklist.mjs (Node 22.15+).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { context, feed } from '../herdr/app/mods/task-overview/model.js';
import { taskNavigation } from '../herdr/app/mods/dreo-spaces/tasks.js';

const layout = JSON.parse(readFileSync(new URL('../herdr/app/layouts/dreo.json', import.meta.url)));
const panel = layout.children[1].children.find(n => n.id === 'work-body').children.find(n => n.id === 'panel');
const stack = panel.children[0];
const space = {id:'reviewer', name:'Reviewer', active:true, tabs:['Coordinator','Review widgets','Other task'].map((name,id) => ({name,id,active:id === 0,status:'idle'}))};
const panes = ['root','lead','other','unrelated'].map((terminal,tab) => ({terminal,tab}));
const agent = (address,parent,items,status='idle') => ({address,parent,status,state:'live',program:{key:'pi',agent:true},foreground:{pid:5},labels:{'dreo.todos':JSON.stringify({pid:5,items})}});
const live = [agent('root',null,[]),agent('lead','root',[['in_progress','Check schema'],['completed','Reviewed types']]),agent('Standards','lead',[['pending','Check fallback']]),agent('Spec','lead',[['pending','Check fallback']]),agent('Correctness','lead',undefined,'blocked'),agent('other','root',[]),agent('unrelated','different-root',[['pending','Do not show']])];
const select = id => space.tabs.forEach(tab => {tab.active = tab.id === id;});

// Stand-in elements execute .when and retain the text and click handlers of
// the actual mods. No native drawing, processes or desktop state in this test.
const element = () => {
  const node = {kids:[]};
  const el = new Proxy(node,{get(n,k){
    if (k in n) return n[k];
    return (...args) => {
      if(k === 'child') n.kids.push(args[0]);
      if(k === 'children') n.kids.push(...args[0]);
      if(k === 'when' && args[0]) args[1](el);
      if(k === 'on_click') n.click = args[0];
      if(k === 'accessibility_label') n.label = args[0];
      if(k === 'id') n.name = args[0];
      return el;
    };
  }});
  return el;
};
const flatten = n => typeof n === 'string' ? [n] : [n,...n.kids.flatMap(flatten)];
let props = {};
const run = (name,args) => {
  if(name === 'layout.select') {assert.equal(args.stack,stack.id); stack.active = args.child;}
  else {assert.equal(args.id,panel.id); assert.ok(['layout.show','layout.hide'].includes(name)); panel.hidden = name === 'layout.hide';}
};
globalThis.uiFixture = {element,space,panes,live,layout,run,props:()=>props};
const fake = {
  'gpui-kit':'export class View{}; export const div=globalThis.uiFixture.element,svg=div;',
  'gpui-base':'export const v_flex=globalThis.uiFixture.element,h_flex=v_flex,Button={new:id=>v_flex().id(id)};',
  herdr:'const f=globalThis.uiFixture; export const spaces=()=>[f.space],panes=()=>f.panes,terminals=()=>f.live,layout=()=>f.layout,props=f.props,run=f.run,theme=()=>({});',
};
registerHooks({resolve(spec,ctx,next){return spec in fake ? {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(fake[spec])} : next(spec,ctx);}});
const {default: View} = await import('../herdr/app/mods/task-overview/main.js');

test('unique root, descendant attention without a feed, distinct error', () => {
  const nav = live => taskNavigation(space,panes,live.filter(a => a.state === 'live'));
  assert.deepEqual(nav(live).map(t=>t.status),['blocked','idle']);
  assert.equal(nav(live.map(a=>a.address==='Correctness'?{...a,status:'error'}:a))[0].status,'error');
  assert.equal(nav(live.map(a=>a.address==='Correctness'?{...a,state:'finished'}:a))[0].status,'idle');
  assert.equal(context(space,[...panes,{tab:0,terminal:'extra'}],live),null);
  assert.equal(context(space,panes,live.map(a=>a.address==='root'?{...a,parent:'parent'}:a)),null);
});
test('feed validity: empty is connected; unavailable and overflow are not empty', () => {
  const a=agent('a','lead',[]);
  assert.deepEqual(feed(a),{items:[]});
  for(const raw of ['{','{}','{"pid":6,"items":[]}','{"pid":5,"items":[["pending",3]]}','{"pid":5,"items":[["wrong","x"]]}']) assert.deepEqual(feed({...a,labels:{'dreo.todos':raw}}),{missing:true});
  assert.deepEqual(feed({...a,report:{app:'claude'}}),{missing:true});
  for(const raw of ['{"pid":5,"overflow":true}','界'.repeat(5400)]) assert.deepEqual(feed({...a,labels:{'dreo.todos':raw}}),{overflow:true});
});
test('one panel, opt-in task, attributed items, independent folds, stock selections survive', () => {
  const toggle=new View(), body=new View();
  const button=()=>{props={toggle:true};return flatten(toggle.render()).find(n=>n.name==='toggle-todos');};
  const rows=()=>{props={};return flatten(body.render());};
  select(0); button(); assert.equal(stack.active,'task-overview'); assert.equal(panel.hidden,false);
  assert.ok(rows().includes('Reviewer')); assert.ok(!rows().includes('Do not show'));
  select(1);button();assert.equal(panel.hidden,true);button().click();
  const text=rows(); for(const s of ['Review widgets','1 of 4 known done ▾','Standards','Spec','Correctness: checklist unavailable.']) assert.ok(text.includes(s),s);
  assert.equal(text.filter(s=>s==='Check fallback').length,2);for (const label of ['Completed: Reviewed types', 'In progress: Check schema', 'Pending: Check fallback']) assert.ok(text.some(n => n.label === label),label);
  assert.ok(text.includes('Reviewed types') && text.indexOf('Check schema') < text.indexOf('Reviewed types'));
  assert.ok(text.indexOf('Reviewed types') < text.indexOf('Check fallback'));
  const fold = key => rows().find(n=>n.name===`toggle-${key}`).click({}, {notify(){}});
  fold('filters');fold('completed');assert.ok(!rows().includes('Reviewed types'));
  fold('completed');fold('pending');fold('in_progress');
  assert.ok(rows().includes('Reviewed types'));assert.ok(!rows().includes('Check fallback'));assert.ok(!rows().includes('Check schema'));
  fold('pending');assert.ok(rows().includes('Check fallback'));
  for(const id of ['files','changes']) {stack.active=id;button();assert.equal(stack.active,id);assert.equal(panel.hidden,false);}
  assert.deepEqual(stack.children.find(n=>n.id==='changes').children.map(n=>n.content.mod),['dreo-session-prs','changes']);
  select(2);button().click();assert.ok(rows().includes('No todos yet.'));assert.ok(!rows().some(n=>n.name==='toggle-filters'));assert.ok(!rows().includes('Check schema'));
  button().click();button();assert.equal(panel.hidden,true);
});
test('all unavailable is not an empty or complete list', () => {
  select(2); props={};
  const a=live.find(a=>a.address==='other'), labels=a.labels;
  try {
    a.labels={'dreo.todos':'{"pid":5,"overflow":true}'};
    const text=flatten(new View().render());
    assert.ok(text.includes('No known todos.'));assert.ok(text.includes('other: checklist too large.'));
    assert.ok(!text.includes('No todos yet.'));assert.ok(!text.some(n=>typeof n.name==='string' && n.name.startsWith('toggle-')));
  } finally { a.labels=labels; }
});
