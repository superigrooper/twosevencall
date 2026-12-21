import type { NextRequest } from "next/server";
import {
  clearTournamentTvCookie,
  getTournamentTvRemoteTokenHash,
  getTournamentTvRepository,
  invalidOriginResponse,
  invalidStreamIdResponse,
  isValidTournamentTvStreamId,
  logTournamentTvRouteError,
  requestHasSameOrigin,
  tournamentTvError,
  tournamentTvJson,
  unauthorizedResponse,
  unavailableStreamResponse,
} from "@/lib/tournamentTvHttp";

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
  if (!remoteSessionTokenHash) return unauthorizedResponse();

  try {
    const repository = getTournamentTvRepository();
    const result = await repository.releaseRemoteControl(
      id,
      remoteSessionTokenHash,
    );

    if (result === "expired" || result === "revoked") {
      const response = unavailableStreamResponse();
      clearTournamentTvCookie(request, response, "remote", id);
      return response;
    }

    const response = tournamentTvJson({
      status: result === "released" ? "released" : "already-released",
    });
    clearTournamentTvCookie(request, response, "remote", id);
    return response;
  } catch (error) {
    logTournamentTvRouteError("remote_control_release", error);
    return tournamentTvError(
      "service_unavailable",
      "Не удалось освободить мобильный пульт.",
      503,
      { "Retry-After": "5" },
    );
  }
}
