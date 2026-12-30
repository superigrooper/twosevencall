import type { NextRequest } from "next/server";
import { getLocalServerDeviceAccess } from "@/server/http/localServerDeviceAccess";
import {
  clearLocalServerDeviceSessionCookie,
  localServerError,
  localServerJson,
  requestHasLocalServerSameOrigin,
} from "@/server/http/localServerHttp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ deviceId: string }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  const { deviceId } = await context.params;
  const access = await getLocalServerDeviceAccess(request, deviceId);
  if (!access.ok) return access.response;

  return localServerJson({
    device: {
      deviceId: access.device.deviceId,
      sessionId: access.device.sessionId,
      role: access.device.role,
      createdAt: access.device.createdAt,
      expiresAt: access.device.expiresAt,
      lastSeenAt: access.device.lastSeenAt,
    },
  });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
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

  try {
    const revoked =
      await access.runtime.deviceAccessRepository.revokeDeviceSession(
        access.device.sessionId,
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

    const response = localServerJson({ revoked: true, deviceId });
    clearLocalServerDeviceSessionCookie(request, response, deviceId);
    return response;
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось отключить устройство.",
      503,
    );
  }
}
