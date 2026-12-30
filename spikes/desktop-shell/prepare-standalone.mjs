import { access, cp, mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const projectRoot = process.cwd();
const standaloneRoot = resolve(projectRoot, ".next", "standalone");
const serverEntry = resolve(standaloneRoot, "server.js");
const staticAssets = resolve(projectRoot, ".next", "static");
const publicAssets = resolve(projectRoot, "public");

async function requirePath(path, label) {
  try {
    await access(path);
  } catch {
    throw new Error(
      `Missing ${label}: ${path}. Build with TWOSEVENCALL_DESKTOP_BUILD=1 first.`,
    );
  }
}

await requirePath(serverEntry, "standalone server entry");
await requirePath(staticAssets, "Next.js static assets");
await requirePath(publicAssets, "public assets");

await mkdir(resolve(standaloneRoot, ".next"), { recursive: true });
await cp(staticAssets, resolve(standaloneRoot, ".next", "static"), {
  recursive: true,
  force: true,
});
await cp(publicAssets, resolve(standaloneRoot, "public"), {
  recursive: true,
  force: true,
});

console.log("Prepared .next/standalone with public and static assets.");
