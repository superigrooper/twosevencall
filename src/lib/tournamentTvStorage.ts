/**
 * Vercel functions must use the Upstash REST transport. Local Node.js
 * processes (development and local production starts) use Docker Redis.
 */
export function shouldUseUpstashTournamentTvRepository(
  vercel = process.env.VERCEL,
  vercelEnv = process.env.VERCEL_ENV,
): boolean {
  return vercel === "1" || vercel === "true" || Boolean(vercelEnv);
}
