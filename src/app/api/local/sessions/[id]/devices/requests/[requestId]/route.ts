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

type RouteContext = {
  params: Promise<{ id: string; requestId: string }>;
};

const REQUEST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const actionSchema = z
  .object({
    action: z.enum(["approve", "reject"]),
  })
  .strict();

export async function PATCH(request: NextRequest, context: RouteContext) {
  if (!requestHasLocalServerSameOrigin(request)) {
    return localServerError(
      "invalid_origin",
      "Запрос должен поступить с того же адреса локального сервера.",
      403,
    );
  }

  const access = getLocalServerHostAccess(request);
  if (!access.ok) return access.response;

  const { id, requestId } = await context.params;
  if (!isLocalServerSessionId(id)) {
    return localServerError(
      "invalid_session_id",
      "Идентификатор турнира имеет неверный формат.",
      400,
    );
  }
  if (!REQUEST_ID_PATTERN.test(requestId)) {
    return localServerError(
      "invalid_pairing_request",
      "Идентификатор запроса на подключение имеет неверный формат.",
      400,
    );
  }

  const body = await readLocalServerJsonBody(request, 1_024);
  if (!body.ok) return body.response;
  const parsed = actionSchema.safeParse(body.value);
  if (!parsed.success) {
    return localServerError(
      "invalid_pairing_action",
      "Укажите действие: approve или reject.",
      400,
    );
  }

  try {
    const session = await access.runtime.repository.get(id);
    if (!session) {
      return localServerError("session_not_found", "Турнир не найден.", 404);
    }

    const now = Date.now();
    if (parsed.data.action === "reject") {
      const rejected =
        await access.runtime.deviceAccessRepository.rejectPairingRequest({
          sessionId: id,
          requestId,
          now,
        });
      if (!rejected) {
        return localServerError(
          "pairing_request_not_pending",
          "Запрос уже обработан или срок его действия истёк.",
          409,
        );
      }
      return localServerJson({ status: "rejected" });
    }

    const result =
      await access.runtime.deviceAccessRepository.approvePairingRequest({
        sessionId: id,
        requestId,
        now,
        deviceExpiresAt:
          now + LOCAL_SERVER_DEVICE_SESSION_TTL_SECONDS * 1_000,
      });

    switch (result.status) {
      case "approved":
        return localServerJson({
          status: "approved",
          device: {
            deviceId: result.deviceId,
            sessionId: result.sessionId,
            role: result.role,
            expiresAt: result.expiresAt,
          },
        });
      case "remote-busy":
        return localServerError(
          "remote_already_connected",
          "К турниру уже подключён мобильный пульт.",
          409,
        );
      case "expired":
        return localServerError(
          "pairing_expired",
          "Срок действия запроса на подключение истёк.",
          410,
        );
      default:
        return localServerError(
          "pairing_request_not_pending",
          "Запрос уже обработан, отменён или не найден.",
          409,
        );
    }
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось обработать запрос на подключение устройства.",
      503,
    );
  }
}
