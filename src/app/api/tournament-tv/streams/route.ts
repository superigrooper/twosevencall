import type { NextRequest } from "next/server";
import {
  getTournamentTvRepository,
  invalidOriginResponse,
  isTournamentTvRateLimitAllowed,
  logTournamentTvRouteError,
  rateLimitExceededResponse,
  readTournamentTvJsonBody,
  repositoryUnavailableResponse,
  requestHasSameOrigin,
  setTournamentTvCookie,
  TOURNAMENT_TV_CREATE_RATE_LIMIT,
  TOURNAMENT_TV_MAX_BODY_BYTES,
  tournamentTvError,
  tournamentTvJson,
} from "@/lib/tournamentTvHttp";
import { TOURNAMENT_TV_STREAM_TTL_SECONDS } from "@/lib/tournamentTvRepository";
import {
  createTournamentTvCapabilityToken,
  createTournamentTvStreamId,
  hashTournamentTvCapabilityToken,
} from "@/lib/tournamentTvSecurity";
import { tournamentTvSnapshotPayloadSchema } from "@/lib/tournamentTvSnapshot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!requestHasSameOrigin(request)) return invalidOriginResponse();

  try {
    const repository = getTournamentTvRepository();
    const allowed = await isTournamentTvRateLimitAllowed(
      request,
      repository,
      "create",
      TOURNAMENT_TV_CREATE_RATE_LIMIT,
    );
    if (!allowed) return rateLimitExceededResponse();

    const body = await readTournamentTvJsonBody(
      request,
      TOURNAMENT_TV_MAX_BODY_BYTES,
    );
    if (!body.ok) return body.response;

    const parsedSnapshot = tournamentTvSnapshotPayloadSchema.safeParse(
      body.value,
    );
    if (!parsedSnapshot.success) {
      return tournamentTvError(
        "invalid_snapshot",
        "Начальный снимок турнира не прошёл проверку.",
        400,
      );
    }

    const streamId = createTournamentTvStreamId();
    const ownerToken = createTournamentTvCapabilityToken();
    const viewerToken = createTournamentTvCapabilityToken();
    const publisherLeaseToken = createTournamentTvCapabilityToken();
    const remoteToken = createTournamentTvCapabilityToken();
    const now = Date.now();

    const created = await repository.createStream({
      streamId,
      ownerTokenHash: hashTournamentTvCapabilityToken(ownerToken),
      viewerTokenHash: hashTournamentTvCapabilityToken(viewerToken),
      publisherLeaseTokenHash:
        hashTournamentTvCapabilityToken(publisherLeaseToken),
      remoteTokenHash: hashTournamentTvCapabilityToken(remoteToken),
      snapshot: parsedSnapshot.data,
      now,
    });

    if (!created) return repositoryUnavailableResponse();

    const response = tournamentTvJson(
      {
        streamId,
        viewerToken,
        publisherLeaseToken,
        remoteToken,
        expiresInSeconds: TOURNAMENT_TV_STREAM_TTL_SECONDS,
      },
      201,
    );
    setTournamentTvCookie(
      request,
      response,
      "owner",
      streamId,
      ownerToken,
    );
    return response;
  } catch (error) {
    logTournamentTvRouteError("create_stream", error);
    return repositoryUnavailableResponse();
  }
}
