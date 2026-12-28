import { rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDirectories = [".next", ".next-playwright", ".next-dev-worker"];

for (const distDirectory of distDirectories) {
  await Promise.all([
    rm(join(projectRoot, distDirectory, "types"), {
      force: true,
      recursive: true,
    }),
    rm(join(projectRoot, distDirectory, "dev", "types"), {
      force: true,
      recursive: true,
    }),
  ]);
}

console.log("Очищены устаревшие сгенерированные типы Next.js.");
