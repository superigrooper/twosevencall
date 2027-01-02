import type { NextRequest } from "next/server";
import { z } from "zod";
import { getLocalServerHostAccess } from "@/server/http/localServerApiAccess";
import { isLocalServerSessionId } from "@/server/http/localServerContracts";
import {
  LOCAL_SERVER_DEVICE_SESSION_TTL_SECONDS,
  localServerError,
  localServerJson,
  readLocalServerJsonBody,
  requestHasLocalServerSameOrigin,
} from "@/server/http/localServerHttp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REQUEST_BODY_MAX_BYTES = 1_024;
const decisionSchema = z
  .object({
    requestId: z.string().uuid(),
    decision: z.enum(["approve", "reject"]),
  })
  .strict();

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  const access = getLocalServerHostAccess(request);
  if (!access.ok) return access.response;

  const { id } = await context.params;
  if (!isLocalServerSessionId(id)) {
    return localServerError(
      "invalid_session_id",
      "Идентификатор турнира имеет неверный формат.",
      400,
    );
  }

  try {
    const session = await access.runtime.repository.get(id);
    if (!session) {
      return localServerError("session_not_found", "Турнир не найден.", 404);
    }

    const requests =
      await access.runtime.deviceAccessRepository.listPendingPairingRequests(
        id,
        Date.now(),
      );
    return localServerJson({ requests });
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось загрузить ожидающие подключения устройств.",
      503,
    );
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  if (!requestHasLocalServerSameOrigin(request)) {
    return localServerError(
      "invalid_origin",
      "Запрос должен поступить с того же адреса локального сервера.",
      403,
    );
  }

  const access = getLocalServerHostAccess(request);
  if (!access.ok) return access.response;

  const { id } = await context.params;
  if (!isLocalServerSessionId(id)) {
    return localServerError(
      "invalid_session_id",
      "Идентификатор турнира имеет неверный формат.",
      400,
    );
  }

  const body = await readLocalServerJsonBody(request, REQUEST_BODY_MAX_BYTES);
  if (!body.ok) return body.response;

  const parsed = decisionSchema.safeParse(body.value);
  if (!parsed.success) {
    return localServerError(
      "invalid_pairing_decision",
      "Укажите запрос и решение: approve или reject.",
      400,
    );
  }

  try {
    const session = await access.runtime.repository.get(id);
    if (!session) {
      return localServerError("session_not_found", "Турнир не найден.", 404);
    }

    const now = Date.now();
    const result =
      await access.runtime.deviceAccessRepository.decidePairingRequest({
        sessionId: id,
        requestId: parsed.data.requestId,
        decision: parsed.data.decision,
        now,
        deviceExpiresAt: now + LOCAL_SERVER_DEVICE_SESSION_TTL_SECONDS * 1_000,
      });

    switch (result.status) {
      case "invalid":
        return localServerError(
          "pairing_request_not_found",
          "Запрос подключения не найден или уже недействителен.",
          404,
        );
      case "expired":
        return localServerError(
          "pairing_request_expired",
          "Срок подтверждения подключения истёк.",
          410,
        );
      case "remote-busy":
        return localServerError(
          "remote_already_connected",
          "К турниру уже подключён другой мобильный пульт.",
          409,
        );
      case "rejected":
        return localServerJson({
          status: "rejected",
          requestId: parsed.data.requestId,
        });
      case "approved":
        return localServerJson({
          status: "approved",
          requestId: parsed.data.requestId,
          device: {
            deviceId: result.device.deviceId,
            role: result.device.role,
            expiresAt: result.device.expiresAt,
          },
        });
    }
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось обработать запрос подключения устройства.",
      503,
    );
  }
}
