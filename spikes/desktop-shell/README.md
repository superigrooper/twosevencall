# Desktop sidecar spike

This spike isolates the first packaging dependency: can the current Next.js application run as a self-contained Node.js sidecar, initialize its SQLite local profile, answer the existing readiness endpoint, and stop cleanly on Linux, Windows, and macOS?

It deliberately does **not** choose Tauri or Electron and does not change the default web build. The desktop output is enabled only when `TWOSEVENCALL_DESKTOP_BUILD=1`.

## Run locally

Use the repository's supported Node.js 26 runtime and install dependencies with pnpm.

macOS / Linux:

```bash
TWOSEVENCALL_DESKTOP_BUILD=1 pnpm build
node spikes/desktop-shell/prepare-standalone.mjs
node spikes/desktop-shell/sidecar-smoke.mjs
```

PowerShell:

```powershell
$env:TWOSEVENCALL_DESKTOP_BUILD = "1"
pnpm build
if ($LASTEXITCODE -eq 0) {
  node spikes/desktop-shell/prepare-standalone.mjs
  node spikes/desktop-shell/sidecar-smoke.mjs
}
```

The smoke test launches `.next/standalone/server.js` with the current Node runtime, a random temporary bootstrap secret, and a fresh temporary data directory. It only calls `GET /api/local/health`, verifies the local/SQLite response, stops the child process, and removes the temporary directory. It never opens or changes a user's normal tournament data.

## What this proves

- Next.js standalone output contains enough runtime dependencies to start the local profile.
- The packaged server can initialize the existing SQLite adapter without a developer-installed pnpm process.
- The existing local health endpoint can be used as the wrapper readiness gate.
- The child process can be stopped by its parent.
- The smoke path works on Linux x64, Windows x64, and macOS Intel in CI.

## What this does not prove

- Tauri or Electron window lifecycle, installer creation, signing, auto-update, OS firewall prompts, sleep/resume, or LAN connectivity from real devices.
- Native module compatibility for every release target beyond the CI matrix.
- Completion of Stage 5 physical acceptance. The real-computer, phone, and TV checklist remains a release gate.

## Wrapper comparison after this spike

Both candidate shells should launch the same Node sidecar and keep the SQLite database under the OS user-data directory.

- **Electron:** compare a child process launched by the Electron main process, app lifecycle hooks, packaging of the Node runtime and native SQLite files, and Windows/macOS installers.
- **Tauri:** compare an `externalBin` Node sidecar, shell-plugin permissions, Rust-managed lifecycle, and Windows/macOS bundling.

Tauri documents Node sidecars and `externalBin`; Electron provides Node APIs in its main process. The sidecar smoke test keeps the server contract identical so the wrapper choice can be made from actual lifecycle and packaging results rather than framework size alone.

The spike is intentionally separate from production desktop packaging. Do not mark Stage 6 complete or merge the foundation branch into `main` based on this smoke test alone.
