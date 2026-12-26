const rawCommitSha = process.env.NEXT_PUBLIC_APP_COMMIT_SHA ?? "";
const commitSha = /^[a-f0-9]{40}$/i.test(rawCommitSha)
  ? rawCommitSha.toLowerCase()
  : null;

export const appBuildInfo = {
  version: process.env.NEXT_PUBLIC_APP_VERSION ?? "unknown",
  commitSha,
  shortCommitSha: commitSha?.slice(0, 7) ?? "unknown",
  commitUrl: commitSha
    ? `https://github.com/superigrooper/twosevencall/commit/${commitSha}`
    : null,
  branch: process.env.NEXT_PUBLIC_APP_BRANCH ?? "unknown",
  builtAt: process.env.NEXT_PUBLIC_APP_BUILD_TIME ?? "unknown",
  environment: process.env.NEXT_PUBLIC_APP_BUILD_ENV ?? "unknown",
};
