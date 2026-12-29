import { homedir } from "node:os";
import { join, resolve } from "node:path";

export interface LocalServerConfig {
  dataDirectory: string;
  databasePath: string;
}

/**
 * Resolves local-server paths only when the process has explicitly opted in.
 *
 * The data directory is outside the installation and repository directories so
 * app updates cannot overwrite tournament data.
 */
export function resolveLocalServerConfig(
  env: NodeJS.ProcessEnv = process.env,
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
  env: NodeJS.ProcessEnv,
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
