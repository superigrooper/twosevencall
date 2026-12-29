import type { NextRequest, NextResponse } from "next/server";
import {
  isLocalServerHostAuthenticated,
  localServerError,
} from "@/server/http/localServerHttp";
import {
  getLocalServerRuntime,
  type LocalServerRuntime,
} from "@/server/runtime/localServerRuntime";

export type LocalServerHostAccess =
  | { ok: true; runtime: LocalServerRuntime }
  | { ok: false; response: NextResponse };

export function getLocalServerHostAccess(
  request: NextRequest,
): LocalServerHostAccess {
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

  if (!isLocalServerHostAuthenticated(request, runtime.config.dataDirectory)) {
    return {
      ok: false,
      response: localServerError(
        "unauthorized",
        "Требуется активная сессия организатора.",
        401,
      ),
    };
  }

  return { ok: true, runtime };
}
