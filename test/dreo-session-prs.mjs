// Synthetic Core/App facts only: no store, profile, network or real PRs.
import assert from 'node:assert/strict';
import {context, shown, membership} from '../herdr/app/mods/dreo-session-prs/model.js';
const spaces = [{id:'s',active:true,machine:null,tabs:[{id:'tab',active:true}]}];
const term = (address,parent,tab,session) => ({address,parent,state:'live',labels:tab?
  {'herdr.tab':tab,'herdr.space':'s','dreo.pr-session':session}: {}});
const family = [term('t1',null,'coordinator','coordinator'),term('t2','t1','tab','lead'),term('t3','t2')];
const panes = [{terminal:'t3',tab:'tab',focused:true}];
const read = () => context(spaces,panes,family);
assert.equal(read().lead,'t2');
const key = read().key;
family[1].labels['dreo.pr-session'] = 'fork';
assert.notEqual(read().key,key);
family[1].labels['dreo.pr-update'] = 'revision';
assert.equal(read().update,'revision');
spaces[0].machine = 'remote'; assert.equal(read(),null); spaces[0].machine = null;
panes[0].terminal = 'remote/t3'; assert.equal(read(),null); panes[0].terminal = 't3';
family[1].parent = 't3'; assert.equal(read(),null); family[1].parent = 't1';
family.push(term('t4','t1','tab','other')); panes.push({tab:'tab',terminal:'t4'});
assert.equal(read(),null);
const mod = {id:'p',content:{mod:'dreo-session-prs'}};
assert(shown({children:[mod]}));
assert(!shown({hidden:true,children:[mod]}));
assert(!shown({type:'stack',active:'other',children:[mod,{id:'other'}]}));
const url = 'https://github.com/example/test/pull/42';
assert.deepEqual(membership(JSON.stringify([url,url])),[url]);
for(const bad of [url+'\n', url+'#',url.replace('/test/','/../'), url.replace('github.com','github.com.attacker.test')])
  assert.throws(()=>membership(JSON.stringify([bad])));
// Exercise the real async state machine against a synthetic host. Execute no binaries.
const {readFileSync} = await import('node:fs');
const {runInNewContext} = await import('node:vm');
const source = readFileSync(new URL('../herdr/app/mods/dreo-session-prs/main.js', import.meta.url),'utf8')
  .replace(/^import .*;$/gm,'').replace('export default class SessionPRs', 'class SessionPRs');
panes.pop(); family.pop();
const w = {visible:true,active:true}, calls = [], queue = [];
const urls = Array.from({length:6}, (_, i) => url.replace('42',String(i+1)));
let callback, afterRead = () => {};
const cx = {notify(){}, timer:{every(_ms,f){callback=f;}}, spawn(f){queue.push(f(this));}};
const text = [];
function element() {
  const el = new Proxy({}, {get:(_,key) => (...args) => {
    if (key === 'child' && typeof args[0] === 'string') text.push(args[0]);
    return el;
  }});
  return el;
}
const panel = runInNewContext(source + '\nnew SessionPRs()', {View:class {}, div:element, h_flex:element, v_flex:element, theme:()=>({}), context, membership, shown,
  home:()=>'/home/example', appHome:()=>'/home/example/.config/herdr-app', checking:()=>false,
  layout:()=>mod, panes:()=>panes, spaces:()=>spaces, terminals:()=>family, window:()=>w,
  exec:async (path, args) => { calls.push([path.split('/').pop(),Array.from(args)]);
    if (path.endsWith('-store')) return {code:0,stdout:JSON.stringify(urls)};
    afterRead(); return {code:0,stdout:JSON.stringify({rows:args.map(()=>({title:'Fixture',state:'OPEN',additions:8,deletions:3,checks:'Checks pending'}))})}; }});
panel.init({},cx);
const tick = async () => {callback(cx);await Promise.all(queue.splice(0));};
await tick(); await tick();
assert.deepEqual(calls,[['dreo-pr-store',['list','t2']],['dreo-pr-rows',urls.slice(0,4)]]);
panel.reload(cx,1); await tick(); assert.deepEqual(calls.at(-1),['dreo-pr-rows',urls.slice(4)]);
w.active=false; await tick(); assert.equal(panel.visit,null); assert.equal(calls.length,4);
w.active=true; afterRead=()=>{family[1].labels['dreo.pr-session']='another fork';};
await tick(); assert.equal(panel.visit.rows.length,0); // Old response did not populate the new visit.
afterRead=()=>{}; await tick(); assert.equal(panel.visit.rows.length,4);
panel.render(cx);
assert(text.includes('Session PRs · this task'));
assert(text.includes('example/test#1 · Fixture'));
assert(text.includes('OPEN · +8 −3 · Checks pending'));
assert(text.includes('Show more'));
// A second independent visit: a two-row task, hidden, then refocused without restarting.
urls.splice(2);
family[1].labels['dreo.pr-update'] = 'two rows';
await tick(); text.length = 0; panel.render(cx);
const visible = () => text.filter(s => s.endsWith(' · Fixture'));
assert.deepEqual(visible(), ['example/test#1 · Fixture','example/test#2 · Fixture']);
const n = calls.length;
w.visible=false; await tick(); text.length=0; panel.render(cx);
assert.equal(calls.length,n); assert.deepEqual(visible(),[]);
assert(text.includes('Focus this window to load Session PRs'));
w.visible=true; await tick(); text.length=0; panel.render(cx);
assert.equal(calls.length,n+2);
assert.deepEqual(visible(), ['example/test#1 · Fixture','example/test#2 · Fixture']);
console.log('panel context, visibility, paging, late-response and A/B refocus render fixtures passed');
