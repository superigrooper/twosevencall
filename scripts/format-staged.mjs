import { spawnSync } from "node:child_process";

function runGit(args) {
  const result = spawnSync("git", args, { encoding: "utf8" });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(
      result.stderr?.trim() || `git ${args.join(" ")} failed`,
    );
  }

  return result.stdout ?? "";
}

function runFormatter() {
  const result = spawnSync(
    "pnpm",
    [
      "exec",
      "biome",
      "format",
      "--write",
      "--staged",
      "--files-ignore-unknown=true",
      "--no-errors-on-unmatched",
    ],
    {
      shell: process.platform === "win32",
      stdio: "inherit",
    },
  );

  if (result.error) {
    throw result.error;
  }

  return result.status ?? 1;
}

function stageFiles(files) {
  const result = spawnSync("git", ["add", "--", ...files], {
    stdio: "inherit",
  });

  if (result.error) {
    throw result.error;
  }

  return result.status ?? 1;
}

function main() {
  const stagedFiles = runGit([
    "diff",
    "--cached",
    "--name-only",
    "--diff-filter=ACMR",
    "-z",
  ])
    .split("\0")
    .filter(Boolean);

  if (stagedFiles.length === 0) {
    return;
  }

  const unstagedFiles = new Set(
    runGit(["diff", "--name-only", "--diff-filter=ACMR", "-z"])
      .split("\0")
      .filter(Boolean),
  );
  const partiallyStagedFiles = stagedFiles.filter((file) =>
    unstagedFiles.has(file),
  );

  if (partiallyStagedFiles.length > 0) {
    console.error(
      [
        "Коммит остановлен: в подготовленных файлах есть дополнительные локальные изменения.",
        "Сначала подготовьте файл целиком или сохраните незастейдженные изменения отдельно:",
        ...partiallyStagedFiles.map((file) => `  - ${file}`),
      ].join("\n"),
    );
    process.exitCode = 1;
    return;
  }

  if (runFormatter() !== 0) {
    process.exitCode = 1;
    return;
  }

  if (stageFiles(stagedFiles) !== 0) {
    process.exitCode = 1;
    return;
  }

  console.log(`Biome отформатировал ${stagedFiles.length} подготовленных файлов.`);
}

try {
  main();
} catch (error) {
  console.error(
    "Не удалось автоматически отформатировать подготовленные файлы.",
    error,
  );
  process.exitCode = 1;
}
