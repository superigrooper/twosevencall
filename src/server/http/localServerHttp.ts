import { type NextRequest, NextResponse } from "next/server";
import {
  createLocalServerHostSessionCookie,
  LOCAL_SERVER_HOST_SESSION_COOKIE,
  LOCAL_SERVER_HOST_SESSION_TTL_SECONDS,
  verifyLocalServerHostSessionCookie,
} from "@/server/security/localServerHostSession";

export const LOCAL_SERVER_DEVICE_SESSION_COOKIE = "twosevencall_local_device";
export const LOCAL_SERVER_DEVICE_SESSION_TTL_SECONDS = 24 * 60 * 60;

export function localServerJson(
  value: unknown,
  status = 200,
  headers?: HeadersInit,
): NextResponse {
  const response = NextResponse.json(value, { status, headers });
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export function localServerError(
  code: string,
  message: string,
  status: number,
): NextResponse {
  return localServerJson({ error: code, message }, status);
}

export function requestHasLocalServerSameOrigin(request: NextRequest): boolean {
  const originHeader = request.headers.get("origin");
  const hostHeader = request.headers.get("host")?.trim();
  if (!originHeader || !hostHeader) return false;

  try {
    const forwardedProtocol = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    const protocol =
      forwardedProtocol ||
      new URL(request.url).protocol.replace(/:$/, "").toLowerCase();

    if (protocol !== "http" && protocol !== "https") return false;

    const requestOrigin = new URL(`${protocol}://${hostHeader}`);
    const origin = new URL(originHeader);

    if (
      requestOrigin.username ||
      requestOrigin.password ||
      requestOrigin.pathname !== "/" ||
      requestOrigin.search ||
      requestOrigin.hash ||
      origin.username ||
      origin.password ||
      origin.pathname !== "/" ||
      origin.search ||
      origin.hash ||
      (origin.protocol !== "http:" && origin.protocol !== "https:")
    ) {
      return false;
    }

    return origin.origin === requestOrigin.origin;
  } catch {
    return false;
  }
}

export function readLocalServerBearerToken(
  request: NextRequest,
): string | null {
  const authorization = request.headers.get("authorization")?.trim();
  if (!authorization) return null;

  const parts = authorization.split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") {
    return null;
  }

  return parts[1] || null;
}

export function isSecureLocalServerRequest(request: NextRequest): boolean {
  const forwardedProtocol = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const protocol =
    forwardedProtocol ||
    new URL(request.url).protocol.replace(/:$/, "").toLowerCase();

  return protocol === "https";
}

export function setLocalServerHostSessionCookie(
  request: NextRequest,
  response: NextResponse,
  dataDirectory: string,
): void {
  const value = createLocalServerHostSessionCookie(dataDirectory);
  response.cookies.set(LOCAL_SERVER_HOST_SESSION_COOKIE, value, {
    httpOnly: true,
    secure: isSecureLocalServerRequest(request),
    sameSite: "strict",
    path: "/api/local",
    maxAge: LOCAL_SERVER_HOST_SESSION_TTL_SECONDS,
  });
}

export function clearLocalServerHostSessionCookie(
  request: NextRequest,
  response: NextResponse,
): void {
  response.cookies.set(LOCAL_SERVER_HOST_SESSION_COOKIE, "", {
    httpOnly: true,
    secure: isSecureLocalServerRequest(request),
    sameSite: "strict",
    path: "/api/local",
    maxAge: 0,
  });
}


export function setLocalServerDeviceSessionCookie(
  request: NextRequest,
  response: NextResponse,
  deviceId: string,
  value: string,
): void {
  response.cookies.set(LOCAL_SERVER_DEVICE_SESSION_COOKIE, value, {
    httpOnly: true,
    secure: isSecureLocalServerRequest(request),
    sameSite: "strict",
    path: `/api/local/devices/${deviceId}`,
    maxAge: LOCAL_SERVER_DEVICE_SESSION_TTL_SECONDS,
  });
}

export function clearLocalServerDeviceSessionCookie(
  request: NextRequest,
  response: NextResponse,
  deviceId: string,
): void {
  response.cookies.set(LOCAL_SERVER_DEVICE_SESSION_COOKIE, "", {
    httpOnly: true,
    secure: isSecureLocalServerRequest(request),
    sameSite: "strict",
    path: `/api/local/devices/${deviceId}`,
    maxAge: 0,
  });
}

export function isLocalServerHostAuthenticated(
  request: NextRequest,
  dataDirectory: string,
): boolean {
  const cookieValue =
    request.cookies.get(LOCAL_SERVER_HOST_SESSION_COOKIE)?.value ?? null;

  return verifyLocalServerHostSessionCookie(cookieValue, dataDirectory);
}

export type LocalServerJsonBodyResult =
  { ok: true; value: unknown } | { ok: false; response: NextResponse };

export async function readLocalServerJsonBody(
  request: NextRequest,
  maxBytes: number,
): Promise<LocalServerJsonBodyResult> {
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();

  if (contentType !== "application/json") {
    return {
      ok: false,
      response: localServerError(
        "unsupported_media_type",
        "Ожидается запрос с Content-Type: application/json.",
        415,
      ),
    };
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (
      !/^\d+$/.test(contentLength) ||
      !Number.isSafeInteger(Number(contentLength))
    ) {
      return {
        ok: false,
        response: localServerError(
          "invalid_content_length",
          "Размер запроса указан неверно.",
          400,
        ),
      };
    }

    if (Number(contentLength) > maxBytes) {
      return {
        ok: false,
        response: localServerError(
          "request_too_large",
          "Размер запроса превышает допустимый предел.",
          413,
        ),
      };
    }
  }

  const reader = request.body?.getReader();
  if (!reader) {
    return {
      ok: false,
      response: localServerError(
        "invalid_json",
        "Тело запроса не должно быть пустым.",
        400,
      ),
    };
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;

      totalBytes += result.value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return {
          ok: false,
          response: localServerError(
            "request_too_large",
            "Размер запроса превышает допустимый предел.",
            413,
          ),
        };
      }

      chunks.push(result.value);
    }

    const serialized = new TextDecoder("utf-8", { fatal: true }).decode(
      Buffer.concat(chunks),
    );
    if (!serialized.trim()) {
      return {
        ok: false,
        response: localServerError(
          "invalid_json",
          "Тело запроса не должно быть пустым.",
          400,
        ),
      };
    }

    try {
      return { ok: true, value: JSON.parse(serialized) as unknown };
    } catch {
      return {
        ok: false,
        response: localServerError(
          "invalid_json",
          "Тело запроса содержит некорректный JSON.",
          400,
        ),
      };
    }
  } catch {
    return {
      ok: false,
      response: localServerError(
        "invalid_json",
        "Не удалось прочитать тело запроса.",
        400,
      ),
    };
  } finally {
    reader.releaseLock();
  }
}
