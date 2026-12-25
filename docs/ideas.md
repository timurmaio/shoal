# Shoal — Ideas & Future Roadmap

## Packaging & Distribution (v1.1+)

- **Single standalone binary (`bun run compile`):**
  - Embed the built Vite `apps/web/dist/` assets directly into the Bun executable (`bun build --compile`) so `shoal` runs as a single self-contained binary without needing a cloned repo or `node_modules` at runtime.
  - Ensure `apps/server/src/index.ts` serves embedded assets when running as a compiled binary and falls back to `apps/web/dist/` on disk during local dev.
  - Ensure `shoal service install` points `launchd` at the stable binary path (e.g. `/opt/homebrew/bin/shoal`) when installed via Homebrew.

- **Homebrew formula (`shoal.rb`) & automated releases:**
  - Add a Homebrew formula (`Formula/shoal.rb` or a dedicated `homebrew-shoal` tap) with `depends_on "rqbit"` and a `service` block (`brew services start shoal`).
  - Add a GitHub Actions release workflow triggered on `v*` tags that builds macOS (`darwin-arm64`, `darwin-x64`) binaries, publishes GitHub Release artifacts + SHA256 checksums, and updates the Homebrew formula.

## Nice-to-Haves / Backlog

- **macOS Removable Volumes / TCC onboarding:** Surface a clearer hint in `shoal doctor` / `shoal service install` when `downloadDir` points to `/Volumes/*` (e.g. external drives), reminding to grant Removable Volumes / Full Disk Access to the `shoal` / `bun` binary on headless Macs.
- **Jellyfin library refresh hook:** Optional post-move webhook / API call to trigger a Jellyfin library scan as soon as a tagged torrent finishes and moves to its destination folder.
- **Frontend bundle code-splitting:** Split heavy dialogs/views (e.g. Settings, Inspector, Command Palette) with dynamic imports to eliminate the Vite >500 kB chunk warning.
