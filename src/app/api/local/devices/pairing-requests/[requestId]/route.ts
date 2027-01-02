import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import {
  localServerError,
  localServerJson,
  readLocalServerBearerToken,
  requestHasLocalServerSameOrigin,
  setLocalServerDeviceSessionCookie,
} from "@/server/http/localServerHttp";
import { getLocalServerRuntime } from "@/server/runtime/localServerRuntime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ requestId: string }>;
};

const REQUEST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REQUEST_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export async function POST(request: NextRequest, context: RouteContext) {
  if (!requestHasLocalServerSameOrigin(request)) {
    return localServerError(
      "invalid_origin",
      "Запрос должен поступить с того же адреса локального сервера.",
      403,
    );
  }

  const { requestId } = await context.params;
  if (!REQUEST_ID_PATTERN.test(requestId)) {
    return localServerError(
      "invalid_pairing_request",
      "Идентификатор запроса на подключение имеет неверный формат.",
      400,
    );
  }

  const requestToken = readLocalServerBearerToken(request);
  if (!requestToken || !REQUEST_TOKEN_PATTERN.test(requestToken)) {
    return localServerError(
      "unauthorized",
      "Не удалось подтвердить запрос этого устройства.",
      401,
    );
  }

  let runtime: ReturnType<typeof getLocalServerRuntime>;
  try {
    runtime = getLocalServerRuntime();
  } catch {
    return localServerError(
      "local_server_unavailable",
      "Локальное хранилище сейчас недоступно.",
      503,
    );
  }

  if (!runtime) {
    return localServerError(
      "local_profile_disabled",
      "Локальный профиль не включён.",
      404,
    );
  }

  try {
    const status = await runtime.deviceAccessRepository.getPairingRequestStatus(
      {
        requestId,
        requestTokenHash: hashToken(requestToken),
        now: Date.now(),
      },
    );

    if (status.status === "invalid") {
      return localServerError(
        "unauthorized",
        "Запрос на подключение не найден или недействителен.",
        401,
      );
    }
    if (status.status === "expired") {
      return localServerError(
        "pairing_expired",
        "Срок действия запроса на подключение истёк.",
        410,
      );
    }
    if (status.status === "rejected") {
      return localServerError(
        "pairing_rejected",
        "Организатор отклонил запрос на подключение.",
        410,
      );
    }

    if (status.status === "pending") {
      return localServerJson({ status: "pending" });
    }

    const response = localServerJson({
      status: "approved",
      device: {
        deviceId: status.deviceId,
        sessionId: status.sessionId,
        role: status.role,
        expiresAt: status.expiresAt,
      },
    });
    setLocalServerDeviceSessionCookie(
      request,
      response,
      status.deviceId,
      requestToken,
    );
    return response;
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось проверить подтверждение устройства.",
      503,
    );
  }
}
