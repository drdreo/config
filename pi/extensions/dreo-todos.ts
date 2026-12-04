// Dreo's task panel consumes just the checklist, never a screen or transcript.
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';

// Only the two persisted rpiv-todo envelopes; do not import private package
// files relative to this extension (config installs it as a symlink).
function checklist(ctx: ExtensionContext) {
  const branch = ctx.sessionManager.getBranch();
  let legacy: string[][] | undefined;
  for (let i = branch.length - 1; i >= 0; i--) {
    const e = branch[i];
    const custom = e.type === 'custom' && e.customType === 'rpiv-todo-state';
    const data = (custom ? e.data : !legacy && e.type === 'message' && e.message.role === 'toolResult' && e.message.toolName === 'todo' ? e.message.details : undefined) as { nextId?: number; tasks?: { id: number; status: string; subject: string }[] } | undefined;
    if (!Array.isArray(data?.tasks) || !Number.isSafeInteger(data.nextId) || !data.tasks.every(t => t && Number.isSafeInteger(t.id) && typeof t.subject === 'string' && ['pending','in_progress','completed','deleted'].includes(t.status))) continue;
    const items = data.tasks.filter(t => t.status !== 'deleted').map(t => [t.status, t.subject]);
    if (custom) return items;
    legacy = items;
  }
  return legacy ?? [];
}

export default function (pi: ExtensionAPI) {
  const terminal = process.env.HC_TERMINAL_ID;
  if (!terminal) return; // Opaque inherited address; hc resolves and verifies it below.
  let owner: string | undefined, previous: string | undefined;
  let queue = Promise.resolve();
  const publish = (value: string) => {
    queue = queue.catch(() => {}).then(async () => {
      if (value === previous) return;
      const r = await pi.exec('hc', ['label', terminal, `dreo.todos=${value}`], { timeout: 2000 });
      if (r.code !== 0) throw new Error('Dreo could not update the terminal checklist label');
      previous = value;
    });
    return queue;
  };
  function sync(ctx: ExtensionContext) {
    if (!owner || owner !== ctx.sessionManager.getSessionId()) return;
    const items = checklist(ctx);
    const value = JSON.stringify({pid: process.pid, items});
    return publish(Buffer.byteLength(value) <= 16000 ? value : JSON.stringify({pid: process.pid, overflow: true}));
  }
  async function connect(ctx: ExtensionContext) {
    if (ctx.mode !== 'tui' || owner) return;
    const r = await pi.exec('hc', ['get', terminal, '--json'], {timeout: 2000});
    if (r.code !== 0) return;
    const here = JSON.parse(r.stdout);
    if (here.address !== terminal || here.state !== 'live' || !here.parent || here.foreground?.pid !== process.pid) return;
    owner = ctx.sessionManager.getSessionId();
  }
  pi.on('session_start', async (_, ctx) => { await connect(ctx); await sync(ctx); });
  pi.on('tool_result', async (event, ctx) => {
    if (event.toolName !== 'todo') return;
    await connect(ctx); // Foreground process discovery can lag behind Pi startup.
    await sync(ctx);
  });
  pi.on('session_tree', (_, ctx) => sync(ctx));
  pi.on('session_compact', (_, ctx) => sync(ctx));
  pi.on('session_shutdown', async (_, ctx) => {
    if (!owner || owner !== ctx.sessionManager.getSessionId()) return;
    owner = undefined;
    await publish('');
  });
}
