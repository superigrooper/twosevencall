import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveLocalServerConfig } from "@/server/config/localServerConfig";

describe("resolveLocalServerConfig", () => {
  it("does not enable local persistence unless the local profile is explicit", () => {
    expect(resolveLocalServerConfig({})).toBeNull();
    expect(resolveLocalServerConfig({ TWOSEVENCALL_MODE: "web" })).toBeNull();
    expect(
      resolveLocalServerConfig({ TWOSEVENCALL_MODE: " LOCAL " }),
    ).toBeNull();
  });

  it("uses an explicitly configured data directory", () => {
    const config = resolveLocalServerConfig(
      {
        TWOSEVENCALL_MODE: "local",
        TWOSEVENCALL_DATA_DIR: "./runtime-data",
      },
      "linux",
      "/home/test-user",
      "/opt/twosevencall",
    );

    const dataDirectory = resolve("/opt/twosevencall", "./runtime-data");

    expect(config).toEqual({
      dataDirectory,
      databasePath: join(dataDirectory, "tournament.sqlite"),
    });
  });

  it("uses the Windows roaming application data directory by default", () => {
    const config = resolveLocalServerConfig(
      {
        TWOSEVENCALL_MODE: "local",
        APPDATA: "/profile/roaming",
      },
      "win32",
      "/profile",
    );

    const dataDirectory = join("/profile/roaming", "TWOSEVENCALL");

    expect(config?.dataDirectory).toBe(dataDirectory);
    expect(config?.databasePath).toBe(join(dataDirectory, "tournament.sqlite"));
  });

  it("uses macOS Application Support by default", () => {
    const config = resolveLocalServerConfig(
      { TWOSEVENCALL_MODE: "local" },
      "darwin",
      "/Users/test-user",
    );

    expect(config?.dataDirectory).toBe(
      join(
        "/Users/test-user",
        "Library",
        "Application Support",
        "TWOSEVENCALL",
      ),
    );
  });

  it("respects XDG_DATA_HOME on Linux", () => {
    const config = resolveLocalServerConfig(
      {
        TWOSEVENCALL_MODE: "local",
        XDG_DATA_HOME: "/var/lib/user-data",
      },
      "linux",
      "/home/test-user",
    );

    expect(config?.dataDirectory).toBe(
      join("/var/lib/user-data", "twosevencall"),
    );
  });

  it("uses the standard Linux user data directory when XDG_DATA_HOME is absent", () => {
    const config = resolveLocalServerConfig(
      { TWOSEVENCALL_MODE: "local" },
      "linux",
      "/home/test-user",
    );

    expect(config?.dataDirectory).toBe(
      join("/home/test-user", ".local", "share", "twosevencall"),
    );
  });
});
