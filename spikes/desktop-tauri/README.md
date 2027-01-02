# Tauri Node sidecar spike

This prototype tests the first real desktop wrapper around the existing local-profile server. It does not modify the web profile, tournament domain logic, SQLite schema, browser storage, TV transport, or deployment.

## Runtime contract

- Tauri 2 owns the desktop window and process lifecycle.
- The application packages a regular Node.js 26 executable as a Tauri external binary.
- The existing Next.js standalone output, including its native `better-sqlite3` dependency, is bundled as a resource and run by that Node executable.
- Rust generates a server-compatible base64url bootstrap token, chooses an available LAN port on first launch, persists it as `desktop-local-server-port` in the app-data directory, and reuses that exact port after every restart. If another process occupies the saved port, startup fails with an explicit error instead of silently changing the Remote/TV URLs. Rust also supplies the app-data directory and waits for `/api/local/health`.
- Rust then calls the same-origin host bootstrap endpoint itself and installs the returned host-session cookie into the WebView as an HttpOnly cookie before navigating to the local UI.
- The WebView starts with an authenticated host session; the bootstrap token never enters JavaScript, the URL, process arguments, or logs. The renderer receives no shell permissions.
- Closing the app kills the child process group / Windows job object.

This intentionally keeps the SQLite native addon on the regular Node ABI. It is not loaded inside Tauri's Rust process or another embedded Node runtime.

## macOS Node JIT signing

The macOS bundle uses the hardened runtime. The bundled Node sidecar needs V8's JIT memory permissions, otherwise Node can abort during startup with `Failed to reserve virtual memory for CodeRange`. It also loads the bundled native `better-sqlite3` addon, which must pass hardened-runtime library validation. `src-tauri/Entitlements.plist` grants the Node runtime entitlements needed for JIT code pages and its native SQLite addon:

- `com.apple.security.cs.allow-jit`
- `com.apple.security.cs.allow-unsigned-executable-memory`
- `com.apple.security.cs.disable-library-validation`

Tauri applies the configured macOS entitlements to the external Node sidecar as well as the app executable. The macOS packaging workflow verifies that all three entitlements are present on the packaged sidecar, then starts the server from inside the mounted DMG and checks its SQLite health endpoint.

## Build locally

Requirements for building the spike only: Node.js 26, pnpm 12, Rust stable, and the platform's Tauri prerequisites. End users will not need Node.js or pnpm after a future installer is produced.

From the repository root:

```bash
pnpm install --frozen-lockfile
cd spikes/desktop-tauri
```

Compile the wrapper without creating an installer:

```bash
pnpm dlx @tauri-apps/cli@2.13.1 build --no-bundle
```

Create an installer preview on the matching host OS:

```bash
# Windows x64: NSIS setup executable
pnpm dlx @tauri-apps/cli@2.13.1 build --bundles nsis

# macOS: ad-hoc-signed DMG for the current host architecture
pnpm dlx @tauri-apps/cli@2.13.1 build --bundles dmg
```

The Tauri pre-build hook first decodes the checked-in temporary PNG/ICO icon sources into the expected platform files, then runs the existing standalone Next build, stages its resources under the short `src-tauri/r/` path, and copies the current platform's Node executable into the expected Tauri target-triple filename. The standalone tree is copied with symlinks dereferenced: pnpm creates root package links into `.pnpm`, and those links must become real directories before Tauri packages the app resources. The build reads the installed Next.js package manifest and explicitly stages every resolvable required/optional runtime dependency into the standalone root, using the exact versions resolved by Next.js. The standalone trace can omit internal packages such as `@swc/helpers` or `@next/env` under pnpm's dependency layout; staging the declared runtime dependency set avoids fixing these omissions one package at a time. The hook then runs the standalone server smoke test using that exact staged Node executable and resource directory. The test starts the local server with a temporary SQLite data directory, checks the local/SQLite health response, and stops the server. This catches missing Next.js dependencies, Node ABI issues, or native `better-sqlite3` failures before producing an installer. The short staging path is intentional: it keeps deeply nested pnpm/Next.js filenames below the Windows NSIS path-length limit. Generated binaries and staging directories are ignored by Git. These neutral placeholder icons only unblock the compile spike; final TWOSEVENCALL branding will replace them before a release.

The macOS CI matrix also mounts each finished DMG and runs that same smoke test with the Node executable and `Resources/r` directory from inside the packaged `.app`. This verifies the actual app-bundle resource layout rather than only the pre-bundle staging directory.

## CI artifacts

The dedicated workflow builds the actual installer payload on Windows x64, macOS Intel, and macOS Apple Silicon. It also runs the Rust lifecycle contract tests and uploads the NSIS/DMG preview packages as short-lived GitHub Actions artifacts. The artifact names include the operating system and architecture.

These are **packaging previews, not release installers**:

- The Windows NSIS package is unsigned and uses Tauri's default WebView2 download-bootstrapper mode. A Windows 10/11 machine normally already has WebView2; a machine without it needs internet during installation. A fully offline WebView2 package is a separate, much larger packaging decision.
- The macOS app bundle is ad-hoc code-signed with the `-` identity and is not notarized. This provides a valid local code signature, but it is not a trusted Developer ID signature. Gatekeeper may still require explicit user approval for a downloaded preview; use it only for controlled developer testing.
- Both platforms still use neutral placeholder icons and the explicit `TWOSEVENCALL Desktop Spike` product identity.
- No upgrade, uninstall/data-preservation, clean-machine, LAN, sleep/resume, or crash-recovery acceptance is implied by a successful bundle build.

The CI artifacts are retained for 14 days. Do not distribute them as production releases.

## Opening the macOS preview

Because the preview is ad-hoc signed but not notarized, Gatekeeper can still block it after download. For a preview artifact you obtained from this repository and trust, remove the quarantine attribute from this app only:

```bash
xattr -dr com.apple.quarantine "/Applications/TWOSEVENCALL Desktop Spike.app"
open "/Applications/TWOSEVENCALL Desktop Spike.app"
```

This does not disable Gatekeeper globally and is not a substitute for Developer ID signing and notarization for a public release.

## Session behavior

The app's explicit **Log out** action still clears the host cookie. Restarting the desktop app performs a fresh native bootstrap; the current host session has the existing 24-hour server TTL. The LAN server port is persisted independently of the SQLite database, so Remote and TV URLs remain valid after a normal restart. Because earlier previews used an unpersisted random port, the first launch of a build with this fix establishes a new stable port; existing device pages from an older preview may need a one-time URL refresh or re-pair. Subsequent restarts keep the same URL. If the saved port is occupied, the app reports the conflict and does not silently rotate to a different address.

## Explicitly not proven

- Manual installation, launch, and shutdown on clean end-user Windows/macOS machines.
- Final branded platform icons, Developer ID signing and notarization, WebView2 offline installation, upgrades, or auto-update.
- Firewall prompts, LAN reachability from a real phone/TV, sleep/resume, or crash recovery.
- Full Stage 5 physical acceptance or Stage 6 release readiness.

A packaging preview proves that the project can produce platform packages and that the bundled macOS app has a valid ad-hoc signature; it does not prove that the installed app is trusted by Gatekeeper, safe to distribute, or fully accepted. Keep this branch isolated and do not merge the foundation branch into `main` on this basis.
