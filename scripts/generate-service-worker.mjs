import { randomUUID } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const appDirectory = join(projectRoot, "src", "app");
const templatePath = join(projectRoot, "public", "sw.template.js");
const outputPath = join(projectRoot, "public", "sw.js");
const packageJson = JSON.parse(
  await readFile(join(projectRoot, "package.json"), "utf8"),
);

async function collectStaticRoutes(
  directory,
  segments = [],
  routes = new Set(),
) {
  const entries = await readdir(directory, { withFileTypes: true });
  const hasPage = entries.some(
    (entry) => entry.isFile() && /^page\.(?:js|jsx|ts|tsx)$/.test(entry.name),
  );

  if (
    hasPage &&
    !segments.some((segment) => segment.startsWith("[") || segment === "api")
  ) {
    const visibleSegments = segments.filter(
      (segment) => !segment.startsWith("(") && !segment.startsWith("@"),
    );
    routes.add(visibleSegments.length ? `/${visibleSegments.join("/")}` : "/");
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      await collectStaticRoutes(
        join(directory, entry.name),
        [...segments, entry.name],
        routes,
      );
    }
  }

  return routes;
}

const routes = [...(await collectStaticRoutes(appDirectory))].sort((a, b) => {
  if (a === "/") return -1;
  if (b === "/") return 1;
  return a.localeCompare(b);
});

if (routes.length === 0) {
  throw new Error("Не удалось найти статические маршруты в src/app.");
}

const template = await readFile(templatePath, "utf8");
const generated = template
  .replace('"__APP_VERSION__"', JSON.stringify(packageJson.version))
  .replace('"__SW_BUILD_ID__"', JSON.stringify(randomUUID()))
  .replace(
    "__APP_ROUTES__",
    JSON.stringify(routes, null, 2).replace(/\n\]$/, ",\n]"),
  );

if (generated.includes("__APP_") || generated.includes("__SW_")) {
  throw new Error("Не все плейсхолдеры Service Worker были заменены.");
}

await writeFile(outputPath, generated);
console.log(
  `Service Worker: ${routes.length} маршрутов, версия ${packageJson.version}.`,
);
