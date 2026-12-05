# Herdr desktop

The [Dreo layout](app/layouts/dreo.json) adds a spaces and agents sidebar, Pi checklist and Session PRs panel. It restores the desktop setup, not old workspaces, credentials, window positions or session history.

## Restore

Install [Herdr and Core](https://github.com/herdrdev/herdr-app#install) and add `~/.local/bin` to your login shell's `PATH`. The reference setup uses macOS, Herdr `0.1.20`, Core `0.1.23`, Python 3.9+ and interactive Pi `1.8.0`. From the root of your normal config checkout:

```sh
./bin/install-dreo --dry-run
./bin/install-dreo
cp -n herdr/app/settings.example.json ~/.config/herdr-app/settings.json
```

Keep the checkout in place: the installer copies the layout, five mods, theme and PR helpers, but links the two Pi extensions. It refuses to overwrite unfamiliar edits. `cp -n` seeds only a missing settings file; otherwise merge the [six preferences](app/settings.example.json) you want. Herdr supplies the stock panels, fonts and platform shortcuts. If Helvetica Neue isn't installed, select a local UI font.

Open Herdr and select Dreo:

```sh
herdr-app do layout.switch --name dreo
herdr-app do app.theme --name graphite
herdr-app status
```

The global theme is Tokyo Night; skip the Graphite command to keep Tokyo Night in Dreo too. Select **Grouped by space** in the Agents sort menu. `herdr-app status` should report `dreo` and no errors; a second installer dry run should say `Already installed.`

## Optional Pi features

- **Todos:** `pi install npm:@juicesharp/rpiv-todo@2.15.0`, then start a fresh Pi session. On a linked task tab, **Todos** shows that task's checklist.
- **Work Map:** choose **Open Work Map** from the command palette to open a Map tab. Pan or zoom to explore spaces, tabs and sessions; **Tasks** expands a session’s checklist. **PR count** reads the local task membership store on demand, not GitHub or session history.
- **Session PRs:** authenticate `gh` on this machine and open **Changes** in an active task window. See [what gets recorded](../pi/extensions/dreo-session-prs/README.md).
- **Coordinator:** the [Herdr skill](../agents/skills/herdr/SKILL.md) describes the `Coordinator` tab and its separate identity prerequisite. The [workspace coordinator plugin](plugins/workspace-coordinator/) is for the older TUI, not the desktop.

The layout and sidebar mods adapt [Herdr's Apache-licensed defaults](app/LICENSE-herdr); the [Tokyo Night notice](app/themes/tokyo-night.LICENSE) covers the palette.
