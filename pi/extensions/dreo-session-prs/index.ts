import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { evidenceSource, pasted, prUrl, readHits } from './parser.ts';

const executable = join(homedir(), '.local', 'bin', 'dreo-pr-store');
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const enabled = (ctx: ExtensionContext) => ctx.mode === 'tui' && !!process.env.HC_TERMINAL_ID;

export default function sessionPRs(pi: ExtensionAPI) {
  let sid: string | undefined, binding: Promise<boolean> | undefined;
  const pid = String(process.pid);
  async function store(args: string[]) {
    try { return (await pi.exec(executable, args, { timeout: 15000, maxBuffer: 4096 })).code === 0; }
    catch { return false; } // Never echo helper I/O or observed input.
  }
  pi.on('session_start', async (_, ctx) => {
    if (!enabled(ctx)) return;
    const id = ctx.sessionManager.getSessionId();
    if (!uuid.test(id)) return;
    sid = id;
    binding = store(['bind', id, pid]);
    await binding;
  });
  async function ensureBound(ctx: ExtensionContext) {
    const id = ctx.sessionManager.getSessionId();
    if (!enabled(ctx) || id !== sid) return;
    if (!(await binding) && sid === id) {
      binding = store(['bind', id, pid]);
    }
    if (await binding && sid === id) return id;
  }
  pi.on('session_shutdown', async () => {
    const id = sid;
    sid = undefined;
    if (id) { await binding; await store(['unbind', id, pid]); }
  });
  async function add(ctx: ExtensionContext, id: string, source: string, urls: string[]) {
    for (const url of urls) {
      if (sid !== id) return;
      if (!await store(['add', id, pid, source, url])) {
        ctx.ui.notify('Session PR store rejected the update.', 'warning');
        return;
      }
      if (source === 'manual') ctx.ui.notify(`Recorded ${url}`, 'info');
    }
  }
  pi.on('input', async (e, ctx) => {
    if (!enabled(ctx) || e.source !== 'interactive' || /^\s*<hc(?:\s|>)/i.test(e.text)) return;
    // Registered slash commands bypass `input` and have no source field. Handle
    // this command here instead so sendUserMessage cannot impersonate a paste.
    const manual = /^\/session-pr(?=\s|$)/.exec(e.text);
    if (manual) {
      const id = await ensureBound(ctx);
      const url = prUrl(e.text.slice(manual[0].length).trim());
      if (!url) ctx.ui.notify('Usage: /session-pr <GitHub PR URL>', 'warning');
      else if (!id) ctx.ui.notify('Session PR store is not bound.', 'warning');
      else await add(ctx, id, 'manual', [url]);
      return { action: 'handled' };
    }
    const urls = pasted(e.text);
    if (!urls.length) return;
    const id = await ensureBound(ctx);
    if (id) await add(ctx, id, 'paste', urls);
    else ctx.ui.notify('Session PR capture unavailable: no verified Dreo task.', 'warning');
  });
  pi.on('tool_result', async (e, ctx) => {
    if (!enabled(ctx)) return;
    const urls = readHits(e, process.env.GH_HOST);
    if (!urls.length) return;
    const id = await ensureBound(ctx);
    if (id) await add(ctx, id, evidenceSource(e.toolName), urls);
    else ctx.ui.notify('Session PR capture unavailable: no verified Dreo task.', 'warning');
  });
}
