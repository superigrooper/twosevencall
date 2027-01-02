import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  localServerError,
  localServerJson,
  readLocalServerJsonBody,
  requestHasLocalServerSameOrigin,
  setLocalServerDeviceSessionCookie,
} from "@/server/http/localServerHttp";
import { getLocalServerRuntime } from "@/server/runtime/localServerRuntime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CLAIM_STATUS_BODY_MAX_BYTES = 1_024;
const PAIRING_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const statusRequestSchema = z
  .object({
    requestToken: z.string().regex(PAIRING_TOKEN_PATTERN),
    deviceToken: z.string().regex(PAIRING_TOKEN_PATTERN),
  })
  .strict();

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export async function POST(request: NextRequest) {
  if (!requestHasLocalServerSameOrigin(request)) {
    return localServerError(
      "invalid_origin",
      "Запрос должен поступить с того же адреса локального сервера.",
      403,
    );
  }

  const body = await readLocalServerJsonBody(
    request,
    CLAIM_STATUS_BODY_MAX_BYTES,
  );
  if (!body.ok) return body.response;

  const parsed = statusRequestSchema.safeParse(body.value);
  if (!parsed.success) {
    return localServerError(
      "invalid_pairing_request",
      "Запрос подтверждения устройства имеет неверный формат.",
      400,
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
    const result = await runtime.deviceAccessRepository.getPairingRequestStatus(
      {
        requestTokenHash: hashToken(parsed.data.requestToken),
        deviceTokenHash: hashToken(parsed.data.deviceToken),
        now: Date.now(),
      },
    );

    switch (result.status) {
      case "invalid":
        return localServerError(
          "invalid_pairing_request",
          "Запрос подключения не найден или недействителен.",
          404,
        );
      case "expired":
        return localServerJson({ status: "expired" });
      case "rejected":
        return localServerJson({ status: "rejected" });
      case "pending":
        return localServerJson(
          { status: "pending", expiresAt: result.expiresAt },
          202,
        );
      case "approved": {
        const response = localServerJson({
          status: "approved",
          device: {
            deviceId: result.device.deviceId,
            sessionId: result.device.sessionId,
            role: result.device.role,
            expiresAt: result.device.expiresAt,
          },
        });
        setLocalServerDeviceSessionCookie(
          request,
          response,
          result.device.deviceId,
          parsed.data.deviceToken,
        );
        return response;
      }
    }
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось проверить подтверждение подключения.",
      503,
    );
  }
}
