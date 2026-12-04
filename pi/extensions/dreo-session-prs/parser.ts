// Only identities from explicit web URLs and literal GitHub CLI read operands.
// Never run a command, resolve the checkout/branch, or mine arbitrary tool output.
const repo = /^([a-z0-9][a-z0-9-]*)\/([a-z0-9_.-]+)$/i;
const number = /^[1-9][0-9]*$/;
function identity(repository: string, n: string): string | undefined {
  const m = repo.exec(repository);
  if (!m || m[1].length > 39 || m[2].length > 100 || m[2] === '.' || m[2] === '..' || !number.test(n) || Number(n) > 2147483647) return;
  return `https://github.com/${repository.toLowerCase()}/pull/${n}`;
}

export function prUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || /[\s\\\x00-\x1f\x7f]/.test(value)) return;
  // Match the literal authority/path; URL() would normalize traversal and backslashes.
  const m = /^https?:\/\/github\.com\/([^/?#]+\/[^/?#]+)\/pull\/([1-9]\d*)(?:\.(?:diff|patch)|\/(?:files|changes|commits)(?:\/[a-f0-9]{7,64})?|\/checks)?\/?(?:[?#].*)?$/i.exec(value);
  return m && identity(m[1], m[2]) || undefined;
}

export function pasted(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/(?:^|[\s(<\["'`])((?:https?):\/\/[^\s<>\[\]()"'`]+)/gi)) {
    const url = prUrl(m[1].replace(/[.,;:!]+$/, ''));
    if (url) found.add(url);
  }
  return [...found];
}

function apiPath(path: string) {
  const m = /^\/?repos\/([^/]+\/[^/]+)\/pulls\/([1-9]\d*)(?:\/(?:files|commits|comments|reviews)(?:\/[1-9]\d*)?)?\/?(?:\?[^\s]*)?$/.exec(path);
  return m && identity(m[1], m[2]) || undefined;
}
function readUrl(value: unknown) {
  if (typeof value !== 'string') return;
  return prUrl(value) ?? (value.startsWith('https://api.github.com/') ? apiPath(value.slice(23)) : undefined);
}

// Deliberately not a shell parser: recognize whole, simple commands, never a
// substring of a script, compound command, substitution, redirect or heredoc.
function words(line: unknown): string[] | undefined {
  if (typeof line !== 'string' || /[\x00-\x08\x0a-\x1f\x7f`$\\]/.test(line)) return;
  const tokens: string[] = [];
  const input = line.trim();
  const word = /(?:'([^']*)'|"([^"]*)"|([A-Za-z0-9_./:=,%@#+-]+))(?:[ \t]+|$)/gy;
  while (word.lastIndex < input.length) {
    const m = word.exec(input);
    if (!m || m[3]?.startsWith('#')) return;
    tokens.push(m[1] ?? m[2] ?? m[3]);
  }
  return tokens;
}

export function shellRead(command: unknown, content: unknown, host = 'github.com'): string | undefined {
  const a = words(command);
  if (!a) return;
  if (a[0] !== 'gh') return;
  let args: string[];
  if (a[1] === 'api') args = a.slice(2);
  else if (a[1] === 'pr' && ['view','diff','checks'].includes(a[2])) args = a.slice(3);
  else return;
  let target: string | undefined, repository: string | undefined, fields: string | undefined, jq: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const t = args[i];
    if (['--jq', '-q'].includes(t)) {
      if (jq !== undefined || !args[i+1]) return;
      jq = args[++i]; continue;
    }
    if (a[1] === 'api') {
      if (['-H','--header'].includes(t) && /^Accept: *application\/vnd\.github[.+][\w.+-]+$/i.test(args[i+1] ?? '')) { i++; continue; }
      if (['--method','-X'].includes(t) && args[++i] === 'GET') continue;
      if (t === '--hostname' && args[++i] === 'github.com') { host = 'github.com'; continue; }
      if (['--paginate','--slurp','--silent'].includes(t)) continue;
    } else {
      if (['--repo','-R'].includes(t)) {
        if (repository || !args[i+1]) return;
        repository = args[++i]; continue;
      }
      if (t === '--json' && !fields && /^[A-Za-z]+(?:,[A-Za-z]+)*$/.test(args[i+1] ?? '')) { fields = args[++i]; continue; }
      if (['--comments','-c','--patch','--name-only','--required'].includes(t)) continue;
    }
    if (target || t.startsWith('-')) return;
    target = t;
  }
  if (a[1] === 'api') return target && host === 'github.com' ? apiPath(target) : undefined;
  if (target && prUrl(target)) return repository ? undefined : prUrl(target);
  if (target && repository && (host === 'github.com' || repository.startsWith('github.com/'))) return identity(repository.replace(/^github\.com\//,''), target);
  // A branch or bare number alone is not an identity. An unfiltered view --json
  // response can supply its own top-level URL; never look in body/comments.
  if (a[2] === 'view' && fields?.split(',').includes('url') && Array.isArray(content) && content.length === 1 && content[0]?.type === 'text') {
    if (typeof content[0].text !== 'string') return;
    if (jq === '.url') return prUrl(content[0].text.trim());
    if (jq === undefined) {
      try { return prUrl(JSON.parse(content[0].text).url); } catch { /* truncated/non-JSON */ }
    }
  }
}

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}
function successStatus(status: unknown) { return typeof status === 'number' && status >= 200 && status < 300; }
// Browser tools do not expose a verified PR response: even a 2xx GET can
// have followed a login redirect. Report the attributable open, not a read.
export function evidenceSource(toolName: string) {
  return toolName.startsWith('browser_') ? 'opened' : 'read';
}
function errorPage(title: unknown) {
  return typeof title === 'string' && /(?:page not found|^404\b|sign in to github|^sign in\s*[·-])/i.test(title);
}
export function readHits(e: {toolName: string; input: unknown; details?: unknown; structuredContent?: unknown; content?: unknown; isError: boolean}, host?: string): string[] {
  if (e.isError !== false) return [];
  const a = obj(e.input), d = obj(e.details);
  let hits: unknown[] = [];
  switch (e.toolName) {
    case 'bash': hits = [shellRead(a.command, e.content, host)]; break;
    case 'browser_http_get': if (successStatus(d.status)) hits = [a.url]; break;
    case 'browser_navigate': if (!errorPage(obj(d.page).title) && readUrl(a.url) === readUrl(obj(d.page).url)) hits = [a.url]; break;
    case 'browser_new_tab': if (a.url === d.url && d.targetId) hits = [a.url]; break;
    case 'browser_read_page': if (!errorPage(d.title) && (a.url === undefined ? a.targetId : readUrl(a.url) === readUrl(d.url))) hits = [d.url]; break;
    case 'browser_open_urls':
    case 'fetch_content': {
      const browser = e.toolName === 'browser_open_urls';
      const requested = new Set([a.url, ...(Array.isArray(a.urls) ? a.urls : [])]);
      const rows = browser ? d.tabs : obj(e.structuredContent).urls;
      if (Array.isArray(rows)) for (const r of rows.map(obj)) {
        if (requested.has(r.url) && (browser ? r.ok === true : r.error === null && (r.status === undefined || successStatus(r.status)))) hits.push(r.url);
      }
      break;
    }
  }
  return [...new Set(hits.map(readUrl).filter((u): u is string => !!u))];
}
