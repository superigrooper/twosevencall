import type { NextRequest } from "next/server";
import {
  localServerError,
  localServerJson,
  readLocalServerBearerToken,
  requestHasLocalServerSameOrigin,
  setLocalServerHostSessionCookie,
} from "@/server/http/localServerHttp";
import { getLocalServerRuntime } from "@/server/runtime/localServerRuntime";
import {
  getConfiguredLocalServerBootstrapToken,
  LOCAL_SERVER_HOST_SESSION_TTL_SECONDS,
  verifyLocalServerBootstrapToken,
} from "@/server/security/localServerHostSession";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!requestHasLocalServerSameOrigin(request)) {
    return localServerError(
      "invalid_origin",
      "Запрос должен поступить с того же адреса локального сервера.",
      403,
    );
  }

  const configuredToken = getConfiguredLocalServerBootstrapToken();
  if (!configuredToken) {
    return localServerError(
      "bootstrap_not_configured",
      "Для локального сервера не задан bootstrap-секрет.",
      503,
    );
  }

  if (
    !verifyLocalServerBootstrapToken(
      readLocalServerBearerToken(request),
      configuredToken,
    )
  ) {
    return localServerError("unauthorized", "Bootstrap-секрет неверен.", 401);
  }

  try {
    const localRuntime = getLocalServerRuntime();
    if (!localRuntime) {
      return localServerError(
        "local_profile_disabled",
        "Локальный профиль не включён.",
        404,
      );
    }

    const response = localServerJson({
      authenticated: true,
      role: "host",
      expiresInSeconds: LOCAL_SERVER_HOST_SESSION_TTL_SECONDS,
    });
    setLocalServerHostSessionCookie(
      request,
      response,
      localRuntime.config.dataDirectory,
    );
    return response;
  } catch {
    return localServerError(
      "local_server_unavailable",
      "Не удалось открыть локальное хранилище.",
      503,
    );
  }
}
