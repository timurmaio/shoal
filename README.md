# Shoal

A friendlier, all-in-one web client and server for [rqbit](https://github.com/ikatson/rqbit), built with **Solid 2.0** and **UI SDK** (`@ui-sdk/solid` + native `@ui-sdk/core/web.css`).

## Features

- **All-in-One Packaged Server**: One command starts the Shoal web UI, supervises an embedded `rqbit` process (with automatic restart backoff, `--fastresume`, and session persistence), and runs 24/7 server-side automation.
- **Tags + Auto-Move**: Color-coded tags mapped to destination folders with optional regex auto-matching, drag-to-tag from torrent rows, and automatic relocation + metadata-preserving re-add on completion.
- **Watch Folder**: Poll a folder (and optional tag-named subfolders) for new `.torrent` files, auto-tag them, and either archive (`.added`) or delete source files after import.
- **Disk Space & Folder Browser**: Server-side filesystem browser with folder creation and live free/total disk usage bars when choosing download, tag, or watch folders. External drives (such as `/Volumes/WD_BLACK`) are one click away in **Settings → Downloads**.
- **Seed Limits**: Per-tag and global max ratio / max seed time rules that automatically pause or remove (keeping files) completed torrents—enforced 24/7 even when browser tabs are closed.
- **`⌘K` Command Palette**: Fast keyboard navigation for adding torrents, jumping to filters/tags, toggling themes, and opening settings.
- **Mobile Drawer & PWA**: Responsive mobile navigation drawer and web app manifest for installing Shoal to your phone or tablet home screen.
- **Full Transfer Control**: Drag-and-drop `.torrent` files, `⌘V` / `Ctrl+V` magnet paste, pre-download file selection (`list_only=true`), live selective file toggling, piece availability map, peer inspector, streaming/M3U playlists, speed limits, and live logs.

## All-in-One Server Mode

Install dependencies and launch Shoal with a managed `rqbit` engine and 24/7 automation:

```bash
bun install
bun start
```

This builds the frontend (`apps/web/dist`) and runs `bun run apps/server/src/cli.ts start` on `http://localhost:3031` (binding `0.0.0.0:3031` by default). Check your environment, detected `rqbit` binary, network interfaces, and `launchd` service status anytime with:

```bash
bun run doctor
```

You can also pass flags via the CLI (`bun run shoal -- --help`):

- `--host <addr>` — Server bind host (default: `0.0.0.0`)
- `--port <port>` — Shoal HTTP port (default: `3031`)
- `--download-dir <dir>` — Default `rqbit` download folder
- `--bind-device <iface>` — Bind BitTorrent traffic to a specific network interface (e.g. `en0`)
- `--listen-port <port>` — `rqbit` BitTorrent listen port (default: `4240`)
- `--data-dir <dir>` — Config, state, logs, and `rqbit` session directory (default: `~/.shoal`)
- `--rqbit-bin <path>` — Explicit path to the `rqbit` binary
- `--no-rqbit` — Connect to an existing external `rqbit` instance instead of spawning one

## Mac mini Setup

1. **Install `rqbit`** (if not already installed): `brew install rqbit`
2. **Route torrent traffic directly while a VPN is active**: pass `--bind-device en0` (or pick `en0` in **Settings → Engine**). Shoal forwards `--bind-device` to `rqbit` so BitTorrent traffic stays on your direct interface.
3. **Install as a `launchd` background service** (auto-starts on login and stays alive):
   ```bash
   bun run service:install
   # or pass options:
   bun run shoal -- service install --download-dir ~/Downloads --bind-device en0
   ```
   Manage the service with `bun run service:status` and `bun run service:uninstall`. If upgrading from a pre-monorepo checkout where `launchd` pointed at `server/cli.ts`, re-run `bun run service:install` once to update the plist.
4. **Zero-password local access**: Shoal requires no HTTP Basic Auth for local Mac mini / LAN servers. If you ever enable Basic Auth on an external `rqbit` instance, fill in the username and password under **Settings → Connection → Use a different rqbit server**.

## Monorepo Structure

```
apps/
  web/       # @shoal/web — Solid 2.0 + UI SDK web client
  landing/   # @shoal/landing — Marketing landing page (static build ready)
  server/    # @shoal/server — All-in-one server, CLI, rqbit supervisor & 24/7 automation
packages/
  shared/    # @shoal/shared — Shared TypeScript types & seed-limit logic
tests/       # Unit & integration tests across the workspace
```

## Development

```bash
bun run dev           # Vite dev server for @shoal/web on http://localhost:3031 with API proxy
bun run dev:landing   # Vite dev server for @shoal/landing on http://localhost:3033
bun test              # Run unit & integration tests
bun run typecheck     # TypeScript check across all workspaces
bun run build         # Production build for @shoal/web
bun run build:landing # Static production build for @shoal/landing (apps/landing/dist)
bun run build:all     # Build both @shoal/web and @shoal/landing
```

> **Note:** `bun run dev` runs the Vite UI and companion API/proxy middleware only—it does not start `RqbitSupervisor` or `ShoalAutomationEngine`. Use `bun start` (or `bun run server`) when you want the managed `rqbit` engine and 24/7 server automation.
