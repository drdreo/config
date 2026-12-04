# Restore the Dreo desktop

Dreo is a **Herdr desktop layout**, not a saved workspace. It adds the spaces and agents sidebar, Pi checklist and Session PRs panel. Start with a permanent copy of the config checkout (or the file-only archive below): Pi's extension links must keep pointing to it. `bin/config apply` and `pi install` of the whole repository are **not** needed.

Get the standalone restore branch (public; no local workspace history):

```sh
git clone --single-branch --branch backup/herdr-dreo https://github.com/drdreo/config.git "$HOME/projects/dreo-config"
cd "$HOME/projects/dreo-config"
```

## Clean machine

1. Install [Herdr desktop and Core](https://github.com/herdrdev/herdr-app#install) for the new machine and put `~/.local/bin` on your login shell's `PATH`. The reference setup is macOS with `herdr-app 0.1.20`, `hc 0.1.23`, interactive Pi `1.8.0`, and Python 3.9+. Use the default local Herdr and Pi profiles. Install/authenticate [Pi](https://pi.dev) separately for agent panels; only PR metadata needs an authenticated `gh`.
2. From the permanent checkout's root, before first launch if possible:

   ```sh
   export PATH="$HOME/.local/bin:$PATH"
   python3 --version; herdr-app --version; hc --version
   ./bin/install-dreo --dry-run
   ./bin/install-dreo
   cp -n herdr/app/settings.example.json "$HOME/.config/herdr-app/settings.json"
   ```

   The installer copies the Dreo layout, four mods, Tokyo Night palette and two PR helpers, and links the two Pi publishers. It refuses unknown edits to managed copies before writing and backs up recognized older copies in `~/.config-backups/drdreo-config/dreo-*`. It leaves an existing `dreo-todos.ts` alone. Rerun after checkout updates. The separate `cp -n` seeds **only a missing file**. If settings already exist, merge the six [preferences](app/settings.example.json) you want (including only `sounds.enabled`, not the whole `sounds` object). Helvetica Neue is the macOS UI font; choose an installed substitute elsewhere. Zoom, contrast, ligatures and terminal spacing/scroll multipliers were at stock values.
3. Open Herdr, then run these in a shell on that computer:

   ```sh
   herdr-app do layout.switch --name dreo
   herdr-app do app.theme --name graphite
   herdr-app status
   ```

   The global preference is Tokyo Night in dark mode; Dreo itself had a per-layout **Graphite** dark override. The second command restores that override without importing saved layout state; skip it for Tokyo Night in Dreo. In the Agents sort menu select **Grouped by space**. No custom shortcut file is needed: the reference `keys.json` matches Herdr's shipped macOS bindings. Let Herdr generate the right keys for the new OS.

## Pi and verification

- **Todos:** `pi install npm:@juicesharp/rpiv-todo@2.15.0` supplies the `todo` tool. The installed `dreo-todos.ts` publishes its checklist from an interactive Pi task; it is not the tool itself. Start a fresh Pi session (or `/reload` at a safe stopping point). The **Todos** button on a linked task tab should reflect that task's checklist.
- **Session PRs:** check `gh auth status` on the new machine. Open **Changes** in an active task window. No previous PRs should appear on a clean machine. See [the capture rules](../pi/extensions/dreo-session-prs/README.md).
- **Coordinator (optional):** link just the [Herdr skill](../agents/skills/herdr/SKILL.md) if it is not already installed: `mkdir -p ~/.agents/skills && ln -s "$PWD/agents/skills/herdr" ~/.agents/skills/` from the checkout root. Run Pi as the sole root terminal in one tab named `Coordinator` and explicitly ask it to load the Herdr skill. Its separate private Athena identity prerequisite is not in this backup. No TUI plugin or generated Pi bridge is required for desktop. The [workspace coordinator plugin](plugins/workspace-coordinator/) is only for the older `herdr` TUI.
- **Files:** a second `./bin/install-dreo --dry-run` should say `Already installed.` Check `herdr-app status` for layout `dreo` and no errors. With Herdr running, check each mod's initial render:

  ```sh
  for mod in dreo-agents dreo-spaces dreo-session-prs task-overview; do
    herdr-app check "$HOME/.config/herdr-app/mods/$mod" || break
  done
  ```

## Optional file-only backup

Back up **committed source**, not `~/.config/herdr-app`. Stock panels, icons, platform keys, binaries and bundled fonts come from Herdr. The Dreo layout, agents and spaces mods adapt Herdr 0.1.18's `main` layout and stock `agents` and `spaces` mods under [Herdr's Apache 2.0 license](app/LICENSE-herdr); the changes add the task navigation, checklist and PR panels. The [Tokyo Night notice](app/themes/tokyo-night.LICENSE) identifies the licensed base colors and Dreo's overrides. Other layouts (Glass, Task Desk, Win98) and their mods/themes are not dependencies. Exclude old voice/pearl files, `shared.json`, `.state/`, app/mod data, machine mappings, geometry, sessions, PR index, telemetry, caches, downloaded updates, Pi settings and credentials. Authenticate and create fresh spaces on the new machine.

From the reviewed commit, make a **file-only** archive; this does not include Git history or uncommitted changes. Review its listing before transfer. The restore branch is public; do not substitute a whole working checkout or app directory for this file list.

```sh
archive="$HOME/.config-backups/drdreo-config/dreo-config-$(git rev-parse --short HEAD).tar.gz"
(umask 077; mkdir -p "$(dirname "$archive")" &&
 git archive --format=tar.gz --prefix=dreo-config/ -o "$archive" HEAD -- \
  LICENSE herdr/README.md herdr/app herdr/plugins/workspace-coordinator \
  agents/skills/herdr bin/install-dreo bin/dreo-pr-store bin/dreo-pr-rows \
  pi/extensions/dreo-todos.ts pi/extensions/dreo-session-prs)
tar -tzf "$archive"
shasum -a 256 "$archive"
```

On the new machine, set `archive` to the transferred file and compare `shasum -a 256 "$archive"` with the hash you saved separately. Extract into a **new** directory so nothing is overwritten:

```sh
mkdir -p "$HOME/projects"
mkdir "$HOME/projects/dreo-restore" && tar -xzf "$archive" -C "$HOME/projects/dreo-restore"
cd "$HOME/projects/dreo-restore/dreo-config"
```

Run the **Clean machine** steps there. Nothing in that sequence restores a prior terminal or transfers a login.
