import { createHash } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import {
  LOCAL_SERVER_DEVICE_SESSION_COOKIE,
  localServerError,
} from "@/server/http/localServerHttp";
import type { LocalDeviceSessionRecord } from "@/server/ports/localDeviceAccessRepository";
import {
  getLocalServerRuntime,
  type LocalServerRuntime,
} from "@/server/runtime/localServerRuntime";

const DEVICE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEVICE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type LocalServerDeviceAccess =
  | {
      ok: true;
      runtime: LocalServerRuntime;
      device: LocalDeviceSessionRecord;
    }
  | { ok: false; response: NextResponse };

export function isLocalServerDeviceId(value: string): boolean {
  return DEVICE_ID_PATTERN.test(value);
}

/**
 * Authenticates a device using its path-scoped HttpOnly cookie.
 * The repository updates last_seen_at only after the token hash is verified.
 */
export async function getLocalServerDeviceAccess(
  request: NextRequest,
  deviceId: string,
): Promise<LocalServerDeviceAccess> {
  if (!isLocalServerDeviceId(deviceId)) {
    return {
      ok: false,
      response: localServerError(
        "invalid_device_id",
        "Идентификатор устройства имеет неверный формат.",
        400,
      ),
    };
  }

  let runtime: LocalServerRuntime | null;
  try {
    runtime = getLocalServerRuntime();
  } catch {
    return {
      ok: false,
      response: localServerError(
        "local_server_unavailable",
        "Локальное хранилище сейчас недоступно.",
        503,
      ),
    };
  }

  if (!runtime) {
    return {
      ok: false,
      response: localServerError(
        "local_profile_disabled",
        "Локальный профиль не включён.",
        404,
      ),
    };
  }

  const token = request.cookies.get(LOCAL_SERVER_DEVICE_SESSION_COOKIE)?.value;
  if (!token || !DEVICE_TOKEN_PATTERN.test(token)) {
    return {
      ok: false,
      response: localServerError(
        "device_unauthorized",
        "Требуется активное подключение этого устройства.",
        401,
      ),
    };
  }

  try {
    const device =
      await runtime.deviceAccessRepository.authenticateDeviceSession({
        deviceId,
        tokenHash: createHash("sha256").update(token, "utf8").digest("hex"),
        now: Date.now(),
      });
    if (!device) {
      return {
        ok: false,
        response: localServerError(
          "device_unauthorized",
          "Подключение устройства истекло или было отозвано.",
          401,
        ),
      };
    }

    return { ok: true, runtime, device };
  } catch {
    return {
      ok: false,
      response: localServerError(
        "local_storage_unavailable",
        "Не удалось проверить подключение устройства.",
        503,
      ),
    };
  }
}
