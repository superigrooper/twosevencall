import type { NextRequest } from "next/server";
import { z } from "zod";
import { tournamentTvRemoteCommandIdSchema, tournamentTvRemoteCommandSchema } from "@/lib/tournamentTvRemote";
import { getLocalServerDeviceAccess } from "@/server/http/localServerDeviceAccess";
import {
  localServerError,
  localServerJson,
  readLocalServerJsonBody,
  requestHasLocalServerSameOrigin,
} from "@/server/http/localServerHttp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COMMAND_BODY_MAX_BYTES = 16 * 1024;

const remoteCommandRequestSchema = z
  .object({
    commandId: tournamentTvRemoteCommandIdSchema,
    expectedRevision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    command: tournamentTvRemoteCommandSchema,
  })
  .strict();

type RouteContext = {
  params: Promise<{ deviceId: string }>;
};

function currentValue(current: { session: unknown; revision: number } | null) {
  return current
    ? { session: current.session, revision: current.revision }
    : null;
}

function publicReceipt(receipt: {
  commandId: string;
  status: "applied" | "rejected";
  revision: number;
  code: string | null;
  message: string | null;
  processedAt: number;
}) {
  return {
    commandId: receipt.commandId,
    status: receipt.status,
    revision: receipt.revision,
    code: receipt.code,
    message: receipt.message,
    processedAt: receipt.processedAt,
  };
}

export async function POST(request: NextRequest, context: RouteContext) {
  if (!requestHasLocalServerSameOrigin(request)) {
    return localServerError(
      "invalid_origin",
      "Запрос должен поступить с того же адреса локального сервера.",
      403,
    );
  }

  const { deviceId } = await context.params;
  const access = await getLocalServerDeviceAccess(request, deviceId);
  if (!access.ok) return access.response;

  if (access.device.role !== "remote") {
    return localServerError(
      "remote_role_required",
      "Это подключение предназначено только для просмотра турнира.",
      403,
    );
  }

  const body = await readLocalServerJsonBody(request, COMMAND_BODY_MAX_BYTES);
  if (!body.ok) return body.response;

  const parsed = remoteCommandRequestSchema.safeParse(body.value);
  if (!parsed.success) {
    return localServerError(
      "invalid_remote_command",
      "Команда мобильного пульта имеет неверный формат.",
      400,
    );
  }

  try {
    const session = await access.runtime.repository.get(access.device.sessionId);
    if (!session) {
      return localServerError("session_not_found", "Турнир не найден.", 404);
    }
    if (session.session.status !== "running") {
      return localServerError(
        "session_not_running",
        "Управление доступно только во время запущенного турнира.",
        409,
      );
    }

    const result = await access.runtime.commandService.execute({
      sessionId: access.device.sessionId,
      commandId: parsed.data.commandId,
      expectedRevision: parsed.data.expectedRevision,
      command: parsed.data.command,
      actor: {
        id: access.device.deviceId,
        role: "remote",
        actorName: "Mobile remote",
        deviceId: access.device.deviceId,
        deviceLabel: "Mobile remote",
      },
    });

    switch (result.status) {
      case "applied":
        return localServerJson({
          status: result.status,
          current: currentValue(result.current),
          receipt: publicReceipt(result.receipt),
          notification: result.notification,
        });

      case "duplicate":
        return localServerJson({
          status: result.status,
          current: currentValue(result.current),
          receipt: publicReceipt(result.receipt),
        });

      case "rejected":
        return localServerJson(
          {
            status: result.status,
            current: currentValue(result.current),
            receipt: publicReceipt(result.receipt),
            code: result.receipt.code,
            message: result.receipt.message,
          },
          422,
        );

      case "conflict":
        return localServerJson(
          {
            status: result.status,
            current: currentValue(result.current),
            error: "revision_conflict",
            message:
              "Турнир уже изменился. Обновите состояние и повторите действие.",
          },
          409,
        );

      case "idempotency-key-reuse":
        return localServerJson(
          {
            status: result.status,
            current: currentValue(result.current),
            receipt: publicReceipt(result.receipt),
            error: "idempotency_key_reuse",
            message: "Этот commandId уже использован для другой команды.",
          },
          409,
        );

      case "not-found":
        return localServerError("session_not_found", "Турнир не найден.", 404);

      case "invalid":
        return localServerError(
          result.code.toLowerCase(),
          result.message,
          400,
        );
    }
  } catch {
    return localServerError(
      "local_server_unavailable",
      "Не удалось обработать команду мобильного пульта.",
      503,
    );
  }
}
