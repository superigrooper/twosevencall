import type { NextRequest } from "next/server";
import { getLocalServerHostAccess } from "@/server/http/localServerApiAccess";
import { isLocalServerSessionId } from "@/server/http/localServerContracts";
import {
  localServerError,
  localServerJson,
  requestHasLocalServerSameOrigin,
} from "@/server/http/localServerHttp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

async function readSessionId(context: RouteContext): Promise<string | null> {
  const { id } = await context.params;
  return isLocalServerSessionId(id) ? id : null;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const access = getLocalServerHostAccess(request);
  if (!access.ok) return access.response;

  const sessionId = await readSessionId(context);
  if (!sessionId) {
    return localServerError(
      "invalid_session_id",
      "Идентификатор турнира имеет неверный формат.",
      400,
    );
  }

  try {
    const session = await access.runtime.repository.get(sessionId);
    if (!session) {
      return localServerError("session_not_found", "Турнир не найден.", 404);
    }

    const devices =
      await access.runtime.deviceAccessRepository.listDeviceSessions(
        sessionId,
        Date.now(),
      );
    return localServerJson({ devices });
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось прочитать список подключённых устройств.",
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

  const sessionId = await readSessionId(context);
  if (!sessionId) {
    return localServerError(
      "invalid_session_id",
      "Идентификатор турнира имеет неверный формат.",
      400,
    );
  }

  try {
    const session = await access.runtime.repository.get(sessionId);
    if (!session) {
      return localServerError("session_not_found", "Турнир не найден.", 404);
    }

    const now = Date.now();
    const [revokedDevices, revokedPairings] = await Promise.all([
      access.runtime.deviceAccessRepository.revokeDeviceSessions(
        sessionId,
        now,
      ),
      access.runtime.deviceAccessRepository.revokePendingPairings(
        sessionId,
        now,
      ),
    ]);

    return localServerJson({
      revokedDevices,
      revokedPairings,
    });
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось отозвать доступ подключённых устройств.",
      503,
    );
  }
}
