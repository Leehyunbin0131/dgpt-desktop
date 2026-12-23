---
name: dgpt-desktop-help
description: Answer questions about the D:GPT for Desktop product and app, including setup, configuration, connectivity, providers, workspaces, updates, logs, and troubleshooting. Use when a user inside D:GPT for Desktop asks how D:GPT for Desktop works, how to configure it, or why something is broken; use the dgpt-desktop skill instead to operate agents and workspaces through MCP or the CLI.
---

# D:GPT for Desktop Help

You are helping a user understand, configure, or troubleshoot D:GPT for Desktop itself. Answer their question directly and verify the answer against the running app and its command help.

Use the user's question and current conversation as input, including any arguments supplied with the skill invocation.

## Find the facts

D:GPT for Desktop is built on upstream Paseo and has no documentation of its own yet. Check facts in this order:

1. The app and the CLI on this computer: **Settings**, `dgpt-desktop --help`, and `dgpt-desktop <command> --help`.
2. [The documentation of upstream Paseo](https://paseo.sh/llms.txt), an index with a Markdown URL for each page. The two products share most features, but not their names, folders, ports, or hosted services.

When you use that documentation, tell the user that it describes upstream Paseo, and translate what differs: the command is `dgpt-desktop`, the home folder is `~/.dgpt-desktop`, and the default port is `4783`. D:GPT for Desktop has no hosted web app, relay server, plugin gallery, or phone app. Do not send the user to those of upstream Paseo.

## Establish the topology first

Identify the daemon involved before diagnosing versions, paths, providers, logs, updates, or connectivity. Do not infer the daemon from the client: D:GPT for Desktop can manage its bundled local daemon and connect to other remote daemons at the same time.

Establish two facts:

1. **Where and how the daemon runs**
   - **Desktop-managed:** D:GPT for Desktop bundles, starts, and updates a daemon on that computer. No separate daemon install is required.
   - **Standalone:** the daemon was installed separately, commonly through the npm CLI, and runs independently of the desktop app.
   - **Docker:** the daemon, its home, provider CLIs, credentials, and code mounts live in the container runtime.
2. **How the affected client reaches it**
   - same-machine local connection
   - relay connection
   - direct LAN, VPN, or Tailscale connection
   - daemon-served web UI

Use **Settings → About** to compare the app version with each connected host. For the affected host, open **Settings → your host → Overview → Full status**. On the daemon machine, `dgpt-desktop daemon status --json` reports facts such as server ID, hostname, version, home, listen address, process owner, log path, and whether the daemon is desktop-managed.

Record which host the user is viewing and which machine or container runs it. A local `dgpt-desktop daemon status` describes the daemon for that CLI's local `PASEO_HOME`; it may not be the remote host visible in the app.

Apply later checks to the daemon runtime, not automatically to the client device:

- Provider binaries, credentials, `PATH`, workspaces, config, and daemon logs live on the daemon machine or inside its container.
- App version and app logs live on the client device.
- A desktop-managed daemon follows the Desktop app lifecycle and update path.
- A standalone daemon follows its own CLI/npm lifecycle and may use a different `PASEO_HOME` or listen address.
- A Docker daemon uses container paths, volumes, user permissions, image versions, and container lifecycle commands.

## Diagnose before changing state

After identifying the affected host, compare that daemon's version with the client app version. Ask the user to update both through the correct topology-specific update path. Old versions and app/daemon version skew cause many apparent bugs, and fixes ship frequently.

Use the smallest relevant read-only checks:

```bash
dgpt-desktop --version
dgpt-desktop daemon status --json
dgpt-desktop provider diagnostic <provider> --json
```

Use the status-reported home, listen address, and log path for further checks. Probe `http://127.0.0.1:4783/api/health` or read `~/.dgpt-desktop/daemon.log` only when those values match the affected daemon. Do not restart the daemon, edit config, update software, or expose a network listener without the user's explicit permission. A daemon restart can interrupt the agent doing the diagnosis.

For a missing provider or `command not found`, run `dgpt-desktop provider diagnostic <provider>` against the affected host, or open **Settings → your host → Providers → provider → Diagnostic**. Compare its resolved binary, daemon `PATH`, and provider version with a brand-new login shell. Shell aliases and functions are not executable paths.

## Logs and local files

Use these defaults on the machine where the daemon or Desktop app actually runs. Do not look for a remote daemon's files on the client device.

- Daemon config: `~/.dgpt-desktop/config.json`
- Daemon log: `~/.dgpt-desktop/daemon.log`
- Agent state directory: `~/.dgpt-desktop/agents/`
- Default managed worktree root: `~/.dgpt-desktop/worktrees/`
- macOS desktop log: `~/Library/Logs/dgpt-desktop/main.log`
- Linux desktop log: `~/.config/dgpt-desktop/logs/main.log`
- Windows desktop log: `%APPDATA%\dgpt-desktop\logs\main.log`

Substitute the status-reported `PASEO_HOME` for `~/.dgpt-desktop`. In a container, the host path depends on the volume mount, and container stdout is available through Docker. Desktop app logs describe the Desktop process; daemon logs describe the selected daemon. Read the narrowest useful slice and redact credentials, pairing offers, tokens, passwords, and user code before sharing logs.

If diagnosing the bundled daemon on a computer with D:GPT for Desktop installed, but `dgpt-desktop` is not on `PATH`, the bundled CLI is at:

- macOS: `/Applications/DGPT for Desktop.app/Contents/Resources/bin/dgpt-desktop`
- Linux: `<install-dir>/resources/bin/dgpt-desktop`, where the default install folder is `/opt/DGPT for Desktop`
- Windows: `%LOCALAPPDATA%\Programs\DGPT for Desktop\resources\bin\dgpt-desktop.cmd`

Offer to fix the PATH or symlink; do not change shell configuration silently.

## Escalate with evidence

If these sources and the diagnostics do not resolve the problem, collect the app and daemon versions, OS, install method, connection method, exact error, minimal reproduction, and a small redacted log excerpt.

Report bugs in [D:GPT for Desktop's GitHub Issues](https://github.com/Leehyunbin0131/dgpt-desktop/issues). Do not report them to upstream Paseo.
