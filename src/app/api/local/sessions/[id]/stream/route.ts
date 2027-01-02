import type { NextRequest } from "next/server";
import { getLocalServerHostAccess } from "@/server/http/localServerApiAccess";
import { isLocalServerSessionId } from "@/server/http/localServerContracts";
import { localServerError } from "@/server/http/localServerHttp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const LOCAL_HOST_SESSION_STREAM_HEARTBEAT_MS = 15_000;

type RouteContext = {
  params: Promise<{ id: string }>;
};

function formatEvent(event: string, data: unknown, revision?: number): string {
  const id = revision === undefined ? "" : `id: ${revision}\n`;
  return `${id}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function GET(request: NextRequest, context: RouteContext) {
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
    const current = await access.runtime.repository.get(id);
    if (!current) {
      return localServerError("session_not_found", "Турнир не найден.", 404);
    }
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось открыть поток обновлений турнира.",
      503,
    );
  }

  let stopStream = () => {};
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let checkingAccess = false;
      let lastRevision = -1;
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
      let unsubscribe = () => {};
      let publishQueue = Promise.resolve();

      const close = () => {
        if (closed) return;
        closed = true;
        if (heartbeatTimer !== null) clearInterval(heartbeatTimer);
        unsubscribe();
        request.signal.removeEventListener("abort", onAbort);
        try {
          controller.close();
        } catch {
          // The consumer may already have cancelled the stream.
        }
      };

      const send = (event: string, data: unknown, revision?: number) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(formatEvent(event, data, revision)),
          );
        } catch {
          close();
        }
      };

      const sendLatestRevision = () => {
        publishQueue = publishQueue
          .then(async () => {
            if (closed) return;

            const latest = await access.runtime.repository.get(id);
            if (!latest) {
              send("session-ended", { reason: "not_found" });
              close();
              return;
            }

            if (latest.revision <= lastRevision) return;

            lastRevision = latest.revision;
            send(
              "revision",
              { sessionId: id, revision: latest.revision },
              latest.revision,
            );
          })
          .catch(() => {
            send("stream-error", { error: "local_storage_unavailable" });
            close();
          });
      };

      const onAbort = () => close();
      stopStream = close;

      unsubscribe = access.runtime.revisionPublisher.subscribe(
        (notification) => {
          if (
            notification.sessionId === id &&
            notification.revision > lastRevision
          ) {
            sendLatestRevision();
          }
        },
      );

      const checkHostAccess = () => {
        if (closed || checkingAccess) return;
        checkingAccess = true;
        try {
          const refreshed = getLocalServerHostAccess(request);
          if (!refreshed.ok) {
            if (
              refreshed.response.status === 401 ||
              refreshed.response.status === 404
            ) {
              send("access-revoked", { status: refreshed.response.status });
              close();
              return;
            }

            send("stream-error", { status: refreshed.response.status });
            return;
          }

          send("heartbeat", { serverNow: Date.now() });
        } finally {
          checkingAccess = false;
        }
      };

      request.signal.addEventListener("abort", onAbort, { once: true });
      if (request.signal.aborted) {
        close();
        return;
      }

      heartbeatTimer = setInterval(
        checkHostAccess,
        LOCAL_HOST_SESSION_STREAM_HEARTBEAT_MS,
      );

      // Subscribe before reading the initial revision so a command committed
      // during stream startup cannot be missed.
      sendLatestRevision();
    },
    cancel() {
      stopStream();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Cache-Control": "private, no-store, no-transform",
      Connection: "keep-alive",
      "Content-Type": "text/event-stream; charset=utf-8",
      "Referrer-Policy": "no-referrer",
      "X-Accel-Buffering": "no",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
