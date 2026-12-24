import { isIP } from "node:net";
import { type NextRequest, NextResponse } from "next/server";
import {
  createLocalRedisCommandClientFromEnv,
  LocalRedisError,
} from "@/lib/localRedisCommandClient";
import {
  TOURNAMENT_TV_STREAM_TTL_SECONDS,
  type TournamentTvRepository,
} from "@/lib/tournamentTvRepository";
import {
  createTournamentTvRateLimitBucketHash,
  hashTournamentTvCapabilityToken,
  type TournamentTvRateLimitScope,
} from "@/lib/tournamentTvSecurity";
import { shouldUseUpstashTournamentTvRepository } from "@/lib/tournamentTvStorage";
import { UpstashRedisError } from "@/lib/upstashRedisRestClient";
import {
  createUpstashTournamentTvRepositoryFromEnv,
  resolveTournamentTvRedisKeyPrefix,
  UpstashTournamentTvRepository,
} from "@/lib/upstashTournamentTvRepository";

const STREAM_ID_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
const CAPABILITY_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const TOURNAMENT_TV_MAX_BODY_BYTES = 256 * 1024;
export const TOURNAMENT_TV_CREATE_RATE_LIMIT = 5;
export const TOURNAMENT_TV_CLAIM_RATE_LIMIT = 20;
export const TOURNAMENT_TV_REMOTE_CLAIM_RATE_LIMIT = 20;
export const TOURNAMENT_TV_REMOTE_HEARTBEAT_RATE_LIMIT = 30;
export const TOURNAMENT_TV_REMOTE_COMMAND_RATE_LIMIT = 60;
export const TOURNAMENT_TV_REMOTE_COMMAND_ACK_RATE_LIMIT = 60;
export const TOURNAMENT_TV_REMOTE_COMMAND_STATUS_READ_RATE_LIMIT = 120;
export const TOURNAMENT_TV_REMOTE_COMMAND_QUEUE_READ_RATE_LIMIT = 120;
export const TOURNAMENT_TV_VIEWER_READ_RATE_LIMIT = 100;
export const TOURNAMENT_TV_SNAPSHOT_PUBLISH_RATE_LIMIT = 100;
export const TOURNAMENT_TV_PUBLISHER_HEARTBEAT_RATE_LIMIT = 30;
export const TOURNAMENT_TV_HEARTBEAT_TIMEOUT_MS = 60_000;
export const TOURNAMENT_TV_PUBLISHER_LEASE_HEADER =
  "x-tournament-tv-publisher-lease";

export type TournamentTvCapabilityKind = "owner" | "viewer" | "remote";

export function isValidTournamentTvStreamId(value: string): boolean {
  return STREAM_ID_PATTERN.test(value);
}

export function isValidTournamentTvCapabilityToken(
  value: unknown,
): value is string {
  return typeof value === "string" && CAPABILITY_TOKEN_PATTERN.test(value);
}

export function hashTournamentTvToken(value: unknown): string | null {
  if (!isValidTournamentTvCapabilityToken(value)) return null;

  try {
    return hashTournamentTvCapabilityToken(value);
  } catch {
    return null;
  }
}

export function tournamentTvCookieName(
  kind: TournamentTvCapabilityKind,
  streamId: string,
): string {
  return `tv_${kind}_${streamId}`;
}

export function tournamentTvCookiePath(streamId: string): string {
  return `/api/tournament-tv/streams/${streamId}`;
}

function addNoStoreHeaders<T extends NextResponse>(response: T): T {
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export function tournamentTvJson(
  value: unknown,
  status = 200,
  headers?: HeadersInit,
): NextResponse {
  const response = NextResponse.json(value, { status, headers });
  return addNoStoreHeaders(response);
}

export function tournamentTvEmpty(status = 204): NextResponse {
  return addNoStoreHeaders(new NextResponse(null, { status }));
}

export function tournamentTvError(
  code: string,
  message: string,
  status: number,
  headers?: HeadersInit,
): NextResponse {
  return tournamentTvJson({ error: code, message }, status, headers);
}

export function requestHasSameOrigin(request: NextRequest): boolean {
  const originHeader = request.headers.get("origin");
  const hostHeader = request.headers.get("host")?.trim();
  if (!originHeader || !hostHeader) return false;

  try {
    const forwardedProtocol = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    const protocol = forwardedProtocol
      ? forwardedProtocol
      : new URL(request.url).protocol.replace(/:$/, "");

    if (protocol !== "http" && protocol !== "https") return false;

    // Next.js may build request.url using its internal server hostname
    // (for example localhost) even when the browser accessed the LAN IP.
    // The Host header is the externally addressed host for this request.
    const requestOrigin = new URL(`${protocol}://${hostHeader}`);
    if (
      requestOrigin.username ||
      requestOrigin.password ||
      requestOrigin.pathname !== "/" ||
      requestOrigin.search ||
      requestOrigin.hash
    ) {
      return false;
    }

    const origin = new URL(originHeader);
    if (
      (origin.protocol !== "http:" && origin.protocol !== "https:") ||
      origin.username ||
      origin.password ||
      origin.pathname !== "/" ||
      origin.search ||
      origin.hash
    ) {
      return false;
    }

    return origin.origin === requestOrigin.origin;
  } catch {
    return false;
  }
}

export function readTournamentTvCookie(
  request: NextRequest,
  kind: TournamentTvCapabilityKind,
  streamId: string,
): string | null {
  return (
    request.cookies.get(tournamentTvCookieName(kind, streamId))?.value ?? null
  );
}

export function readPublisherLeaseHash(request: NextRequest): string | null {
  const token = request.headers.get(TOURNAMENT_TV_PUBLISHER_LEASE_HEADER);
  return hashTournamentTvToken(token);
}

function isSecureTournamentTvRequest(request: NextRequest): boolean {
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

export function setTournamentTvCookie(
  request: NextRequest,
  response: NextResponse,
  kind: TournamentTvCapabilityKind,
  streamId: string,
  token: string,
): void {
  response.cookies.set(tournamentTvCookieName(kind, streamId), token, {
    httpOnly: true,
    secure: isSecureTournamentTvRequest(request),
    sameSite: "strict",
    path: tournamentTvCookiePath(streamId),
    maxAge: TOURNAMENT_TV_STREAM_TTL_SECONDS,
  });
}

export function clearTournamentTvCookie(
  request: NextRequest,
  response: NextResponse,
  kind: TournamentTvCapabilityKind,
  streamId: string,
): void {
  response.cookies.set(tournamentTvCookieName(kind, streamId), "", {
    httpOnly: true,
    secure: isSecureTournamentTvRequest(request),
    sameSite: "strict",
    path: tournamentTvCookiePath(streamId),
    maxAge: 0,
    expires: new Date(0),
  });
}

export function clearTournamentTvCookies(
  request: NextRequest,
  response: NextResponse,
  streamId: string,
): void {
  clearTournamentTvCookie(request, response, "owner", streamId);
  clearTournamentTvCookie(request, response, "viewer", streamId);
  clearTournamentTvCookie(request, response, "remote", streamId);
}

export type ReadJsonBodyResult =
  | { ok: true; value: unknown }
  | { ok: false; response: NextResponse };

export async function readTournamentTvJsonBody(
  request: NextRequest,
  maxBytes = TOURNAMENT_TV_MAX_BODY_BYTES,
): Promise<ReadJsonBodyResult> {
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();

  if (contentType !== "application/json") {
    return {
      ok: false,
      response: tournamentTvError(
        "unsupported_media_type",
        "Ожидается запрос с Content-Type: application/json.",
        415,
      ),
    };
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const declaredLength = Number(contentLength);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return {
        ok: false,
        response: tournamentTvError(
          "payload_too_large",
          "Размер тела запроса превышает допустимый предел.",
          413,
        ),
      };
    }
  }

  if (!request.body) {
    return {
      ok: false,
      response: tournamentTvError(
        "invalid_json",
        "Тело запроса должно содержать JSON.",
        400,
      ),
    };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;

      if (totalBytes > maxBytes) {
        await reader.cancel();
        return {
          ok: false,
          response: tournamentTvError(
            "payload_too_large",
            "Размер тела запроса превышает допустимый предел.",
            413,
          ),
        };
      }

      chunks.push(value);
    }
  } catch {
    return {
      ok: false,
      response: tournamentTvError(
        "invalid_json",
        "Не удалось прочитать тело запроса.",
        400,
      ),
    };
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { ok: true, value: JSON.parse(source) as unknown };
  } catch {
    return {
      ok: false,
      response: tournamentTvError(
        "invalid_json",
        "Тело запроса содержит некорректный JSON.",
        400,
      ),
    };
  }
}

export function resolveTournamentTvRateLimitIdentity(
  request: NextRequest,
): string {
  // Vercel overwrites these headers with the public client IP. Prefer
  // x-vercel-forwarded-for when an additional proxy may be in front of Vercel.
  const vercelIp = process.env.VERCEL
    ? request.headers.get("x-vercel-forwarded-for")?.trim()
    : null;

  let identity = vercelIp && isIP(vercelIp) ? vercelIp : "unknown";

  if (identity === "unknown" && !process.env.VERCEL) {
    // Self-hosted deployments must explicitly state how many trusted proxies
    // append to X-Forwarded-For. Never trust X-Real-IP or X-Forwarded-For by
    // default: both headers can otherwise be supplied by the caller.
    const trustedProxyHops = Number.parseInt(
      process.env.TOURNAMENT_TV_TRUSTED_PROXY_HOPS ?? "0",
      10,
    );
    const forwardedChain = request.headers
      .get("x-forwarded-for")
      ?.split(",")
      .map((address) => address.trim());

    if (
      Number.isSafeInteger(trustedProxyHops) &&
      trustedProxyHops > 0 &&
      trustedProxyHops <= 10 &&
      forwardedChain
    ) {
      const clientIndex = forwardedChain.length - trustedProxyHops;
      const candidate = forwardedChain[clientIndex];
      if (candidate && isIP(candidate)) identity = candidate;
    }
  }

  return identity;
}

export async function isTournamentTvRateLimitAllowed(
  request: NextRequest,
  repository: TournamentTvRepository,
  scope: TournamentTvRateLimitScope,
  limit: number,
): Promise<boolean> {
  const identity = resolveTournamentTvRateLimitIdentity(request);
  const bucketHash = createTournamentTvRateLimitBucketHash(scope, identity);

  return repository.consumeRateLimit(bucketHash, limit);
}

export function getTournamentTvOwnerTokenHash(
  request: NextRequest,
  streamId: string,
): string | null {
  return hashTournamentTvToken(
    readTournamentTvCookie(request, "owner", streamId),
  );
}

export function getTournamentTvViewerTokenHash(
  request: NextRequest,
  streamId: string,
): string | null {
  return hashTournamentTvToken(
    readTournamentTvCookie(request, "viewer", streamId),
  );
}

export function getTournamentTvRemoteTokenHash(
  request: NextRequest,
  streamId: string,
): string | null {
  return hashTournamentTvToken(
    readTournamentTvCookie(request, "remote", streamId),
  );
}

export function remoteControlBusyResponse(): NextResponse {
  return tournamentTvError(
    "remote_control_busy",
    "С другого устройства уже управляют этим турниром.",
    423,
    { "Retry-After": "45" },
  );
}

export function publisherLeaseBusyResponse(): NextResponse {
  return tournamentTvError(
    "publisher_lease_busy",
    "Трансляцией управляет другая вкладка. Повторите запрос после освобождения аренды.",
    423,
    { "Retry-After": "45" },
  );
}

export function logTournamentTvRouteError(
  operation: string,
  error: unknown,
): void {
  const details: {
    operation: string;
    errorType: string;
    message?: string;
    statusCode?: number | null;
  } = {
    operation,
    errorType: "unknown",
  };

  if (error instanceof UpstashRedisError) {
    details.errorType = "upstash_redis";
    details.message = error.message;
    details.statusCode = error.statusCode;
  } else if (error instanceof LocalRedisError) {
    details.errorType = "local_redis";
    details.message = error.message;
  } else if (error instanceof Error) {
    details.errorType = error.name || "Error";
    if (error.name === "TournamentTvRepositoryError") {
      details.message = error.message;
    }
  }

  console.error("[tournament-tv] API operation failed", details);
}

export function getTournamentTvRepository(): TournamentTvRepository {
  if (shouldUseUpstashTournamentTvRepository()) {
    return createUpstashTournamentTvRepositoryFromEnv();
  }

  return new UpstashTournamentTvRepository(
    createLocalRedisCommandClientFromEnv(),
    resolveTournamentTvRedisKeyPrefix(),
  );
}

export function repositoryUnavailableResponse(): NextResponse {
  return tournamentTvError(
    "service_unavailable",
    "Сервис ТВ-трансляции временно недоступен.",
    503,
    { "Retry-After": "5" },
  );
}

export function rateLimitExceededResponse(): NextResponse {
  return tournamentTvError(
    "rate_limited",
    "Слишком много запросов. Повторите попытку позже.",
    429,
    { "Retry-After": "60" },
  );
}

export function invalidStreamIdResponse(): NextResponse {
  return tournamentTvError("stream_not_found", "Трансляция не найдена.", 404);
}

export function invalidOriginResponse(): NextResponse {
  return tournamentTvError(
    "invalid_origin",
    "Запрос отклонён: Origin не совпадает с адресом приложения.",
    403,
  );
}

export function unauthorizedResponse(): NextResponse {
  return tournamentTvError(
    "unauthorized",
    "Недостаточно прав для выполнения операции.",
    401,
  );
}

export function unavailableStreamResponse(): NextResponse {
  return tournamentTvError(
    "stream_unavailable",
    "Трансляция остановлена или срок её действия истёк.",
    410,
  );
}

export function invalidPublisherLeaseResponse(): NextResponse {
  return tournamentTvError(
    "publisher_lease_lost",
    "Аренда управления трансляцией потеряна. Запросите управление повторно.",
    423,
  );
}
