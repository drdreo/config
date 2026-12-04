---
name: herdr
description: "Coordinate Herdr Core child terminals or Herdr TUI panes and agents. Load before the first task (including slash commands) when HC_TERMINAL_ID is set and nonempty or HERDR_ENV=1, or when explicitly asked to use Herdr. Do not discover or control a focused session from outside Herdr."
---

# Herdr

## Environment check

Test the caller's inherited markers before any session inspection or control. Do not infer membership from installed binaries or set markers yourself.

- Core (including the desktop app): `test -n "${HC_TERMINAL_ID:-}"`. Follow **Core** below.
- TUI: `test "${HERDR_ENV:-}" = 1`. Read [the TUI guide](tui.md) before controlling panes or resolving a TUI role.
- Both: use the explicitly requested runtime; if unclear, ask before acting. Neither: report that this process is outside a recognized Herdr session and stop. A failed runtime command is not permission to switch backends.

## Core

Read `hc --skill` for the installed protocol. Resolve the caller with `hc get "$HC_TERMINAL_ID" --json`. A child terminal or an explicitly assigned worker is never the space coordinator. For a root terminal labeled `herdr.space` and `herdr.tab`, match its address in `herdr-app ls`: the sole terminal in the one tab named exactly `Coordinator` in that local space coordinates it. Do not use the focused tab, the terminal title or another space. If ambiguous, ask before dispatch. Do not inspect TUI panes on this route.

Coordinator identity initialization stays inline, not delegated. After resolving that unique local space `Coordinator` role (and with no explicit worker or independent specialist assignment), read `~/projects/athena/.pi/skills/athena-identity/SKILL.md` and follow its gates before reading identity, reusing the fresh `hc get` and `herdr-app ls` role evidence. Do not load identity for child terminals, workers, specialists, or ambiguous roles.

From that Coordinator tab, launch each independent task (including a whole requested skill) in a new tab; route follow-ups to its existing worker. Handle short questions, coordination, skill edits and explicitly inline requests here. Use the requested interactive agent, otherwise the coordinator's kind. Prepare the isolated worktree first for coding. For Pi, run the sibling launcher:

```sh
python3 ~/.agents/skills/herdr/desktop-task.py --name "$worker" --title "$title" --cwd "$task_dir" -- pi "$brief"
```

Brief the worker with its role, task key, scope, Git permissions, required checks and the **expanded** parent address. When authorized to delegate, a worker runs `hc run --bg` from its own terminal with a unique name, the task cwd and an interactive agent. No tab labels are needed for helpers: Core links them to the caller. Use isolated worktrees for independent code changes.

Report a result or blocker to the verified parent with `hc send "$parent" "$report"`. Include the task and update key. Omit `--if idle`: it rejects `done`. Keep native draft protection; never force a send or answer an approval. If delivery fails or is uncertain, keep the result available rather than retrying blindly.

Record the returned terminal and tab. Report dispatch without waiting unless asked. Check outstanding work on later coordinator turns and collect the actual result before reporting completion. Use `hc get "$worker" --json` for status and `hc wait` when waiting is necessary. For a blocker, missing report or uncertain dispatch, verify that the recorded child still belongs to this task. If the result artifact does not answer the question, run `hc read --lines 0 "$worker"` once before messaging the worker. This reads the visible screen without sending input; it is not Pi history or proof of completion. If the answer is not visible, ask for the specific missing evidence. Do not poll screens, scan other sessions or retry an uncertain dispatch blindly.

### Retire finished fan-out sessions (Core)

At dispatch, record the child address, parent, task key and any new tab ID. Tell the worker whether it is one-shot or should stay available. Default review lanes and single-deliverable tasks to one-shot; ongoing roles, monitors and sessions the user wants to steer stay open. Apply this only to new launches, not old tabs found during a sweep.

The parent owns cleanup. A worker sends a final result and stays available; it does not close itself after sending. Retire a one-shot helper once its lead has collected the evidence and saved everything needed for the combined result outside that helper. Retire a one-shot task lead only after the coordinator has reported the combined result to the user. If that report ends the turn, check on the next normal coordinator turn; do not start a timer.

Close leaves first. Immediately before `hc kill <recorded-address>`, verify the same live child and parent, a finished turn, and no live children. For a task tab, also check that the recorded tab still contains only that terminal. Skip a focused or user-occupied session, unresolved blocker, pending follow-up, or result that exists only in scrollback. If ownership, activity or handoff is unclear, leave it open. Never retire a coordinator, an untracked sibling or a shared tab this way. Confirm the terminal exited; if it already exited, there is nothing to kill. Do not remove worktrees, branches, files or session history.
