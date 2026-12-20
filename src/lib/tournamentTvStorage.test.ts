import { describe, expect, it } from "vitest";
import { shouldUseUpstashTournamentTvRepository } from "@/lib/tournamentTvStorage";

describe("tournament TV Redis transport selection", () => {
  it("uses Upstash in Vercel Production", () => {
    expect(shouldUseUpstashTournamentTvRepository("1", "production")).toBe(
      true,
    );
  });

  it("uses Upstash in Vercel Preview", () => {
    expect(shouldUseUpstashTournamentTvRepository("1", "preview")).toBe(true);
  });

  it("uses Upstash whenever a Vercel environment is explicitly present", () => {
    expect(
      shouldUseUpstashTournamentTvRepository(undefined, "development"),
    ).toBe(true);
  });

  it("uses Docker Redis for local dev and local production starts", () => {
    expect(shouldUseUpstashTournamentTvRepository(undefined, undefined)).toBe(
      false,
    );
    expect(shouldUseUpstashTournamentTvRepository("0", undefined)).toBe(false);
  });
});
