import type { NextRequest } from "next/server";
import {
  getTournamentTvRemoteTokenHash,
  getTournamentTvRepository,
  invalidStreamIdResponse,
  isValidTournamentTvStreamId,
  logTournamentTvRouteError,
  TOURNAMENT_TV_REMOTE_COMMAND_STATUS_READ_RATE_LIMIT,
  rateLimitExceededResponse,
  tournamentTvError,
  tournamentTvJson,
  unauthorizedResponse,
  unavailableStreamResponse,
} from "@/lib/tournamentTvHttp";
import { tournamentTvRemoteCommandIdSchema } from "@/lib/tournamentTvRemote";
import { createTournamentTvRateLimitBucketHash } from "@/lib/tournamentTvSecurity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string; commandId: string }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  const { id, commandId } = await context.params;
  if (!isValidTournamentTvStreamId(id)) return invalidStreamIdResponse();
  if (!tournamentTvRemoteCommandIdSchema.safeParse(commandId).success) {
    return tournamentTvError(
      "invalid_remote_command_id",
      "Идентификатор команды имеет неверный формат.",
      400,
    );
  }

  const remoteSessionTokenHash = getTournamentTvRemoteTokenHash(request, id);
  if (!remoteSessionTokenHash) return unauthorizedResponse();

  try {
    const repository = getTournamentTvRepository();
    const result = await repository.getRemoteCommandStatus(
      id,
      remoteSessionTokenHash,
      commandId,
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "remote-command-status-read",
          `${id}:${remoteSessionTokenHash}`,
        ),
        limit: TOURNAMENT_TV_REMOTE_COMMAND_STATUS_READ_RATE_LIMIT,
      },
    );

    if (result.status === "rate-limited") return rateLimitExceededResponse();
    if (result.status === "unauthorized") return unauthorizedResponse();
    if (result.status === "expired" || result.status === "revoked") {
      return unavailableStreamResponse();
    }
    if (result.status === "not-found") {
      return tournamentTvError(
        "remote_command_not_found",
        "Команда не найдена или срок её хранения истёк.",
        404,
      );
    }

    return tournamentTvJson({ command: result.commandStatus });
  } catch (error) {
    logTournamentTvRouteError("remote_command_status", error);
    return tournamentTvError(
      "service_unavailable",
      "Не удалось проверить результат команды.",
      503,
      { "Retry-After": "5" },
    );
  }
}
