import type { NextRequest } from "next/server";
import {
  getTournamentTvOwnerTokenHash,
  getTournamentTvRepository,
  invalidOriginResponse,
  invalidPublisherLeaseResponse,
  invalidStreamIdResponse,
  isValidTournamentTvStreamId,
  logTournamentTvRouteError,
  readPublisherLeaseHash,
  readTournamentTvCookie,
  rateLimitExceededResponse,
  requestHasSameOrigin,
  setTournamentTvCookie,
  tournamentTvError,
  tournamentTvJson,
  TOURNAMENT_TV_PUBLISHER_HEARTBEAT_RATE_LIMIT,
  unauthorizedResponse,
  unavailableStreamResponse,
} from "@/lib/tournamentTvHttp";
import { createTournamentTvRateLimitBucketHash } from "@/lib/tournamentTvSecurity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  if (!requestHasSameOrigin(request)) return invalidOriginResponse();

  const { id } = await context.params;
  if (!isValidTournamentTvStreamId(id)) return invalidStreamIdResponse();

  const ownerTokenHash = getTournamentTvOwnerTokenHash(request, id);
  if (!ownerTokenHash) return unauthorizedResponse();

  const publisherLeaseHash = readPublisherLeaseHash(request);
  if (!publisherLeaseHash) return invalidPublisherLeaseResponse();

  try {
    const repository = getTournamentTvRepository();
    const result = await repository.heartbeat(
      id,
      ownerTokenHash,
      publisherLeaseHash,
      Date.now(),
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "publisher-heartbeat",
          `${id}:${publisherLeaseHash}`,
        ),
        limit: TOURNAMENT_TV_PUBLISHER_HEARTBEAT_RATE_LIMIT,
      },
    );

    if (result === "rate-limited") return rateLimitExceededResponse();
    if (result === "unauthorized") return unauthorizedResponse();
    if (result === "lease-lost") return invalidPublisherLeaseResponse();
    if (result === "expired" || result === "revoked") {
      return unavailableStreamResponse();
    }

    const response = tournamentTvJson({
      status: "refreshed",
      lastHeartbeatAt: Date.now(),
    });
    const ownerToken = readTournamentTvCookie(request, "owner", id);
    if (ownerToken) {
      setTournamentTvCookie(request, response, "owner", id, ownerToken);
    }
    return response;
  } catch (error) {
    logTournamentTvRouteError("publisher_heartbeat", error);
    return tournamentTvError(
      "service_unavailable",
      "Не удалось обновить связь с устройством организатора.",
      503,
      { "Retry-After": "5" },
    );
  }
}
