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
  readTournamentTvJsonBody,
  requestHasSameOrigin,
  TOURNAMENT_TV_REMOTE_COMMAND_ACK_RATE_LIMIT,
  tournamentTvError,
  tournamentTvJson,
  unauthorizedResponse,
  unavailableStreamResponse,
} from "@/lib/tournamentTvHttp";
import { createTournamentTvRateLimitBucketHash } from "@/lib/tournamentTvSecurity";
import {
  tournamentTvRemoteCommandAckSchema,
  tournamentTvRemoteCommandIdSchema,
} from "@/lib/tournamentTvRemote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string; commandId: string }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  if (!requestHasSameOrigin(request)) return invalidOriginResponse();

  const { id, commandId } = await context.params;
  if (!isValidTournamentTvStreamId(id)) return invalidStreamIdResponse();
  if (!tournamentTvRemoteCommandIdSchema.safeParse(commandId).success) {
    return tournamentTvError(
      "invalid_remote_command_id",
      "Идентификатор команды имеет неверный формат.",
      400,
    );
  }

  const ownerTokenHash = getTournamentTvOwnerTokenHash(request, id);
  const publisherLeaseTokenHash = readPublisherLeaseHash(request);
  if (!ownerTokenHash) return unauthorizedResponse();
  if (!publisherLeaseTokenHash) return invalidPublisherLeaseResponse();

  try {
    const body = await readTournamentTvJsonBody(request, 4_096);
    if (!body.ok) return body.response;
    const parsed = tournamentTvRemoteCommandAckSchema.safeParse(body.value);
    if (!parsed.success) {
      return tournamentTvError(
        "invalid_remote_command_ack",
        "Подтверждение команды имеет неверный формат.",
        400,
      );
    }

    const repository = getTournamentTvRepository();
    const result = await repository.acknowledgeRemoteCommand(
      id,
      ownerTokenHash,
      publisherLeaseTokenHash,
      commandId,
      parsed.data.status,
      parsed.data.message ?? null,
      Date.now(),
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "remote-command-ack",
          `${id}:${publisherLeaseTokenHash}`,
        ),
        limit: TOURNAMENT_TV_REMOTE_COMMAND_ACK_RATE_LIMIT,
      },
    );

    if (result === "rate-limited") return rateLimitExceededResponse();
    if (result === "unauthorized") return unauthorizedResponse();
    if (result === "lease-lost") return invalidPublisherLeaseResponse();
    if (result === "expired" || result === "revoked") {
      return unavailableStreamResponse();
    }
    if (result === "not-found") {
      return tournamentTvError(
        "remote_command_not_found",
        "Команда уже отсутствует в очереди.",
        404,
      );
    }

    return tournamentTvJson({ status: result });
  } catch (error) {
    logTournamentTvRouteError("remote_command_ack", error);
    return tournamentTvError(
      "service_unavailable",
      "Не удалось подтвердить выполнение команды.",
      503,
      { "Retry-After": "5" },
    );
  }
}
