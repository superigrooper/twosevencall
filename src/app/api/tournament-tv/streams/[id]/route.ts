import type { NextRequest } from "next/server";
import {
  clearTournamentTvCookies,
  getTournamentTvOwnerTokenHash,
  getTournamentTvRepository,
  getTournamentTvViewerTokenHash,
  invalidOriginResponse,
  invalidStreamIdResponse,
  isValidTournamentTvStreamId,
  logTournamentTvRouteError,
  rateLimitExceededResponse,
  requestHasSameOrigin,
  resolveTournamentTvRateLimitIdentity,
  setTournamentTvCookie,
  TOURNAMENT_TV_HEARTBEAT_TIMEOUT_MS,
  TOURNAMENT_TV_VIEWER_READ_RATE_LIMIT,
  tournamentTvEmpty,
  tournamentTvJson,
  unauthorizedResponse,
  unavailableStreamResponse,
} from "@/lib/tournamentTvHttp";
import { createTournamentTvRateLimitBucketHash } from "@/lib/tournamentTvSecurity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!isValidTournamentTvStreamId(id)) return invalidStreamIdResponse();

  const viewerTokenHash = getTournamentTvViewerTokenHash(request, id);
  if (!viewerTokenHash) return unauthorizedResponse();

  try {
    const repository = getTournamentTvRepository();
    const rateLimitBucketHash = createTournamentTvRateLimitBucketHash(
      "viewer-read",
      `${id}:${resolveTournamentTvRateLimitIdentity(request)}`,
    );
    const result = await repository.getViewerSnapshot(id, viewerTokenHash, {
      bucketHash: rateLimitBucketHash,
      limit: TOURNAMENT_TV_VIEWER_READ_RATE_LIMIT,
    });

    if (result.status === "rate-limited") return rateLimitExceededResponse();
    if (result.status === "unauthorized") return unauthorizedResponse();
    if (result.status === "expired" || result.status === "revoked") {
      const response = unavailableStreamResponse();
      clearTournamentTvCookies(request, response, id);
      return response;
    }

    const serverNow = Date.now();
    const connectionStatus =
      serverNow - result.lastHeartbeatAt <= TOURNAMENT_TV_HEARTBEAT_TIMEOUT_MS
        ? "online"
        : "offline";
    const response = tournamentTvJson({
      snapshot: result.snapshot,
      serverNow,
      lastHeartbeatAt: result.lastHeartbeatAt,
      connectionStatus,
    });
    const viewerToken = request.cookies.get(`tv_viewer_${id}`)?.value;
    if (viewerToken) {
      setTournamentTvCookie(request, response, "viewer", id, viewerToken);
    }
    return response;
  } catch (error) {
    logTournamentTvRouteError("viewer_snapshot_read", error);
    return tournamentTvJson(
      {
        error: "service_unavailable",
        message: "Не удалось получить снимок турнира.",
      },
      503,
      { "Retry-After": "5" },
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  if (!requestHasSameOrigin(request)) return invalidOriginResponse();

  const { id } = await context.params;
  if (!isValidTournamentTvStreamId(id)) return invalidStreamIdResponse();

  const ownerTokenHash = getTournamentTvOwnerTokenHash(request, id);
  if (!ownerTokenHash) return unauthorizedResponse();

  try {
    const repository = getTournamentTvRepository();
    const result = await repository.revokeStream(
      id,
      ownerTokenHash,
      Date.now(),
    );

    if (result === "unauthorized") return unauthorizedResponse();
    if (result === "expired") return unavailableStreamResponse();

    const response = tournamentTvEmpty();
    clearTournamentTvCookies(request, response, id);
    return response;
  } catch (error) {
    logTournamentTvRouteError("stream_revoke", error);
    return tournamentTvJson(
      {
        error: "service_unavailable",
        message: "Не удалось остановить ТВ-трансляцию.",
      },
      503,
      { "Retry-After": "5" },
    );
  }
}
