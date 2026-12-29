import { homedir } from "node:os";
import { join, resolve } from "node:path";

export interface LocalServerConfig {
  dataDirectory: string;
  databasePath: string;
}

export interface LocalServerEnvironment {
  TWOSEVENCALL_MODE?: string;
  TWOSEVENCALL_DATA_DIR?: string;
  APPDATA?: string;
  XDG_DATA_HOME?: string;
}

/**
 * Resolves local-server paths only when the process has explicitly opted in.
 *
 * The data directory is outside the installation and repository directories so
 * app updates cannot overwrite tournament data.
 */
function getProcessEnvironment(): LocalServerEnvironment {
  return {
    TWOSEVENCALL_MODE: process.env.TWOSEVENCALL_MODE,
    TWOSEVENCALL_DATA_DIR: process.env.TWOSEVENCALL_DATA_DIR,
    APPDATA: process.env.APPDATA,
    XDG_DATA_HOME: process.env.XDG_DATA_HOME,
  };
}

export function resolveLocalServerConfig(
  env: LocalServerEnvironment = getProcessEnvironment(),
  platform: NodeJS.Platform = process.platform,
  homeDirectory = homedir(),
  workingDirectory = process.cwd(),
): LocalServerConfig | null {
  if (env.TWOSEVENCALL_MODE?.trim() !== "local") {
    return null;
  }

  const configuredDirectory = env.TWOSEVENCALL_DATA_DIR?.trim();
  const dataDirectory = configuredDirectory
    ? resolve(workingDirectory, configuredDirectory)
    : resolve(getDefaultDataDirectory(env, platform, homeDirectory));

  return {
    dataDirectory,
    databasePath: join(dataDirectory, "tournament.sqlite"),
  };
}

function getDefaultDataDirectory(
  env: LocalServerEnvironment,
  platform: NodeJS.Platform,
  homeDirectory: string,
): string {
  if (platform === "win32") {
    const roamingDirectory =
      env.APPDATA?.trim() || join(homeDirectory, "AppData", "Roaming");

    return join(roamingDirectory, "TWOSEVENCALL");
  }

  if (platform === "darwin") {
    return join(
      homeDirectory,
      "Library",
      "Application Support",
      "TWOSEVENCALL",
    );
  }

  const dataHome =
    env.XDG_DATA_HOME?.trim() || join(homeDirectory, ".local", "share");

  return join(dataHome, "twosevencall");
}
