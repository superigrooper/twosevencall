import { spawnSync } from "node:child_process";
import {
  chmod,
  copyFile,
  cp,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const spikeRoot = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(spikeRoot, "../..");
const tauriRoot = join(spikeRoot, "src-tauri");
const standaloneSource = join(repositoryRoot, ".next", "standalone");
// Keep this destination short: NSIS still encounters MAX_PATH limits when
// packaging deeply nested pnpm/Next.js paths on Windows.
const standaloneDestination = join(tauriRoot, "r");
const binariesDirectory = join(tauriRoot, "binaries");

const iconsDirectory = join(tauriRoot, "icons");

const packageRequire = createRequire(join(repositoryRoot, "package.json"));

async function findPackageRoot(entryPath, packageName) {
  let current = dirname(entryPath);

  while (current !== dirname(current)) {
    try {
      const metadata = JSON.parse(
        await readFile(join(current, "package.json"), "utf8"),
      );

      if (metadata.name === packageName) {
        return current;
      }
    } catch {
      // Keep walking toward the package root when a directory has no manifest.
    }

    current = dirname(current);
  }

  throw new Error(`Unable to find the package root for ${packageName}.`);
}

async function prepareIcons() {
  await mkdir(iconsDirectory, { recursive: true });

  const iconAssets = [
    {
      source: join(spikeRoot, "assets", "icons", "icon.png.base64"),
      destination: join(iconsDirectory, "icon.png"),
    },
    {
      source: join(spikeRoot, "assets", "icons", "icon.ico.base64"),
      destination: join(iconsDirectory, "icon.ico"),
    },
  ];

  for (const asset of iconAssets) {
    const encoded = await readFile(asset.source, "utf8");
    await writeFile(asset.destination, Buffer.from(encoded.trim(), "base64"));
  }
}

function run(command, args, options) {
  const result = spawnSync(command, args, {
    ...options,
    stdio: "inherit",
    shell: process.platform === "win32",
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(
      `${command} exited with status ${result.status ?? "unknown"}.`,
    );
  }
}

function hostTargetTriple() {
  const targets = {
    "win32:x64": "x86_64-pc-windows-msvc",
    "darwin:x64": "x86_64-apple-darwin",
    "darwin:arm64": "aarch64-apple-darwin",
    "linux:x64": "x86_64-unknown-linux-gnu",
    "linux:arm64": "aarch64-unknown-linux-gnu",
  };

  return targets[`${process.platform}:${process.arch}`] ?? null;
}

const nodeMajor = Number(process.versions.node.split(".")[0]);

if (nodeMajor !== 26) {
  throw new Error(
    `The desktop spike requires Node.js 26; found ${process.version}.`,
  );
}

const hostTriple = hostTargetTriple();

if (!hostTriple) {
  throw new Error(
    `Unsupported build host: ${process.platform}/${process.arch}.`,
  );
}

const targetTriple = process.env.TAURI_ENV_TARGET_TRIPLE ?? hostTriple;

if (targetTriple !== hostTriple) {
  throw new Error(
    `Cross-compilation is not supported by this spike. Host is ${hostTriple}, target is ${targetTriple}.`,
  );
}

await prepareIcons();

const pnpmCommand = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

run(pnpmCommand, ["build"], {
  cwd: repositoryRoot,
  env: {
    ...process.env,
    TWOSEVENCALL_DESKTOP_BUILD: "1",
    NEXT_TELEMETRY_DISABLED: "1",
  },
});

run(
  process.execPath,
  [join(repositoryRoot, "spikes", "desktop-shell", "prepare-standalone.mjs")],
  { cwd: repositoryRoot, env: process.env },
);

await rm(standaloneDestination, { recursive: true, force: true });
await mkdir(dirname(standaloneDestination), { recursive: true });
// pnpm's standalone output contains symlinks from node_modules entries into
// .pnpm. Materialize those links before Tauri bundles the resources: the
// packaged .app must not depend on symlink preservation by the DMG bundler.
await cp(standaloneSource, standaloneDestination, {
  recursive: true,
  force: true,
  dereference: true,
});

const nextEntry = packageRequire.resolve("next");
const nextRequire = createRequire(nextEntry);
const nextPackageRoot = await findPackageRoot(nextEntry, "next");
const nextPackage = JSON.parse(
  await readFile(join(nextPackageRoot, "package.json"), "utf8"),
);
const runtimeDependencies = {
  ...nextPackage.dependencies,
  ...nextPackage.optionalDependencies,
};
const stagedDependencies = [];

for (const dependencyName of Object.keys(runtimeDependencies)) {
  let dependencyEntry;

  try {
    dependencyEntry = nextRequire.resolve(dependencyName);
  } catch (error) {
    if (dependencyName in (nextPackage.optionalDependencies ?? {})) {
      continue;
    }

    throw new Error(
      `Unable to resolve Next.js runtime dependency ${dependencyName}.`,
      { cause: error },
    );
  }

  const dependencySource = await findPackageRoot(
    dependencyEntry,
    dependencyName,
  );
  const dependencyDestination = join(
    standaloneDestination,
    "node_modules",
    ...dependencyName.split("/"),
  );

  await rm(dependencyDestination, { recursive: true, force: true });
  await mkdir(dirname(dependencyDestination), { recursive: true });
  await cp(dependencySource, dependencyDestination, {
    recursive: true,
    force: true,
    dereference: true,
  });
  stagedDependencies.push(dependencyName);
}

console.log(
  `Materialized Next.js runtime dependencies: ${stagedDependencies.join(", ")}.`,
);

await mkdir(binariesDirectory, { recursive: true });

for (const entry of await readdir(binariesDirectory)) {
  if (entry.startsWith("node-")) {
    await rm(join(binariesDirectory, entry), { force: true });
  }
}

const executableExtension = process.platform === "win32" ? ".exe" : "";
const runtimeDestination = join(
  binariesDirectory,
  `node-${targetTriple}${executableExtension}`,
);

await copyFile(process.execPath, runtimeDestination);
if (process.platform !== "win32") {
  await chmod(runtimeDestination, 0o755);
}

const smokeScript = join(
  repositoryRoot,
  "spikes",
  "desktop-shell",
  "sidecar-smoke.mjs",
);
const smokeResult = spawnSync(process.execPath, [smokeScript], {
  cwd: repositoryRoot,
  env: {
    ...process.env,
    DESKTOP_SIDECAR_NODE_BINARY: runtimeDestination,
    DESKTOP_SIDECAR_STANDALONE_ROOT: standaloneDestination,
  },
  stdio: "inherit",
});

if (smokeResult.error) {
  throw smokeResult.error;
}

if (smokeResult.status !== 0) {
  throw new Error(
    `Staged Node sidecar smoke test exited with status ${smokeResult.status ?? "unknown"}.`,
  );
}

console.log(
  `Prepared and smoke-tested standalone server resources and Node.js ${process.version} for ${targetTriple}.`,
);
