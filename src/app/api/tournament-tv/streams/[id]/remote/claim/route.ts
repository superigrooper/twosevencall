import type { NextRequest } from "next/server";
import {
  getTournamentTvRepository,
  invalidOriginResponse,
  invalidStreamIdResponse,
  isTournamentTvRateLimitAllowed,
  isValidTournamentTvCapabilityToken,
  isValidTournamentTvStreamId,
  logTournamentTvRouteError,
  rateLimitExceededResponse,
  readTournamentTvJsonBody,
  remoteControlBusyResponse,
  requestHasSameOrigin,
  setTournamentTvCookie,
  TOURNAMENT_TV_CLAIM_RATE_LIMIT,
  tournamentTvError,
  tournamentTvJson,
  unauthorizedResponse,
  unavailableStreamResponse,
} from "@/lib/tournamentTvHttp";
import {
  createTournamentTvCapabilityToken,
  hashTournamentTvCapabilityToken,
} from "@/lib/tournamentTvSecurity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  if (!requestHasSameOrigin(request)) return invalidOriginResponse();

  const { id } = await context.params;
  if (!isValidTournamentTvStreamId(id)) return invalidStreamIdResponse();

  try {
    const repository = getTournamentTvRepository();
    const allowed = await isTournamentTvRateLimitAllowed(
      request,
      repository,
      "remote",
      TOURNAMENT_TV_CLAIM_RATE_LIMIT,
    );
    if (!allowed) return rateLimitExceededResponse();

    const body = await readTournamentTvJsonBody(request, 4_096);
    if (!body.ok) return body.response;

    const remoteToken =
      typeof body.value === "object" &&
      body.value !== null &&
      "remoteToken" in body.value
        ? body.value.remoteToken
        : null;

    if (!isValidTournamentTvCapabilityToken(remoteToken)) {
      return tournamentTvError(
        "invalid_remote_token",
        "Remote token имеет неверный формат.",
        400,
      );
    }

    const remoteSessionToken = createTournamentTvCapabilityToken();
    const result = await repository.claimRemoteControl(
      id,
      hashTournamentTvCapabilityToken(remoteToken),
      hashTournamentTvCapabilityToken(remoteSessionToken),
    );

    if (result === "unauthorized") return unauthorizedResponse();
    if (result === "expired" || result === "revoked") {
      return unavailableStreamResponse();
    }
    if (result === "busy") return remoteControlBusyResponse();

    const response = tournamentTvJson({ status: "claimed" });
    setTournamentTvCookie(
      request,
      response,
      "remote",
      id,
      remoteSessionToken,
    );
    return response;
  } catch (error) {
    logTournamentTvRouteError("remote_control_claim", error);
    return tournamentTvError(
      "service_unavailable",
      "Не удалось подключить пульт. Повторите попытку позже.",
      503,
      { "Retry-After": "5" },
    );
  }
}
