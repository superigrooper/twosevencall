import type { NextRequest } from "next/server";
import {
  getTournamentTvOwnerTokenHash,
  getTournamentTvRepository,
  invalidOriginResponse,
  invalidPublisherLeaseResponse,
  invalidStreamIdResponse,
  isValidTournamentTvStreamId,
  logTournamentTvRouteError,
  rateLimitExceededResponse,
  readPublisherLeaseHash,
  readTournamentTvCookie,
  readTournamentTvJsonBody,
  requestHasSameOrigin,
  setTournamentTvCookie,
  TOURNAMENT_TV_MAX_BODY_BYTES,
  TOURNAMENT_TV_SNAPSHOT_PUBLISH_RATE_LIMIT,
  tournamentTvError,
  tournamentTvJson,
  unauthorizedResponse,
  unavailableStreamResponse,
} from "@/lib/tournamentTvHttp";
import { createTournamentTvRateLimitBucketHash } from "@/lib/tournamentTvSecurity";
import { tournamentTvSnapshotPayloadSchema } from "@/lib/tournamentTvSnapshot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PUT(request: NextRequest, context: RouteContext) {
  if (!requestHasSameOrigin(request)) return invalidOriginResponse();

  const { id } = await context.params;
  if (!isValidTournamentTvStreamId(id)) return invalidStreamIdResponse();

  const ownerTokenHash = getTournamentTvOwnerTokenHash(request, id);
  if (!ownerTokenHash) return unauthorizedResponse();

  const publisherLeaseHash = readPublisherLeaseHash(request);
  if (!publisherLeaseHash) return invalidPublisherLeaseResponse();

  try {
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
        "Снимок турнира не прошёл проверку.",
        400,
      );
    }

    const repository = getTournamentTvRepository();
    const result = await repository.publishSnapshot(
      id,
      ownerTokenHash,
      publisherLeaseHash,
      parsedSnapshot.data,
      Date.now(),
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "snapshot-publish",
          `${id}:${publisherLeaseHash}`,
        ),
        limit: TOURNAMENT_TV_SNAPSHOT_PUBLISH_RATE_LIMIT,
      },
    );

    if (result.status === "rate-limited") return rateLimitExceededResponse();
    if (result.status === "unauthorized") return unauthorizedResponse();
    if (result.status === "lease-lost") {
      return invalidPublisherLeaseResponse();
    }
    if (result.status === "stale") {
      return tournamentTvError(
        "stale_snapshot",
        "Получен снимок старее уже сохранённого.",
        409,
      );
    }
    if (result.status === "expired" || result.status === "revoked") {
      return unavailableStreamResponse();
    }

    const response = tournamentTvJson({ snapshot: result.snapshot });
    const ownerToken = readTournamentTvCookie(request, "owner", id);
    if (ownerToken) {
      setTournamentTvCookie(request, response, "owner", id, ownerToken);
    }
    return response;
  } catch (error) {
    logTournamentTvRouteError("snapshot_publish", error);
    return tournamentTvError(
      "service_unavailable",
      "Не удалось опубликовать снимок турнира.",
      503,
      { "Retry-After": "5" },
    );
  }
}
