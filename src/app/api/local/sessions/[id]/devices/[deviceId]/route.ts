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
  params: Promise<{ id: string; deviceId: string }>;
};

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

  const { id, deviceId } = await context.params;
  if (!isLocalServerSessionId(id)) {
    return localServerError(
      "invalid_session_id",
      "Идентификатор турнира имеет неверный формат.",
      400,
    );
  }
  if (!isLocalServerSessionId(deviceId)) {
    return localServerError(
      "invalid_device_id",
      "Идентификатор устройства имеет неверный формат.",
      400,
    );
  }

  try {
    const session = await access.runtime.repository.get(id);
    if (!session) {
      return localServerError("session_not_found", "Турнир не найден.", 404);
    }

    const revoked =
      await access.runtime.deviceAccessRepository.revokeDeviceSession(
        id,
        deviceId,
        Date.now(),
      );
    if (!revoked) {
      return localServerError(
        "device_not_found",
        "Активное подключение устройства не найдено.",
        404,
      );
    }

    return localServerJson({ revoked: true, deviceId });
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось отозвать доступ устройства.",
      503,
    );
  }
}
