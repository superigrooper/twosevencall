import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { access, mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const projectRoot = process.cwd();
const standaloneRoot = resolve(
  process.env.DESKTOP_SIDECAR_STANDALONE_ROOT ??
    join(projectRoot, ".next", "standalone"),
);
const nodeBinary = resolve(
  process.env.DESKTOP_SIDECAR_NODE_BINARY ?? process.execPath,
);
const serverEntry = resolve(standaloneRoot, "server.js");
const startupTimeoutMs = Number(
  process.env.DESKTOP_SIDECAR_STARTUP_TIMEOUT_MS ?? 60_000,
);

if (!Number.isFinite(startupTimeoutMs) || startupTimeoutMs < 1_000) {
  throw new Error("DESKTOP_SIDECAR_STARTUP_TIMEOUT_MS must be at least 1000.");
}

await access(nodeBinary).catch(() => {
  throw new Error(`Missing Node sidecar executable: ${nodeBinary}`);
});

await access(serverEntry).catch(() => {
  throw new Error(
    `Missing ${serverEntry}. Run a standalone build and prepare-standalone.mjs first.`,
  );
});

function delay(milliseconds) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
}

async function getAvailablePort() {
  const server = createServer();

  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", resolveListen);
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");

  const port = address.port;
  await new Promise((resolveClose, rejectClose) => {
    server.close((error) => {
      if (error) {
        rejectClose(error);
        return;
      }

      resolveClose();
    });
  });

  return port;
}

const temporaryRoot = await mkdtemp(
  join(tmpdir(), "twosevencall-desktop-sidecar-"),
);
const dataDirectory = join(temporaryRoot, "data");
await mkdir(dataDirectory, { recursive: true });

const port = await getAvailablePort();
const url = `http://127.0.0.1:${port}/api/local/health`;
const logs = { value: "" };
const child = spawn(nodeBinary, [serverEntry], {
  cwd: standaloneRoot,
  env: {
    ...process.env,
    NODE_ENV: "production",
    HOSTNAME: "127.0.0.1",
    PORT: String(port),
    TWOSEVENCALL_MODE: "local",
    TWOSEVENCALL_DATA_DIR: dataDirectory,
    TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN:
      randomBytes(32).toString("base64url"),
    NEXT_TELEMETRY_DISABLED: "1",
  },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});

let exitInfo = null;
let spawned = false;

const exited = new Promise((resolveExit) => {
  child.once("exit", (code, signal) => {
    exitInfo = { code, signal };
    resolveExit(exitInfo);
  });
});

function captureLog(chunk) {
  logs.value = `${logs.value}${chunk.toString()}`.slice(-12_000);
}

child.stdout.on("data", captureLog);
child.stderr.on("data", captureLog);

async function waitForHealth() {
  const deadline = Date.now() + startupTimeoutMs;
  let lastFailure = "Health endpoint did not become ready.";

  while (Date.now() < deadline) {
    if (exitInfo) {
      throw new Error(
        `Standalone server exited before readiness (code=${exitInfo.code}, signal=${exitInfo.signal}).\n${logs.value}`,
      );
    }

    try {
      const response = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(1_500),
      });
      const payload = await response.json();

      if (
        response.status === 200 &&
        payload.status === "ok" &&
        payload.profile === "local" &&
        payload.storage === "sqlite"
      ) {
        return payload;
      }

      lastFailure = `Unexpected health response: HTTP ${response.status} ${JSON.stringify(payload)}`;
    } catch (error) {
      lastFailure = error instanceof Error ? error.message : String(error);
    }

    await delay(250);
  }

  throw new Error(
    `Standalone server did not become healthy within ${startupTimeoutMs}ms. Last result: ${lastFailure}\n${logs.value}`,
  );
}

async function stopServer() {
  if (exitInfo) {
    return;
  }

  child.kill("SIGTERM");

  const stopped = await Promise.race([
    exited.then(() => true),
    delay(10_000).then(() => false),
  ]);

  if (!stopped) {
    child.kill();
    await Promise.race([exited, delay(2_000)]);
    throw new Error(
      `Standalone server did not stop after SIGTERM.\n${logs.value}`,
    );
  }
}

try {
  await once(child, "spawn");
  spawned = true;

  const health = await waitForHealth();
  assert.deepEqual(health, {
    status: "ok",
    profile: "local",
    storage: "sqlite",
  });

  await stopServer();

  console.log(
    `Standalone local server passed startup, SQLite health, and stop checks using ${nodeBinary} on port ${port}.`,
  );
} finally {
  if (spawned && !exitInfo) {
    child.kill();
    await Promise.race([exited, delay(2_000)]);
  }

  await rm(temporaryRoot, { recursive: true, force: true });
}
