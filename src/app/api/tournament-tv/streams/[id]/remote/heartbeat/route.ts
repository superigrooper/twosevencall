import type { NextRequest } from "next/server";
import {
  getTournamentTvRemoteTokenHash,
  getTournamentTvRepository,
  invalidOriginResponse,
  invalidStreamIdResponse,
  isValidTournamentTvStreamId,
  logTournamentTvRouteError,
  rateLimitExceededResponse,
  readTournamentTvCookie,
  remoteControlBusyResponse,
  requestHasSameOrigin,
  setTournamentTvCookie,
  TOURNAMENT_TV_REMOTE_HEARTBEAT_RATE_LIMIT,
  tournamentTvError,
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

export async function POST(request: NextRequest, context: RouteContext) {
  if (!requestHasSameOrigin(request)) return invalidOriginResponse();

  const { id } = await context.params;
  if (!isValidTournamentTvStreamId(id)) return invalidStreamIdResponse();

  const remoteSessionTokenHash = getTournamentTvRemoteTokenHash(request, id);
  const remoteSessionToken = readTournamentTvCookie(request, "remote", id);
  if (!remoteSessionTokenHash || !remoteSessionToken) {
    return unauthorizedResponse();
  }

  try {
    const repository = getTournamentTvRepository();
    const result = await repository.heartbeatRemoteControl(
      id,
      remoteSessionTokenHash,
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "remote-heartbeat",
          `${id}:${remoteSessionTokenHash}`,
        ),
        limit: TOURNAMENT_TV_REMOTE_HEARTBEAT_RATE_LIMIT,
      },
    );

    if (result === "rate-limited") return rateLimitExceededResponse();
    if (result === "lease-lost") return remoteControlBusyResponse();
    if (result === "expired" || result === "revoked") {
      return unavailableStreamResponse();
    }

    const response = tournamentTvJson({ status: "connected" });
    setTournamentTvCookie(request, response, "remote", id, remoteSessionToken);
    return response;
  } catch (error) {
    logTournamentTvRouteError("remote_control_heartbeat", error);
    return tournamentTvError(
      "service_unavailable",
      "Не удалось подтвердить связь с турниром.",
      503,
      { "Retry-After": "5" },
    );
  }
}
