# Sandboxed LM Studio

Two layers protect the machine:

1. **bubblewrap** (outside): one process tree, a private `/home`, a private `/tmp`, no network
   in the default profile, and only the model/state directories explicitly mounted.
2. **agentic-toolbox** (inside): realpath-aware path jail, protected-path patterns, SSRF guard,
   audit ledger, and deletions that move to `.trash` instead of running `rm -rf`.

Neither layer is sufficient alone. The cage limits what a compromised process can reach; the
toolbox limits what a confused model can ask for.

## Install

```bash
./sandbox/install.sh
```

This copies `lmstudio-sandbox` to `~/.local/bin`, writes
`~/.config/agentic-lmstudio/sandbox.conf` from the example, and adds a desktop entry.
Both locations are outside `/opt/LM-Studio`, so updates cannot remove them.

Build and install the plugin itself from the repository root:

```bash
npm ci --ignore-scripts
npm run build
lms dev --install -y
```

## Run

Close LM Studio first, then:

```bash
lmstudio-sandbox              # offline: no network namespace, no egress at all
lmstudio-sandbox --online     # network on; toolbox SSRF guard still blocks loopback/private targets
lmstudio-sandbox --hub        # network on, intended for model/plugin downloads
lmstudio-sandbox --doctor     # print the host plan and check bwrap, GPU, mounts, workspace
```

`--profile` is deliberately simple: the model gets the same tools in every profile, only the
outer network namespace changes.

## What is mounted

Read-write:

- the workspace (`~/AI-Workspace` by default)
- `~/.lmstudio` (models, extensions, bins)
- `~/.config/LM Studio`, `~/.config/LM-Studio`, `~/.cache/lm-studio`
- the session bus / Wayland / PulseAudio directory (`$XDG_RUNTIME_DIR`)

Read-only:

- the system (`/usr`, `/lib`, `/bin`, `/etc`, `/opt/LM-Studio`, `/sys`, `/proc`)
- the external model drive (default `/media/$USER/Gekko1`), so symlinked models resolve

Hidden: the rest of `$HOME`, `/tmp`, the SSH agent, GPG/keyring sockets, cloud credentials and
any proxy environment variables.

## Model symlinks

`gekko-models-sync` points `~/.lmstudio/models/*` at the external drive. The drive is mounted
read-only inside the cage; if it is absent, those models dangle exactly as they do outside the
cage. Keep the sync timer enabled.

## Notes

- `--no-sandbox` is passed to Electron because Chromium's setuid sandbox cannot nest inside a
  user namespace. bubblewrap is the sandbox at that point.
- The offline profile has no DNS and no route: a tool that tries to fetch a URL fails fast,
  which is the intended default.
- To debug a mount problem without changing the launcher, run `lmstudio-sandbox --doctor` and
  compare its list with `mount | grep bwrap` while a session is running.
