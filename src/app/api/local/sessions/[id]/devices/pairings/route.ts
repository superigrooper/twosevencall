import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { getLocalServerHostAccess } from "@/server/http/localServerApiAccess";
import { isLocalServerSessionId } from "@/server/http/localServerContracts";
import {
  localServerError,
  localServerJson,
  readLocalServerJsonBody,
  requestHasLocalServerSameOrigin,
} from "@/server/http/localServerHttp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAIRING_TTL_MS = 5 * 60 * 1_000;
const PAIRING_BODY_MAX_BYTES = 1_024;
const pairingRequestSchema = z
  .object({
    role: z.enum(["viewer", "remote"]),
  })
  .strict();

type RouteContext = {
  params: Promise<{ id: string }>;
};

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

  const body = await readLocalServerJsonBody(request, PAIRING_BODY_MAX_BYTES);
  if (!body.ok) return body.response;

  const parsed = pairingRequestSchema.safeParse(body.value);
  if (!parsed.success) {
    return localServerError(
      "invalid_pairing",
      "Укажите роль подключаемого устройства: viewer или remote.",
      400,
    );
  }

  try {
    const current = await access.runtime.repository.get(id);
    if (!current) {
      return localServerError("session_not_found", "Турнир не найден.", 404);
    }
    if (current.session.status !== "running") {
      return localServerError(
        "session_not_running",
        "Подключать устройства можно только к запущенному турниру.",
        409,
      );
    }

    const createdAt = Date.now();
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const expiresAt = createdAt + PAIRING_TTL_MS;
    const created = await access.runtime.deviceAccessRepository.createPairing({
      pairingId: randomUUID(),
      sessionId: id,
      role: parsed.data.role,
      tokenHash,
      createdAt,
      expiresAt,
    });

    if (!created) {
      return localServerError(
        "session_not_running",
        "Турнир больше не запущен. Создайте приглашение после повторной проверки состояния.",
        409,
      );
    }

    return localServerJson(
      {
        pairing: {
          token,
          role: parsed.data.role,
          createdAt,
          expiresAt,
        },
      },
      201,
    );
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось создать приглашение для устройства.",
      503,
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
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

  try {
    const session = await access.runtime.repository.get(id);
    if (!session) {
      return localServerError("session_not_found", "Турнир не найден.", 404);
    }

    const revokedPairings =
      await access.runtime.deviceAccessRepository.revokePendingPairings(
        id,
        Date.now(),
      );
    return localServerJson({ revokedPairings });
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось отменить приглашения для устройств.",
      503,
    );
  }
}
