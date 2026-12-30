import type { NextRequest } from "next/server";
import { projectTournamentTvSnapshot } from "@/lib/tournamentTvSnapshot";
import { getLocalServerDeviceAccess } from "@/server/http/localServerDeviceAccess";
import { localServerError } from "@/server/http/localServerHttp";
import type { VersionedTournamentSession } from "@/server/ports/tournamentSessionRepository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const LOCAL_DEVICE_STREAM_HEARTBEAT_MS = 15_000;

type RouteContext = {
  params: Promise<{ deviceId: string }>;
};

function formatEvent(
  event: string,
  data: unknown,
  revision?: number,
): string {
  const id = revision === undefined ? "" : `id: ${revision}\n`;
  return `${id}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { deviceId } = await context.params;
  const access = await getLocalServerDeviceAccess(request, deviceId);
  if (!access.ok) return access.response;

  let initialSession: VersionedTournamentSession | null;
  try {
    initialSession = await access.runtime.repository.get(
      access.device.sessionId,
    );
  } catch {
    return localServerError(
      "local_storage_unavailable",
      "Не удалось прочитать турнир для трансляции.",
      503,
    );
  }

  if (!initialSession) {
    return localServerError("session_not_found", "Турнир не найден.", 404);
  }

  if (initialSession.session.status !== "running") {
    return localServerError(
      "session_not_running",
      "Трансляция доступна только во время запущенного турнира.",
      409,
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

      const sendLatestSnapshot = () => {
        publishQueue = publishQueue
          .then(async () => {
            if (closed) return;

            const current = await access.runtime.repository.get(
              access.device.sessionId,
            );
            if (!current) {
              send("session-ended", { reason: "not_found" });
              close();
              return;
            }

            if (current.session.status !== "running") {
              send("session-ended", { revision: current.revision });
              close();
              return;
            }

            if (current.revision <= lastRevision) return;

            const snapshot = projectTournamentTvSnapshot(
              current.session,
              Date.now(),
            );
            if (!snapshot) {
              send("session-ended", { revision: current.revision });
              close();
              return;
            }

            lastRevision = current.revision;
            send(
              "snapshot",
              { revision: current.revision, snapshot },
              current.revision,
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
          if (notification.sessionId === access.device.sessionId) {
            sendLatestSnapshot();
          }
        },
      );

      const checkDeviceAccess = async () => {
        if (closed || checkingAccess) return;
        checkingAccess = true;
        try {
          const refreshed = await getLocalServerDeviceAccess(
            request,
            deviceId,
          );
          if (!refreshed.ok) {
            const event =
              refreshed.response.status === 401 ||
              refreshed.response.status === 404
                ? "access-revoked"
                : "stream-error";
            send(event, { status: refreshed.response.status });
            close();
            return;
          }

          if (!closed) {
            controller.enqueue(encoder.encode(": keep-alive\n\n"));
          }
        } catch {
          send("stream-error", { error: "device_access_check_failed" });
          close();
        } finally {
          checkingAccess = false;
        }
      };

      request.signal.addEventListener("abort", onAbort, { once: true });
      if (request.signal.aborted) {
        close();
        return;
      }

      heartbeatTimer = setInterval(() => {
        void checkDeviceAccess();
      }, LOCAL_DEVICE_STREAM_HEARTBEAT_MS);

      sendLatestSnapshot();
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
