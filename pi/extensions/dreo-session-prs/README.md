# Session PR producer

Pi 1.6 directory extension. It does not own storage. In an HC terminal, TUI `session_start` (including resume, new, fork and reload) binds Pi's session UUID and process PID. Shutdown conditionally unbinds that pair. If startup bind fails, a subsequent capture candidate tries to bind again. Non-PR input and tool results do not retry. A rejected add is not retried. The only subprocess is `~/.local/bin/dreo-pr-store`; `pi.exec` supplies literal argv, without a shell or environment overrides.

| Source | Evidence |
| --- | --- |
| `paste` | New `input` with `source: interactive`, including steering/follow-up. Canonical PR links in the submitted text, not the editor buffer or replayed transcript. |
| `manual` | `/session-pr URL` as a whole interactive input. Handled here, **not** registered for slash autocomplete: registered commands bypass Pi's source-tagged input hook. |
| `opened` | Successful `browser_navigate` (matching final PR), `browser_new_tab`, `browser_open_urls` (per successful requested tab), `browser_read_page` (matching requested PR or captured owned tab), `browser_http_get` (2xx only). The browser may not report HTTP status/final URL, so this is not proof PR content was accessible. Known error/login titles and reported redirect mismatches are skipped where available. |
| `read` | Successful literal `gh pr view/diff/checks`, with a PR URL, a number and explicit `-R owner/repo`, or `gh pr view --json …url…` returning its own top-level URL. Literal `gh api [--method GET] repos/owner/repo/pulls/N[/…]` reads. `fetch_content` only uses structured per-requested-URL success rows. |

No checkout lookups, branch/number guesses, compound shell commands, general output/search-result scraping, `open`, `curl`, `--web`, or API mutations. Unrecognized syntax fails closed; use the manual path when needed. For `gh`, unqualified hosts assume the CLI's public GitHub default unless `GH_HOST` is set. Browser/CLI success is tool-reported, not independent HTTP or authorship verification. Pi tags injected `sendUserMessage` and RPC input separately. HC `<hc …>` envelopes are skipped; unmarked text typed into the terminal by other software is indistinguishable from user typing. Earlier extensions may transform input before this hook. No saved history, session files or assistant messages are scanned.

Fixtures: `node --test pi/extensions/dreo-session-prs/producer.test.ts` (Node 24). They mock the store boundary; they do not bind a live terminal or access GitHub.
