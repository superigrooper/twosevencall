import type { NextRequest } from "next/server";
import {
  getTournamentTvOwnerTokenHash,
  getTournamentTvRemoteTokenHash,
  getTournamentTvRepository,
  invalidOriginResponse,
  invalidPublisherLeaseResponse,
  invalidStreamIdResponse,
  isTournamentTvRateLimitAllowed,
  isValidTournamentTvStreamId,
  logTournamentTvRouteError,
  rateLimitExceededResponse,
  readPublisherLeaseHash,
  readTournamentTvJsonBody,
  requestHasSameOrigin,
  TOURNAMENT_TV_REMOTE_COMMAND_QUEUE_READ_RATE_LIMIT,
  TOURNAMENT_TV_REMOTE_COMMAND_RATE_LIMIT,
  tournamentTvError,
  tournamentTvJson,
  unauthorizedResponse,
  unavailableStreamResponse,
} from "@/lib/tournamentTvHttp";
import {
  tournamentTvRemoteCommandStatusSchema,
  tournamentTvRemoteCommandSubmissionSchema,
} from "@/lib/tournamentTvRemote";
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
  if (!remoteSessionTokenHash) return unauthorizedResponse();

  try {
    const repository = getTournamentTvRepository();
    const allowed = await isTournamentTvRateLimitAllowed(
      request,
      repository,
      "remote-command",
      TOURNAMENT_TV_REMOTE_COMMAND_RATE_LIMIT,
    );
    if (!allowed) return rateLimitExceededResponse();

    const body = await readTournamentTvJsonBody(request, 4_096);
    if (!body.ok) return body.response;

    const parsed = tournamentTvRemoteCommandSubmissionSchema.safeParse(
      body.value,
    );
    if (!parsed.success) {
      return tournamentTvError(
        "invalid_remote_command",
        "Команда имеет старый или неверный формат. Перезагрузите страницу мобильного пульта.",
        400,
      );
    }

    const now = Date.now();
    if (parsed.data.createdAt > now + 5_000) {
      return tournamentTvError(
        "invalid_remote_command_timestamp",
        "Время создания команды не может быть позже текущего времени.",
        400,
      );
    }

    const command = {
      ...parsed.data,
      createdAt: Math.min(parsed.data.createdAt, now),
    };
    const result = await repository.enqueueRemoteCommand(
      id,
      remoteSessionTokenHash,
      command,
    );

    if (result === "unauthorized") return unauthorizedResponse();
    if (result === "expired" || result === "revoked") {
      return unavailableStreamResponse();
    }
    if (result === "queue-full") {
      return tournamentTvError(
        "remote_queue_full",
        "Пульт отправляет команды слишком быстро. Повторите попытку.",
        429,
        { "Retry-After": "2" },
      );
    }

    if (result === "duplicate") {
      const current = await repository.getRemoteCommandStatus(
        id,
        remoteSessionTokenHash,
        command.commandId,
      );
      if (current.status === "active") {
        return tournamentTvJson(
          { command: current.commandStatus },
          current.commandStatus.status === "pending" ? 202 : 200,
        );
      }
      if (current.status === "not-found") {
        return tournamentTvError(
          "remote_command_not_found",
          "Команда больше не найдена.",
          404,
        );
      }
      if (current.status === "unauthorized") return unauthorizedResponse();
      return unavailableStreamResponse();
    }

    const status = tournamentTvRemoteCommandStatusSchema.parse({
      commandId: command.commandId,
      status: "pending",
      createdAt: command.createdAt,
      completedAt: null,
      message: null,
    });
    return tournamentTvJson({ command: status }, 202);
  } catch (error) {
    logTournamentTvRouteError("remote_command_submit", error);
    return tournamentTvError(
      "service_unavailable",
      "Не удалось передать команду управляющему компьютеру.",
      503,
      { "Retry-After": "5" },
    );
  }
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!isValidTournamentTvStreamId(id)) return invalidStreamIdResponse();

  const ownerTokenHash = getTournamentTvOwnerTokenHash(request, id);
  const publisherLeaseTokenHash = readPublisherLeaseHash(request);
  if (!ownerTokenHash) return unauthorizedResponse();
  if (!publisherLeaseTokenHash) return invalidPublisherLeaseResponse();

  try {
    const repository = getTournamentTvRepository();
    const result = await repository.getPendingRemoteCommands(
      id,
      ownerTokenHash,
      publisherLeaseTokenHash,
      {
        bucketHash: createTournamentTvRateLimitBucketHash(
          "remote-command-queue-read",
          `${id}:${publisherLeaseTokenHash}`,
        ),
        limit: TOURNAMENT_TV_REMOTE_COMMAND_QUEUE_READ_RATE_LIMIT,
      },
    );

    if (result.status === "rate-limited") return rateLimitExceededResponse();
    if (result.status === "unauthorized") return unauthorizedResponse();
    if (result.status === "lease-lost") return invalidPublisherLeaseResponse();
    if (result.status === "expired" || result.status === "revoked") {
      return unavailableStreamResponse();
    }

    return tournamentTvJson({
      commands: result.commands,
      remoteConnected: result.remoteConnected,
      serverNow: Date.now(),
    });
  } catch (error) {
    logTournamentTvRouteError("remote_command_poll", error);
    return tournamentTvError(
      "service_unavailable",
      "Не удалось получить команды пульта.",
      503,
      { "Retry-After": "2" },
    );
  }
}
