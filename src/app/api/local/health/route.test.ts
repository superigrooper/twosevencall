import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/local/health/route";
import { closeLocalServerRuntime } from "@/server/runtime/localServerRuntime";

const temporaryDirectories: string[] = [];

function createTemporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "twosevencall-local-server-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  closeLocalServerRuntime();
  vi.unstubAllEnvs();

  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("GET /api/local/health", () => {
  it("is not exposed when the process is not in the local profile", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "web");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);

    const response = await GET();

    expect(response.status).toBe(404);
    expect(existsSync(join(dataDirectory, "tournament.sqlite"))).toBe(false);
  });

  it("opens the SQLite repository and reports readiness in the local profile", async () => {
    const dataDirectory = createTemporaryDirectory();
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", dataDirectory);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      status: "ok",
      profile: "local",
      storage: "sqlite",
    });
    expect(existsSync(join(dataDirectory, "tournament.sqlite"))).toBe(true);
  });

  it("returns a generic unavailable response when the SQLite data directory cannot be opened", async () => {
    const dataDirectory = createTemporaryDirectory();
    const blockingFile = join(dataDirectory, "not-a-directory");
    await import("node:fs").then(({ writeFileSync }) =>
      writeFileSync(blockingFile, "file"),
    );
    vi.stubEnv("TWOSEVENCALL_MODE", "local");
    vi.stubEnv("TWOSEVENCALL_DATA_DIR", join(blockingFile, "child"));

    const response = await GET();

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: "unavailable",
      code: "LOCAL_STORAGE_UNAVAILABLE",
    });
  });
});
