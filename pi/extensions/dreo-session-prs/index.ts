import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { evidenceSource, pasted, prUrl, readHits } from './parser.ts';

const executable = join(homedir(), '.local', 'bin', 'dreo-pr-store');
// Match the helper's exact, lowercase UUID contract; never normalize a custom Pi ID.
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const enabled = (ctx: ExtensionContext) => ctx.mode === 'tui' && !!process.env.HC_TERMINAL_ID;

// 3–5 are explicit dreo-pr-store exit statuses. Never show helper output.
const reasons: Record<number, string> = {
  3: 'Root terminals (including Coordinator) do not own a task feed. Use a task tab launched by the Coordinator.',
  4: 'Herdr cannot verify this Pi process as the foreground process. Return to the foreground task Pi and retry.',
  5: 'The task lead has no current Pi binding. Run /reload in the lead at a safe stopping point, then retry here.',
  6: 'Capture requires a lowercase session UUID. Start Pi without a custom --session-id in the task tab.',
  7: 'Check ~/.local/bin/dreo-pr-store; run bin/install-dreo from the config checkout to install the helper.',
};

export default function sessionPRs(pi: ExtensionAPI) {
  let sid: string | undefined, binding: Promise<number> | undefined, lastWarning: string | undefined;
  const pid = String(process.pid);
  async function store(args: string[]) {
    try {
      const r = await pi.exec(executable, args, { cwd: homedir(), timeout: 15000, maxBuffer: 4096 });
      if (r.code === 1 && [`spawn ${executable} ENOENT`, `spawn ${executable} EACCES`].includes(r.stderr)) return 7;
      return r.code;
    } catch { return 1; }
  }
  pi.on('session_start', async (_, ctx) => {
    if (!enabled(ctx)) return;
    sid = ctx.sessionManager.getSessionId();
    if (uuid.test(sid)) {
      binding = store(['bind', sid, pid]);
      await binding;
    }
  });
  pi.on('session_shutdown', async () => {
    const id = sid;
    sid = undefined;
    if (id && binding) { await binding; await store(['unbind', id, pid]); }
  });

  async function capture(ctx: ExtensionContext, source: string, urls: string[]) {
    const id = ctx.sessionManager.getSessionId();
    if (!id || id !== sid) return;
    const manual = source === 'manual';
    function report(code: number, fallback = 'Check the local Dreo helper installation, default Pi profile and Coordinator-linked task tab, then retry /session-pr <URL>.') {
      const message = 'Session PR not recorded. ' + (reasons[code] ?? fallback);
      if (manual || (code !== 3 && message !== lastWarning)) {
        ctx.ui.notify(message, code === 3 ? 'info' : 'warning');
        lastWarning = message;
      }
    }
    const attempt = binding;
    if (!attempt) return report(6);
    const initial = await attempt;
    if (sid !== id) return;
    if (initial !== 0 && binding === attempt && (initial !== 3 || manual)) {
      binding = store(['bind', id, pid]);
    }
    const code = await (binding ?? attempt);
    if (sid !== id) return;
    if (code !== 0) return report(code);
    for (const url of urls) {
      if (sid !== id) return;
      const result = await store(['add', id, pid, source, url]);
      if (sid !== id) return;
      if (result !== 0) return report(result, 'Check the current task and foreground Pi binding, then /reload at a safe stopping point and retry /session-pr <URL>.');
      lastWarning = undefined;
      if (manual) ctx.ui.notify(`Recorded ${url}`, 'info');
    }
  }
  pi.on('input', async (e, ctx) => {
    if (!enabled(ctx) || e.source !== 'interactive' || /^\s*<hc(?:\s|>)/i.test(e.text)) return;
    // Registered slash commands bypass `input` and have no source field. Handle
    // this command here instead so sendUserMessage cannot impersonate a paste.
    const manual = /^\/session-pr(?=\s|$)/.exec(e.text);
    if (manual) {
      const url = prUrl(e.text.slice(manual[0].length).trim());
      if (!url) ctx.ui.notify('Usage: /session-pr <GitHub PR URL>', 'warning');
      else await capture(ctx, 'manual', [url]);
      return { action: 'handled' };
    }
    const urls = pasted(e.text);
    if (urls.length) await capture(ctx, 'paste', urls);
  });
  pi.on('tool_result', async (e, ctx) => {
    if (!enabled(ctx)) return;
    const urls = readHits(e, process.env.GH_HOST);
    if (urls.length) await capture(ctx, evidenceSource(e.toolName), urls);
  });
}
