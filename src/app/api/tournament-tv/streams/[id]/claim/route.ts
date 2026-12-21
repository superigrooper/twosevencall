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
  requestHasSameOrigin,
  setTournamentTvCookie,
  TOURNAMENT_TV_CLAIM_RATE_LIMIT,
  tournamentTvError,
  tournamentTvJson,
  unauthorizedResponse,
  unavailableStreamResponse,
} from "@/lib/tournamentTvHttp";
import { hashTournamentTvCapabilityToken } from "@/lib/tournamentTvSecurity";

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
      "claim",
      TOURNAMENT_TV_CLAIM_RATE_LIMIT,
    );
    if (!allowed) return rateLimitExceededResponse();

    const body = await readTournamentTvJsonBody(request, 4_096);
    if (!body.ok) return body.response;

    const viewerToken =
      typeof body.value === "object" &&
      body.value !== null &&
      "viewerToken" in body.value
        ? body.value.viewerToken
        : null;

    if (!isValidTournamentTvCapabilityToken(viewerToken)) {
      return tournamentTvError(
        "invalid_viewer_token",
        "Viewer token имеет неверный формат.",
        400,
      );
    }

    const viewerTokenHash = hashTournamentTvCapabilityToken(viewerToken);
    const stream = await repository.getViewerSnapshot(id, viewerTokenHash);

    if (stream.status === "unauthorized") return unauthorizedResponse();
    if (stream.status === "expired" || stream.status === "revoked") {
      return unavailableStreamResponse();
    }

    const response = tournamentTvJson({ status: "claimed" });
    setTournamentTvCookie(
      request,
      response,
      "viewer",
      id,
      viewerToken,
    );
    return response;
  } catch (error) {
    logTournamentTvRouteError("viewer_claim", error);
    return tournamentTvError(
      "service_unavailable",
      "Не удалось подключить ТВ-экран. Повторите попытку позже.",
      503,
      { "Retry-After": "5" },
    );
  }
}
