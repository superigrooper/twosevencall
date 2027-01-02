import { createHash, randomInt, randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  LOCAL_SERVER_DEVICE_SESSION_TTL_SECONDS,
  localServerError,
  localServerJson,
  readLocalServerJsonBody,
  requestHasLocalServerSameOrigin,
  setLocalServerDeviceSessionCookie,
} from "@/server/http/localServerHttp";
import { getLocalServerRuntime } from "@/server/runtime/localServerRuntime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CLAIM_BODY_MAX_BYTES = 1_024;
const PAIRING_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const claimRequestSchema = z
  .object({
    token: z.string().regex(PAIRING_TOKEN_PATTERN),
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

  const body = await readLocalServerJsonBody(request, CLAIM_BODY_MAX_BYTES);
  if (!body.ok) return body.response;

  const parsed = claimRequestSchema.safeParse(body.value);
  if (!parsed.success) {
    return localServerError(
      "invalid_pairing_token",
      "Код подключения имеет неверный формат.",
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

  const now = Date.now();
  const requestId = randomUUID();
  const deviceId = randomUUID();
  const confirmationCode = String(randomInt(100_000, 1_000_000));
  const expiresAt = now + 2 * 60 * 1_000;

  try {
    const result = await runtime.deviceAccessRepository.createPairingRequest({
      pairingTokenHash: hashToken(parsed.data.token),
      requestId,
      deviceId,
      requestTokenHash: hashToken(parsed.data.requestToken),
      deviceTokenHash: hashToken(parsed.data.deviceToken),
      confirmationCode,
      now,
      expiresAt,
    });

    switch (result.status) {
      case "invalid":
        return localServerError(
          "invalid_pairing_token",
          "Код подключения недействителен или уже использован.",
          400,
        );
      case "expired":
        return localServerError(
          "pairing_expired",
          "Срок действия QR-приглашения истёк.",
          410,
        );
      case "remote-busy":
        return localServerError(
          "remote_already_connected",
          "Мобильный пульт уже подключён или ожидает подтверждения.",
          409,
        );
      case "request-pending":
        return localServerError(
          "pairing_request_pending",
          "Это QR-приглашение уже открыто на другом устройстве. Дождитесь решения организатора или отклоните текущий запрос.",
          409,
        );
      case "pending":
        return localServerJson(
          {
            request: {
              role: result.request.role,
              confirmationCode: result.request.confirmationCode,
              createdAt: result.request.createdAt,
              expiresAt: result.request.expiresAt,
              status: "pending",
            },
          },
          202,
        );
    }

  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось завершить подключение устройства.",
      503,
    );
  }
}
