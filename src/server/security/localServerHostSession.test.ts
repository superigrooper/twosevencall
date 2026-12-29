import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createLocalServerHostSessionCookie,
  getConfiguredLocalServerBootstrapToken,
  LOCAL_SERVER_HOST_SESSION_TTL_SECONDS,
  verifyLocalServerBootstrapToken,
  verifyLocalServerHostSessionCookie,
} from "@/server/security/localServerHostSession";

const temporaryDirectories: string[] = [];
const NOW = 1_767_000_000_000;

function createDataDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "twosevencall-host-session-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("local server host sessions", () => {
  it("accepts only a well-formed configured bootstrap token", () => {
    const token = "a".repeat(43);

    expect(
      getConfiguredLocalServerBootstrapToken({
        TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN: token,
      }),
    ).toBe(token);
    expect(
      getConfiguredLocalServerBootstrapToken({
        TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN: "short",
      }),
    ).toBeNull();
    expect(verifyLocalServerBootstrapToken(token, token)).toBe(true);
    expect(verifyLocalServerBootstrapToken("b".repeat(43), token)).toBe(false);
    expect(verifyLocalServerBootstrapToken(null, token)).toBe(false);
  });

  it("signs a host session with a persistent key stored outside the browser", () => {
    const dataDirectory = createDataDirectory();
    const cookie = createLocalServerHostSessionCookie(dataDirectory, NOW);
    const key = readFileSync(
      join(dataDirectory, ".local-server-host-session-key"),
    );

    expect(key.byteLength).toBe(32);
    expect(cookie.split(".")).toHaveLength(2);
    expect(verifyLocalServerHostSessionCookie(cookie, dataDirectory, NOW)).toBe(
      true,
    );
    expect(
      verifyLocalServerHostSessionCookie(cookie, dataDirectory, NOW + 1_000),
    ).toBe(true);
  });

  it("rejects tampered, expired, and unverifiable host sessions", () => {
    const dataDirectory = createDataDirectory();
    const cookie = createLocalServerHostSessionCookie(dataDirectory, NOW);
    const [payload, signature] = cookie.split(".");
    const replacement = signature.startsWith("a") ? "b" : "a";
    const tampered = payload + "." + replacement + signature.slice(1);
    const expiredAt =
      NOW + LOCAL_SERVER_HOST_SESSION_TTL_SECONDS * 1_000 + 1_000;

    expect(
      verifyLocalServerHostSessionCookie(tampered, dataDirectory, NOW),
    ).toBe(false);
    expect(
      verifyLocalServerHostSessionCookie(cookie, dataDirectory, expiredAt),
    ).toBe(false);
    expect(
      verifyLocalServerHostSessionCookie(
        cookie,
        `${dataDirectory}-missing`,
        NOW,
      ),
    ).toBe(false);
  });
});
