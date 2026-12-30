# Tauri Node sidecar spike

This prototype tests the first real desktop wrapper around the existing local-profile server. It does not modify the web profile, tournament domain logic, SQLite schema, browser storage, TV transport, or deployment.

## Runtime contract

- Tauri 2 owns the desktop window and process lifecycle.
- The application packages a regular Node.js 26 executable as a Tauri external binary.
- The existing Next.js standalone output, including its native `better-sqlite3` dependency, is bundled as a resource and run by that Node executable.
- Rust generates a server-compatible base64url bootstrap token, chooses a loopback port, supplies the app-data directory, and waits for `/api/local/health`.
- Rust then calls the same-origin host bootstrap endpoint itself and installs the returned host-session cookie into the WebView as an HttpOnly cookie before navigating to the local UI.
- The WebView starts with an authenticated host session; the bootstrap token never enters JavaScript, the URL, process arguments, or logs. The renderer receives no shell permissions.
- Closing the app kills the child process group / Windows job object.

This intentionally keeps the SQLite native addon on the regular Node ABI. It is not loaded inside Tauri's Rust process or another embedded Node runtime.

## Build locally

Requirements for building the spike only: Node.js 26, pnpm 12, Rust stable, and the platform's Tauri prerequisites. End users will not need Node.js or pnpm after a future installer is produced.

From the repository root:

```bash
pnpm install --frozen-lockfile
cd spikes/desktop-tauri
pnpm dlx @tauri-apps/cli@2.13.1 build --no-bundle
```

The Tauri pre-build hook first decodes the checked-in temporary PNG/ICO icon sources into the expected platform files, then runs the existing standalone Next build, stages its resources, and copies the current platform's Node executable into the expected Tauri target-triple filename. Generated binaries and icon files are ignored by Git. These neutral placeholder icons only unblock the compile spike; final TWOSEVENCALL branding will replace them before installer work.

## CI coverage

The dedicated workflow compiles the wrapper and stages the actual runtime payload on Windows x64, macOS Intel, and macOS Apple Silicon. It verifies the Node major version, host/target architecture match, resource entry point, and Tauri compilation.

The app's explicit **Log out** action still clears the host cookie. Restarting the desktop app performs a fresh native bootstrap; the current host session has the existing 24-hour server TTL.

## Explicitly not proven

- Manual launch and shutdown on clean end-user Windows/macOS machines.
- Branded platform icon assets and installer bundling/signing, notarization, WebView2 offline installation, upgrades, or auto-update.
- Firewall prompts, LAN reachability from a real phone/TV, sleep/resume, or crash recovery.
- Full Stage 5 physical acceptance or Stage 6 release readiness.

The workflow's successful compile is a wrapper build proof, not a desktop release. Keep this branch isolated until the user accepts the PR; do not merge the foundation branch into `main` on this basis.
