import test from 'node:test';
import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { join } from 'node:path';
import sessionPRs from './index.ts';
import { pasted, prUrl, readHits, shellRead } from './parser.ts';

const url = 'https://github.com/acme/widget/pull/42';
const api = 'https://api.github.com/repos/acme/widget/pulls/42/files';
const other = url.replace('/42','/9');

test('PR permalinks discard all query and anchor data, normalize case, deduplicate per input', () => {
  for (const suffix of ['', '/', '/commits/deadbee', '/files#diff-hashR6', '/checks?check_run_id=3', '#issuecomment-22', '.patch', '.diff']) {
    assert.equal(prUrl(url.replace('acme', 'Acme') + suffix), url);
  }
  assert.deepEqual(pasted(`review [this](${url}/files) and <${other}>. Also ${url}.`), [url, other]);
  for (const bad of [url.replace('acme','a'.repeat(40)), url.replace('widget','a'.repeat(101)), url.replace('42','2147483648'), url+'x', url+'/../9', url.replace('github.com','github.com.evil'), url.replace('github.com','me@github.com'), url.replace('pull','issues'), 'https://evil.test/?next='+url, url.replace('42','0')]) assert.deepEqual(pasted(bad), []);
});
test('recognize literal successful read operands only; no shell evaluation or repository inference', () => {
  for (const cmd of [`gh pr view '${url}' --comments`, 'gh pr diff 42 -R acme/widget --name-only', 'gh pr checks --repo Acme/widget 42', 'gh api -X GET repos/acme/widget/pulls/42/files --paginate']) assert.equal(shellRead(cmd, []), url, cmd);
  for (const cmd of [`open ${url}`, `curl -fsS ${api}`, `gh pr view ${url} --web`, 'gh pr view 42', 'gh pr diff', 'gh pr checks feature', `echo gh pr view ${url}`, `false || gh pr view ${url}`, `gh pr view ${url} | true`, `gh pr view ${url}\ntrue`, `gh pr view ${url} --help`, `gh pr edit ${url}`, 'gh api -X POST repos/acme/widget/pulls/42', 'gh api repos/acme/widget/pulls/42 -f body=hi', 'gh api repos/{owner}/{repo}/pulls/42', 'gh pr view $(touch MARKER)']) assert.equal(shellRead(cmd, []), undefined, cmd);
  assert.equal(shellRead('gh pr view 42 -R acme/widget', [], 'enterprise.example'), undefined);
  const content = [{type:'text', text: JSON.stringify({url, body: other})}];
  assert.equal(shellRead('gh pr view 42 --json url,body', content), url);
  assert.equal(shellRead('gh pr view 42 --json body', content), undefined);
  assert.equal(shellRead('gh pr view --json url -q .url', [{type:'text',text:url}]), url);
  assert.equal(shellRead(`gh pr view --json body -q '.body'`, [{type:'text',text:url}]), undefined);
  assert.equal(shellRead(`gh api -H 'Accept: application/vnd.github+json' repos/acme/widget/pulls/42`, []), url);
});
test('browser and web fixtures: inspect typed outcome per requested URL, not response text', () => {
  const hits = (toolName: string, input: unknown, details: unknown, structuredContent?: unknown, isError=false) => readHits({toolName,input,details,structuredContent,isError,content:[{type:'text', text:other}]});
  assert.deepEqual(hits('browser_http_get',{url:api},{status:200}), [url]);
  assert.deepEqual(hits('browser_http_get',{url},{status:404}), []);
  assert.deepEqual(hits('browser_navigate',{url},{page:{url}}), [url]);
  assert.deepEqual(hits('browser_navigate',{url},{page:{url:other}}), []);
  assert.deepEqual(hits('browser_navigate',{url},{page:{url,title:'Page not found · GitHub'}}), []);
  assert.deepEqual(hits('browser_read_page',{url},{url,title:'Sign in to GitHub'}), []);
  assert.deepEqual(hits('browser_read_page',{targetId:'tab'},{url}), [url]);
  assert.deepEqual(hits('browser_new_tab',{url},{url,targetId:'tab'}), [url]);
  assert.deepEqual(hits('browser_open_urls',{urls:[url,other]},{tabs:[{url,ok:true},{url:other,ok:false}]}), [url]);
  assert.deepEqual(hits('fetch_content',{url},null,{urls:[{url,error:null},{url:other,error:null}]}), [url]);
  assert.deepEqual(hits('fetch_content',{url},null,{urls:[{url,error:'failed'}]}), []);
  assert.deepEqual(hits('bash',{command:`gh pr view ${url}`},{},undefined,true), []);
  assert.deepEqual(hits('browser_web_search',{query:url},{results:[{url}]}), []);
});

test('session lifecycle, source gating, retry and exact subprocess boundary', async (t) => {
  const previous = process.env.HC_TERMINAL_ID;
  t.after(() => { if (previous === undefined) delete process.env.HC_TERMINAL_ID; else process.env.HC_TERMINAL_ID = previous; });
  const sid='00000000-1111-2222-3333-444444444444', pid=String(process.pid);
  const ctx={mode:'tui',sessionManager:{getSessionId:()=>sid},ui:{notify(){}}};
  const events=new Map(), calls: string[][]=[];
  sessionPRs({on:(e,fn)=>events.set(e,fn), exec:async (exe,args,options)=>{
    assert.equal(exe,join(homedir(),'.local/bin/dreo-pr-store'));
    assert.equal(options.cwd,homedir()); // A moved task checkout must not prevent spawning the helper.
    calls.push(args);
    return {code: calls.length === 1 || args.at(-1) === other ? 1 : 0};
  }} as any);
  const emit=(key:string,event:object={},context=ctx)=>events.get(key)(event,context);
  const input=(text:string,source='interactive')=>emit('input',{text,source});
  delete process.env.HC_TERMINAL_ID;
  await emit('session_start'); await input(url);
  process.env.HC_TERMINAL_ID='fixture';
  await emit('session_start',{}, {...ctx,mode:'rpc'});
  await emit('session_start');
  await input(url,'rpc'); await input(`/session-pr ${url}`,'extension'); await input(`<hc from="helper">${other}</hc>`);
  assert.deepEqual(calls, [['bind',sid,pid]]);
  await input(`private note: ${url}?secret=private`);
  await emit('tool_result',{toolName:'browser_http_get',input:{url:api},details:{status:200},isError:false});
  assert.deepEqual(await input(`/session-pr ${other}`), {action:'handled'});
  assert.deepEqual(await input(`/session-pr invalid ${other}`), {action:'handled'});
  await emit('session_shutdown'); await input(other);
  assert.deepEqual(calls,[['bind',sid,pid],['bind',sid,pid],['add',sid,pid,'paste',url],['add',sid,pid,'opened',url],['add',sid,pid,'manual',other],['unbind',sid,pid]]);
});

test('automatic capture is quiet on roots; manual capture explains refusals without echoing helper I/O', async (t) => {
  const previous = process.env.HC_TERMINAL_ID;
  t.after(() => { if (previous === undefined) delete process.env.HC_TERMINAL_ID; else process.env.HC_TERMINAL_ID = previous; });
  process.env.HC_TERMINAL_ID = 'fixture';
  for (const [code, reason] of [[3,/Root terminals/], [4,/foreground/], [5,/task lead/], [1,/helper installation/], ['missing',/bin\/install-dreo/], ['custom',/session UUID/]] as const) {
    const notices: string[] = [], ops: string[] = [], events = new Map();
    const ctx = {mode:'tui', sessionManager:{getSessionId:()=> code === 'custom' ? 'named.task' : '01900000-0000-7000-8000-000000000000'}, ui:{notify:(text:string)=>notices.push(text)}};
    sessionPRs({on:(e,fn)=>events.set(e,fn), exec:async (exe,args)=>{
      ops.push(args[0]);
      return {code:code === 'missing' ? 1 : code, stderr:code === 'missing' ? `spawn ${exe} ENOENT` : 'do-not-echo'};
    }} as any);
    await events.get('session_start')({},ctx);
    const input = (text:string)=>events.get('input')({source:'interactive', text},ctx);
    await input(url); await input(other);
    assert.equal(notices.length, code === 3 ? 0 : 1);
    if (code === 3) assert.deepEqual(ops, ['bind']);
    assert.deepEqual(await input(`/session-pr ${url}`), {action:'handled'});
    assert.match(notices.at(-1)!,reason); assert.ok(!notices.join('').includes('do-not-echo'));
    assert.ok(!ops.includes('add')); if (code === 'custom') assert.deepEqual(ops, []);
  }
});
