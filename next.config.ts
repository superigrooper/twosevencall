import { execFileSync } from "node:child_process";
import type { NextConfig } from "next";
import pkg from "./package.json" with { type: "json" };

function readGitValue(args: string[]): string | null {
  try {
    const value = execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return value || null;
  } catch {
    return null;
  }
}

const appCommitSha =
  process.env.VERCEL_GIT_COMMIT_SHA?.trim() ||
  process.env.GITHUB_SHA?.trim() ||
  readGitValue(["rev-parse", "HEAD"]) ||
  "unknown";
const appBranch =
  process.env.VERCEL_GIT_COMMIT_REF?.trim() ||
  process.env.GITHUB_REF_NAME?.trim() ||
  readGitValue(["branch", "--show-current"]) ||
  "detached";
const appBuildEnvironment =
  process.env.VERCEL_ENV?.trim() ||
  (process.env.CI ? "ci" : process.env.NODE_ENV || "development");
const appBuildTime = new Date().toISOString();

const nextConfig: NextConfig = {
  ...(process.env.TWOSEVENCALL_DESKTOP_BUILD === "1"
    ? { output: "standalone" }
    : {}),
  reactCompiler: true,
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    NEXT_PUBLIC_APP_COMMIT_SHA: appCommitSha,
    NEXT_PUBLIC_APP_BRANCH: appBranch,
    NEXT_PUBLIC_APP_BUILD_TIME: appBuildTime,
    NEXT_PUBLIC_APP_BUILD_ENV: appBuildEnvironment,
  },
  allowedDevOrigins: ["192.168.0.10"],
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      {
        source: "/api/tournament-tv/:path*",
        headers: [
          {
            key: "Referrer-Policy",
            value: "no-referrer",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
