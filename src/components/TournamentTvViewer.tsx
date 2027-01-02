"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import LanguageSelector from "@/components/LanguageSelector";
import { ThemeSelector } from "@/components/ThemeSelector";
import { useLanguage } from "@/i18n/LanguageProvider";
import type { AppLanguage } from "@/i18n/translations";
import {
  createLocalServerDevicePairingRequest,
  LocalServerApiError,
  waitForLocalServerDevicePairingApproval,
} from "@/lib/localServerClient";
import type { TournamentTvServerSnapshot } from "@/lib/tournamentTvRepository";
import { tournamentTvSnapshotPayloadSchema } from "@/lib/tournamentTvSnapshot";
import {
  deleteTournamentTvViewerSnapshot,
  readTournamentTvViewerSnapshot,
  writeTournamentTvViewerSnapshot,
} from "@/lib/tournamentTvViewerCache";

type ViewerStatus = "loading" | "active" | "invalid" | "unavailable";

interface ViewerResponse {
  snapshot: TournamentTvServerSnapshot;
  serverNow: number;
  lastHeartbeatAt: number;
  connectionStatus: "online" | "offline";
}

function formatNumberWithLocale(value: number, language: AppLanguage): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 0,
  }).format(value);
}

function formatRatioWithLocale(value: number, language: AppLanguage): string {
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 1,
  }).format(value);
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remaining = safe % 60;
  const minuteText = String(minutes).padStart(2, "0");
  const secondText = String(remaining).padStart(2, "0");

  return hours > 0
    ? `${hours}:${minuteText}:${secondText}`
    : `${minuteText}:${secondText}`;
}

function formatLastHeartbeat(timestamp: number, language: AppLanguage): string {
  return new Intl.DateTimeFormat(language === "en" ? "en-US" : "ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(timestamp);
}

async function parseResponse(
  response: Response,
): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null) {
      return body as Record<string, unknown>;
    }
  } catch {
    // Network proxies may return a non-JSON response.
  }
  return {};
}

const localDeviceIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default function TournamentTvViewer({
  streamId,
  localMode = false,
  deviceId = "",
}: {
  streamId: string;
  localMode?: boolean;
  deviceId?: string;
}) {
  const { t, language } = useLanguage();
  const formatNumber = (value: number) =>
    formatNumberWithLocale(value, language);
  const formatRatio = (value: number) => formatRatioWithLocale(value, language);
  const [status, setStatus] = useState<ViewerStatus>("loading");
  const [pairingConfirmationCode, setPairingConfirmationCode] = useState<
    string | null
  >(null);
  const [snapshot, setSnapshot] = useState<TournamentTvServerSnapshot | null>(
    null,
  );
  const [heartbeatStatus, setHeartbeatStatus] = useState<
    "online" | "offline" | null
  >(null);
  const [serverReachable, setServerReachable] = useState(true);
  const [serverOffset, setServerOffset] = useState(0);
  const [lastHeartbeatAt, setLastHeartbeatAt] = useState<number | null>(null);
  const [lastSnapshotReceivedAt, setLastSnapshotReceivedAt] = useState<
    number | null
  >(null);
  const [isCachedSnapshot, setIsCachedSnapshot] = useState(false);
  const [now, setNow] = useState(0);
  const [fullscreenAvailable, setFullscreenAvailable] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const viewerRef = useRef<HTMLElement | null>(null);
  const pollingRef = useRef(false);
  const terminalRef = useRef(false);

  const updateSnapshot = (result: ViewerResponse) => {
    const receivedAt = Date.now();
    const nextServerOffset = result.serverNow - receivedAt;
    setSnapshot(result.snapshot);
    setServerOffset(nextServerOffset);
    setHeartbeatStatus(result.connectionStatus);
    setServerReachable(true);
    setLastHeartbeatAt(result.lastHeartbeatAt);
    setLastSnapshotReceivedAt(receivedAt);
    setIsCachedSnapshot(false);
    setStatus("active");
    if (!localMode) {
      void writeTournamentTvViewerSnapshot({
        schemaVersion: 1,
        streamId,
        savedAt: receivedAt,
        serverOffset: nextServerOffset,
        lastHeartbeatAt: result.lastHeartbeatAt,
        snapshot: result.snapshot,
      });
    }
  };
  const updateSnapshotRef = useRef(updateSnapshot);
  updateSnapshotRef.current = updateSnapshot;

  useEffect(() => {
    setFullscreenAvailable(document.fullscreenEnabled);
    setNow(Date.now());
    const clockInterval = window.setInterval(() => setNow(Date.now()), 1000);
    const syncFullscreenState = () => {
      setIsFullscreen(document.fullscreenElement === viewerRef.current);
    };

    document.addEventListener("fullscreenchange", syncFullscreenState);
    syncFullscreenState();

    return () => {
      window.clearInterval(clockInterval);
      document.removeEventListener("fullscreenchange", syncFullscreenState);
    };
  }, []);

  useEffect(() => {
    if (localMode) {
      let disposed = false;
      let eventSource: EventSource | null = null;
      const pairingAbortController = new AbortController();
      let activeDeviceId = deviceId;
      let accessCheckPending = false;
      terminalRef.current = false;
      pollingRef.current = false;
      setStatus("loading");
      setSnapshot(null);
      setServerReachable(true);
      setHeartbeatStatus(null);
      setIsCachedSnapshot(false);
      setPairingConfirmationCode(null);

      const markInvalid = () => {
        if (disposed) return;
        terminalRef.current = true;
        eventSource?.close();
        setStatus("invalid");
        setSnapshot(null);
        setServerReachable(true);
        setHeartbeatStatus("offline");
        setPairingConfirmationCode(null);
      };

      const markUnavailable = () => {
        if (disposed) return;
        terminalRef.current = true;
        eventSource?.close();
        setStatus("unavailable");
        setSnapshot(null);
        setServerReachable(true);
        setHeartbeatStatus("offline");
        setPairingConfirmationCode(null);
      };

      const updateHeartbeat = () => {
        if (disposed || terminalRef.current) return;
        setServerReachable(true);
        setHeartbeatStatus("online");
        setLastHeartbeatAt(Date.now());
        setStatus((current) => (current === "active" ? current : "loading"));
      };

      const connectStream = (nextDeviceId: string) => {
        if (disposed || terminalRef.current) return;

        eventSource = new EventSource(
          `/api/local/devices/${nextDeviceId}/stream`,
        );

        eventSource.onopen = () => updateHeartbeat();
        eventSource.onerror = () => {
          if (disposed || terminalRef.current) return;
          setServerReachable(false);
          setHeartbeatStatus("offline");

          if (accessCheckPending) return;
          accessCheckPending = true;
          void fetch(`/api/local/devices/${nextDeviceId}`, {
            method: "GET",
            cache: "no-store",
            credentials: "same-origin",
          })
            .then((response) => {
              if (disposed || terminalRef.current) return;
              if (response.status === 401 || response.status === 404) {
                markInvalid();
                return;
              }
              if (response.ok) {
                setServerReachable(false);
              }
            })
            .catch(() => {
              // EventSource will retry automatically when the connection returns.
            })
            .finally(() => {
              accessCheckPending = false;
            });
        };

        eventSource.addEventListener("snapshot", (event) => {
          if (disposed || terminalRef.current) return;

          try {
            const message = event as MessageEvent<string>;
            const envelope: unknown = JSON.parse(message.data);
            if (
              typeof envelope !== "object" ||
              envelope === null ||
              !("snapshot" in envelope)
            ) {
              throw new Error("The local TV snapshot envelope is invalid.");
            }

            const parsedSnapshot = tournamentTvSnapshotPayloadSchema.safeParse(
              envelope.snapshot,
            );
            if (!parsedSnapshot.success) {
              throw new Error("The local TV snapshot payload is invalid.");
            }

            const revisionFromEvent = Number(message.lastEventId);
            const revisionFromPayload =
              "revision" in envelope && typeof envelope.revision === "number"
                ? envelope.revision
                : Number.NaN;
            const revision = Number.isSafeInteger(revisionFromEvent)
              ? revisionFromEvent
              : revisionFromPayload;
            if (!Number.isSafeInteger(revision) || revision < 0) {
              throw new Error("The local TV snapshot revision is invalid.");
            }

            const payload = parsedSnapshot.data;
            const capturedAt = payload.capturedAt;
            const adaptedSnapshot: TournamentTvServerSnapshot = {
              ...payload,
              revision,
              publishedAt: capturedAt,
              serverDeadlineAt: payload.timer.isPaused
                ? null
                : capturedAt + payload.timer.remainingSecondsAtCapture * 1000,
            };

            updateSnapshotRef.current({
              snapshot: adaptedSnapshot,
              serverNow: capturedAt,
              lastHeartbeatAt: Date.now(),
              connectionStatus: "online",
            });
          } catch {
            if (!disposed) {
              setServerReachable(false);
              setHeartbeatStatus("offline");
            }
          }
        });

        eventSource.addEventListener("heartbeat", () => updateHeartbeat());

        eventSource.addEventListener("access-revoked", () => markInvalid());

        eventSource.addEventListener("session-ended", () => markUnavailable());

        eventSource.addEventListener("stream-error", () => {
          if (disposed || terminalRef.current) return;
          setServerReachable(false);
          setHeartbeatStatus("offline");
        });
      };

      const connectLocalDevice = async () => {
        try {
          if (activeDeviceId) {
            if (!localDeviceIdPattern.test(activeDeviceId)) {
              markInvalid();
              return;
            }
          } else {
            let token: string;
            try {
              token = decodeURIComponent(window.location.hash.slice(1));
            } catch {
              markInvalid();
              return;
            }

            if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
              markInvalid();
              return;
            }

            const pairingRequest = await createLocalServerDevicePairingRequest(
              token,
              "viewer",
            );
            if (disposed || terminalRef.current) return;

            const pairingUrl = new URL(window.location.href);
            pairingUrl.hash = "";
            window.history.replaceState(
              window.history.state,
              "",
              `${pairingUrl.pathname}${pairingUrl.search}`,
            );
            setPairingConfirmationCode(pairingRequest.confirmationCode);

            const approvedDevice =
              await waitForLocalServerDevicePairingApproval(
                pairingRequest,
                pairingAbortController.signal,
              );
            if (disposed || terminalRef.current) return;

            activeDeviceId = approvedDevice.deviceId;
            setPairingConfirmationCode(null);

            const nextUrl = new URL(window.location.href);
            nextUrl.searchParams.set("mode", "local");
            nextUrl.searchParams.set("deviceId", activeDeviceId);
            nextUrl.hash = "";
            window.history.replaceState(
              window.history.state,
              "",
              `${nextUrl.pathname}${nextUrl.search}`,
            );
          }

          if (!disposed && !terminalRef.current) {
            connectStream(activeDeviceId);
          }
        } catch (error) {
          if (disposed) return;
          if (pairingAbortController.signal.aborted) return;
          if (error instanceof LocalServerApiError) {
            if (error.status === 410 && error.code === "pairing_rejected") {
              markInvalid();
            } else if (error.status === 410) {
              markUnavailable();
            } else if (
              error.status === 400 ||
              error.status === 401 ||
              error.status === 403
            ) {
              markInvalid();
            } else {
              setServerReachable(false);
              setHeartbeatStatus("offline");
            }
            return;
          }

          setServerReachable(false);
          setHeartbeatStatus("offline");
        }
      };

      void connectLocalDevice();

      return () => {
        disposed = true;
        pairingAbortController.abort();
        eventSource?.close();
      };
    }

    if (!streamId || !/^[A-Za-z0-9_-]{16,64}$/.test(streamId)) {
      setStatus("invalid");
      terminalRef.current = true;
      return;
    }

    let disposed = false;
    let pollInterval: number | null = null;
    let pendingViewerToken: string | null = null;
    let viewerClaimed = false;
    let liveSnapshotApplied = false;
    terminalRef.current = false;
    pollingRef.current = false;
    setStatus("loading");
    setSnapshot(null);
    setServerReachable(true);
    setIsCachedSnapshot(false);

    const restoreCachedSnapshot = async () => {
      const cached = await readTournamentTvViewerSnapshot(streamId);
      if (disposed || terminalRef.current || liveSnapshotApplied || !cached) {
        return;
      }

      setSnapshot(cached.snapshot);
      setServerOffset(cached.serverOffset);
      setHeartbeatStatus("offline");
      setServerReachable(false);
      setLastHeartbeatAt(cached.lastHeartbeatAt);
      setLastSnapshotReceivedAt(cached.savedAt);
      setIsCachedSnapshot(true);
      setStatus("active");
    };

    void restoreCachedSnapshot();

    const clearCachedSnapshot = () => {
      void deleteTournamentTvViewerSnapshot(streamId);
    };

    const claimViewerAccess = async (): Promise<
      "claimed" | "invalid" | "unavailable" | "offline" | "disposed"
    > => {
      if (!pendingViewerToken) return "invalid";

      const claimResponse = await fetch(
        `/api/tournament-tv/streams/${streamId}/claim`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ viewerToken: pendingViewerToken }),
          cache: "no-store",
          credentials: "same-origin",
        },
      );

      if (disposed) return "disposed";
      if (claimResponse.status === 401 || claimResponse.status === 400) {
        return "invalid";
      }
      if (claimResponse.status === 410) return "unavailable";
      if (!claimResponse.ok) return "offline";

      viewerClaimed = true;
      return "claimed";
    };

    const loadSnapshot = async () => {
      if (disposed || terminalRef.current || pollingRef.current) return;
      pollingRef.current = true;

      try {
        if (pendingViewerToken && !viewerClaimed) {
          const claimStatus = await claimViewerAccess();
          if (claimStatus === "disposed") return;
          if (claimStatus === "invalid") {
            terminalRef.current = true;
            clearCachedSnapshot();
            setStatus("invalid");
            setSnapshot(null);
            return;
          }
          if (claimStatus === "unavailable") {
            terminalRef.current = true;
            clearCachedSnapshot();
            setStatus("unavailable");
            setSnapshot(null);
            return;
          }
          if (claimStatus === "offline") {
            setServerReachable(false);
            return;
          }
        }

        let response = await fetch(`/api/tournament-tv/streams/${streamId}`, {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
        });

        if (disposed) return;

        // A successful claim sets the HttpOnly cookie in the response. Some
        // browsers/dev-server effect replays can still race the first GET
        // against cookie availability. Re-claim once before treating a 401 as
        // an invalid link; keep the fragment until the first snapshot succeeds.
        if (response.status === 401 && pendingViewerToken && viewerClaimed) {
          viewerClaimed = false;
          const retryClaimStatus = await claimViewerAccess();
          if (retryClaimStatus === "disposed") return;
          if (retryClaimStatus === "invalid") {
            terminalRef.current = true;
            clearCachedSnapshot();
            setStatus("invalid");
            setSnapshot(null);
            return;
          }
          if (retryClaimStatus === "unavailable") {
            terminalRef.current = true;
            clearCachedSnapshot();
            setStatus("unavailable");
            setSnapshot(null);
            return;
          }
          if (retryClaimStatus === "offline") {
            setServerReachable(false);
            return;
          }

          response = await fetch(`/api/tournament-tv/streams/${streamId}`, {
            method: "GET",
            cache: "no-store",
            credentials: "same-origin",
          });
          if (disposed) return;
        }

        const body = await parseResponse(response);

        if (disposed) return;

        if (response.status === 401) {
          if (pendingViewerToken) {
            viewerClaimed = false;
            setServerReachable(false);
            return;
          }
          terminalRef.current = true;
          clearCachedSnapshot();
          setStatus("invalid");
          setSnapshot(null);
          return;
        }

        if (response.status === 410) {
          terminalRef.current = true;
          clearCachedSnapshot();
          setStatus("unavailable");
          setSnapshot(null);
          return;
        }

        if (!response.ok) {
          setServerReachable(false);
          setStatus((current) => (current === "active" ? "active" : "loading"));
          return;
        }

        const result = body as unknown as ViewerResponse;
        if (
          typeof result.serverNow !== "number" ||
          typeof result.lastHeartbeatAt !== "number" ||
          !result.snapshot
        ) {
          setServerReachable(false);
          return;
        }

        if (pendingViewerToken) {
          pendingViewerToken = null;
          window.history.replaceState(
            window.history.state,
            "",
            `${window.location.pathname}${window.location.search}`,
          );
        }

        liveSnapshotApplied = true;
        updateSnapshotRef.current(result);
      } catch {
        if (!disposed) {
          setServerReachable(false);
          setStatus((current) => (current === "active" ? "active" : "loading"));
        }
      } finally {
        pollingRef.current = false;
      }
    };

    const connect = async () => {
      const fragment = window.location.hash.slice(1);
      if (fragment) {
        try {
          pendingViewerToken = decodeURIComponent(fragment);
        } catch {
          terminalRef.current = true;
          clearCachedSnapshot();
          setStatus("invalid");
          return;
        }
      }

      if (disposed || terminalRef.current) return;
      await loadSnapshot();
      if (!disposed && !terminalRef.current) {
        pollInterval = window.setInterval(() => {
          void loadSnapshot();
        }, 3000);
      }
    };

    void connect();

    return () => {
      disposed = true;
      if (pollInterval !== null) window.clearInterval(pollInterval);
    };
  }, [streamId, localMode, deviceId]);

  const remainingSeconds = useMemo(() => {
    if (!snapshot) return 0;
    if (snapshot.timer.isPaused || snapshot.serverDeadlineAt === null) {
      return snapshot.timer.remainingSecondsAtCapture;
    }

    const estimatedServerNow = now + serverOffset;
    return Math.max(
      0,
      Math.ceil((snapshot.serverDeadlineAt - estimatedServerNow) / 1000),
    );
  }, [now, serverOffset, snapshot]);

  const toggleFullscreen = async () => {
    if (document.fullscreenElement === viewerRef.current) {
      try {
        await document.exitFullscreen();
      } catch {
        // Keep the current state when the browser refuses to leave fullscreen.
      }
      return;
    }

    const element = viewerRef.current;
    if (!element || !document.fullscreenEnabled) return;

    try {
      await element.requestFullscreen();
    } catch {
      setFullscreenAvailable(false);
    }
  };

  if (status === "loading" && !snapshot) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--ru-color-app-bg)] px-5 py-10 text-[var(--ru-color-text)]">
        <div className="w-full max-w-xl rounded-2xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ru-color-text-muted)]">
            {t("TWOSEVENCALL · ТВ-ЭКРАН")}
          </p>
          <h1 className="mt-4 text-2xl font-semibold">
            {t(
              pairingConfirmationCode
                ? "Подтвердите подключение"
                : "Подключаем трансляцию",
            )}
          </h1>
          {pairingConfirmationCode ? (
            <>
              <p className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]">
                {t(
                  "Сверьте этот код с кодом на компьютере организатора. Трансляция начнётся только после подтверждения.",
                )}
              </p>
              <p className="mt-5 text-4xl font-bold tracking-[0.2em] tabular-nums text-[var(--ru-color-text)]">
                {pairingConfirmationCode}
              </p>
              <p className="mt-3 text-xs text-[var(--ru-color-text-subtle)]">
                {t("Не закрывайте эту страницу до подтверждения.")}
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-[var(--ru-color-text-muted)]">
              {t("Проверяем доступ и получаем актуальное состояние турнира.")}
            </p>
          )}
          {!serverReachable && (
            <p className="mt-4 text-sm text-[var(--ru-color-warning)]">
              {t("Нет соединения с сервером трансляции.")}
            </p>
          )}
        </div>
      </main>
    );
  }

  if (status === "invalid" || status === "unavailable") {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--ru-color-app-bg)] px-5 py-10 text-[var(--ru-color-text)]">
        <div className="w-full max-w-xl rounded-2xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ru-color-text-muted)]">
            {t("TWOSEVENCALL · ТВ-ЭКРАН")}
          </p>
          <h1 className="mt-4 text-2xl font-semibold">
            {status === "invalid"
              ? t("Не удалось подключиться")
              : t("Трансляция остановлена")}
          </h1>
          <p className="mt-2 text-sm leading-6 text-[var(--ru-color-text-muted)]">
            {status === "invalid"
              ? t(
                  "Ссылка недействительна или доступ отозван. Попросите организатора показать новый QR-код.",
                )
              : t(
                  "Организатор остановил трансляцию или срок её действия истёк. Попросите организатора включить её заново.",
                )}
          </p>
        </div>
      </main>
    );
  }

  if (!snapshot) return null;

  const currentLevel = snapshot.currentLevel;
  const nextLevel = snapshot.nextLevel;
  const connectionWarning = !serverReachable
    ? isCachedSnapshot
      ? "ОФЛАЙН — показан последний сохранённый снимок. Данные могут быть устаревшими."
      : "Нет соединения с сервером. Показаны последние полученные данные."
    : heartbeatStatus === "offline"
      ? "Нет связи с устройством организатора. Показаны последние полученные данные."
      : null;

  return (
    <main
      ref={viewerRef}
      data-testid="tournament-tv-viewer"
      className="min-h-dvh overflow-y-auto bg-[var(--ru-color-app-bg)] px-3 py-3 text-[var(--ru-color-text)] sm:px-5 sm:py-4 lg:px-7 lg:py-5"
    >
      <div className="mx-auto flex min-h-[calc(100dvh-1.5rem)] w-full max-w-[1920px] flex-col gap-3 sm:gap-4">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ru-color-border)] pb-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ru-color-text-subtle)] sm:text-xs">
              {t("TWOSEVENCALL · ТВ-ЭКРАН")}
            </p>
            <h1
              data-testid="tournament-tv-name"
              className="mt-1 truncate text-xl font-semibold tracking-tight sm:text-2xl lg:text-3xl"
            >
              {snapshot.tournament.name}
            </h1>
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 sm:gap-3">
            <span
              data-testid="tournament-tv-live-status"
              className={
                connectionWarning
                  ? "inline-flex min-h-8 items-center gap-2 rounded-full border border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-warning)]/10 px-3 text-xs font-semibold text-[var(--ru-color-warning)]"
                  : "inline-flex min-h-8 items-center gap-2 rounded-full border border-[var(--ru-color-success)]/30 bg-[var(--ru-color-success)]/10 px-3 text-xs font-semibold text-[var(--ru-color-success)]"
              }
            >
              <span
                aria-hidden="true"
                className={
                  connectionWarning
                    ? "h-1.5 w-1.5 rounded-full bg-[var(--ru-color-warning)]"
                    : "h-1.5 w-1.5 rounded-full bg-[var(--ru-color-success)]"
                }
              />
              {t(connectionWarning ? "Нет связи" : "В эфире")}
            </span>
            <LanguageSelector />
            <ThemeSelector />
            {fullscreenAvailable && (
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="inline-flex min-h-9 items-center rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 text-xs font-semibold text-[var(--ru-color-text-muted)] transition-colors hover:border-[var(--ru-color-accent)] hover:text-[var(--ru-color-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ru-color-focus)]"
              >
                {t(isFullscreen ? "Выйти из полного экрана" : "На весь экран")}
              </button>
            )}
          </div>
        </header>

        {connectionWarning && (
          <output
            data-testid="tournament-tv-connection-warning"
            className="block rounded-lg border border-[var(--ru-color-warning)]/25 bg-[var(--ru-color-warning)]/10 px-4 py-3 text-sm text-[var(--ru-color-warning)]"
          >
            {t(connectionWarning)}
            {lastHeartbeatAt && (
              <span className="ml-2 text-[var(--ru-color-warning)]/70">
                {t("Последний сигнал:")}{" "}
                {formatLastHeartbeat(lastHeartbeatAt, language)}
              </span>
            )}
          </output>
        )}

        <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(340px,0.8fr)]">
          <section className="flex min-h-[500px] min-w-0 flex-col gap-4 rounded-2xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-3 sm:min-h-[600px] sm:p-5 lg:p-6">
            <div className="text-center">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--ru-color-text-subtle)] sm:text-xs">
                {t("Текущий уровень")}
              </p>
              <h2
                data-testid="tournament-tv-current-level"
                className="mt-1 text-lg font-semibold text-[var(--ru-color-text)] sm:text-2xl"
              >
                {t(
                  currentLevel?.isBreak
                    ? "Перерыв"
                    : (currentLevel?.label ?? "Уровень не задан"),
                )}
              </h2>
            </div>

            <div className="grid min-h-[230px] flex-1 grid-cols-2 items-center gap-2 sm:min-h-[300px] sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.45fr)_minmax(0,0.9fr)] sm:gap-4">
              <div
                data-testid="tournament-tv-small-blind-panel"
                className="order-1 flex min-w-0 flex-col items-center justify-center text-center sm:order-none"
              >
                <span className="text-[clamp(0.6rem,0.9vw,1.1rem)] font-bold uppercase tracking-[0.12em] text-[var(--ru-color-text-muted)] sm:tracking-[0.16em]">
                  {t("Малый блайнд")}
                </span>
                <span
                  data-testid="tournament-tv-small-blind"
                  className="mt-2 whitespace-nowrap text-[clamp(2rem,min(4.5vw,9vh),9rem)] font-black leading-none tracking-tight text-[var(--ru-color-text)] tabular-nums"
                >
                  {currentLevel && !currentLevel.isBreak
                    ? formatNumber(currentLevel.smallBlind ?? 0)
                    : "—"}
                </span>
              </div>

              <div className="order-3 col-span-2 flex min-w-0 flex-col items-center justify-center text-center sm:order-none sm:col-span-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--ru-color-text-subtle)] sm:text-sm">
                  {t(currentLevel?.isBreak ? "Перерыв" : "Таймер уровня")}
                  {snapshot.timer.isPaused ? ` · ${t("Пауза")}` : ""}
                </p>
                <p
                  data-testid="tournament-tv-clock"
                  className="mt-3 select-none whitespace-nowrap font-mono text-[clamp(2.6rem,min(7.8vw,11vh),12rem)] font-black leading-none tracking-[0.01em] text-[var(--ru-color-info)] tabular-nums"
                >
                  {formatTime(remainingSeconds)}
                </p>
                <p
                  data-testid="tournament-tv-current-ante"
                  className="mt-4 text-[clamp(0.7rem,1.1vw,1.25rem)] font-bold uppercase tracking-[0.12em] text-[var(--ru-color-warning)]"
                >
                  {currentLevel?.isBreak ? (
                    <>
                      {t("Перерыв")} · {currentLevel.durationMinutes} {t("мин")}
                    </>
                  ) : currentLevel?.ante === null ||
                    currentLevel?.ante === undefined ? (
                    t("Без анте")
                  ) : (
                    <>
                      {t("Анте")} {formatNumber(currentLevel.ante)}
                    </>
                  )}
                </p>
              </div>

              <div
                data-testid="tournament-tv-big-blind-panel"
                className="order-2 flex min-w-0 flex-col items-center justify-center text-center sm:order-none"
              >
                <span className="text-[clamp(0.6rem,0.9vw,1.1rem)] font-bold uppercase tracking-[0.12em] text-[var(--ru-color-text-muted)] sm:tracking-[0.16em]">
                  {t("Большой блайнд")}
                </span>
                <span
                  data-testid="tournament-tv-big-blind"
                  className="mt-2 whitespace-nowrap text-[clamp(2rem,min(4.5vw,9vh),9rem)] font-black leading-none tracking-tight text-[var(--ru-color-text)] tabular-nums"
                >
                  {currentLevel && !currentLevel.isBreak
                    ? formatNumber(currentLevel.bigBlind ?? 0)
                    : "—"}
                </span>
              </div>
            </div>

            <section
              data-testid="tournament-tv-next-level-panel"
              className="grid grid-cols-1 items-center gap-3 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-5 lg:px-6"
            >
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--ru-color-text-subtle)] sm:text-xs">
                  {t("Следующий уровень")}
                </p>
                <p
                  data-testid="tournament-tv-next-level"
                  className="mt-1 text-base font-semibold text-[var(--ru-color-text)] sm:text-lg"
                >
                  {nextLevel
                    ? nextLevel.isBreak
                      ? t("Перерыв")
                      : t(nextLevel.label)
                    : t("Финальный раунд")}
                </p>
                {nextLevel?.isBreak && (
                  <p className="mt-1 text-xs text-[var(--ru-color-text-muted)] sm:text-sm">
                    {t("Длительность:")} {nextLevel.durationMinutes} {t("мин")}
                  </p>
                )}
                {nextLevel && !nextLevel.isBreak && (
                  <p className="mt-1 text-xs text-[var(--ru-color-text-muted)] sm:text-sm">
                    {t("Анте:")} {formatNumber(nextLevel.ante ?? 0)}
                  </p>
                )}
              </div>
              <p
                data-testid="tournament-tv-next-blinds"
                className="whitespace-nowrap text-left text-[clamp(1.7rem,2.7vw,4.5rem)] font-black leading-none tracking-tight text-[var(--ru-color-text)] tabular-nums sm:text-right"
              >
                {nextLevel && !nextLevel.isBreak ? (
                  <>
                    {formatNumber(nextLevel.smallBlind ?? 0)} /{" "}
                    {formatNumber(nextLevel.bigBlind ?? 0)}
                  </>
                ) : nextLevel?.isBreak ? (
                  t("ПЕРЕРЫВ")
                ) : (
                  "—"
                )}
              </p>
            </section>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
              <div
                data-testid="tournament-tv-players-card"
                className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-3 sm:px-4"
              >
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ru-color-text-subtle)] sm:text-xs">
                  {t("В игре")}
                </p>
                <p
                  data-testid="tournament-tv-players-count"
                  className="mt-1 text-xl font-bold text-[var(--ru-color-text)] tabular-nums sm:text-2xl"
                >
                  {snapshot.stats.activePlayers}/
                  {snapshot.stats.registeredPlayers}
                </p>
              </div>
              <div
                data-testid="tournament-tv-average-stack-card"
                className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-3 sm:px-4"
              >
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ru-color-text-subtle)] sm:text-xs">
                  {t("Средний стек")}
                </p>
                <p
                  data-testid="tournament-tv-average-stack"
                  className="mt-1 text-lg font-bold text-[var(--ru-color-text)] tabular-nums sm:text-2xl"
                >
                  {snapshot.stats.averageStack === null
                    ? "—"
                    : formatNumber(snapshot.stats.averageStack)}
                </p>
                <p className="mt-0.5 text-xs font-semibold text-[var(--ru-color-text-muted)] sm:text-sm">
                  {snapshot.stats.averageStackInBigBlinds === null
                    ? "—"
                    : `${formatRatio(snapshot.stats.averageStackInBigBlinds)} BB`}
                </p>
              </div>
              <div className="col-span-2 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-3 sm:col-span-1 sm:px-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ru-color-text-subtle)] sm:text-xs">
                  {t("Выбыли")}
                </p>
                <p className="mt-1 text-xl font-bold text-[var(--ru-color-text)] tabular-nums sm:text-2xl">
                  {snapshot.stats.registeredPlayers -
                    snapshot.stats.activePlayers}
                </p>
              </div>
            </div>
          </section>

          <aside className="flex min-h-[300px] min-w-0 flex-col rounded-2xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--ru-color-border)] pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--ru-color-text-subtle)]">
                  {t("Участники")}
                </p>
                <h2 className="mt-1 text-xl font-semibold text-[var(--ru-color-text)] sm:text-2xl">
                  {snapshot.stats.activePlayers} {t("В игре")}
                </h2>
              </div>
              <p className="text-xs text-[var(--ru-color-text-muted)]">
                {snapshot.stats.registeredPlayers} {t("зарегистрировано")}
              </p>
            </div>

            <div className="mt-3 min-h-[220px] flex-1 overflow-y-auto">
              <div className="divide-y divide-white/[0.07]">
                {snapshot.participants.map((participant, index) => (
                  <div
                    key={participant.id}
                    data-testid="tournament-tv-participant"
                    className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 py-3"
                  >
                    <span className="text-xs tabular-nums text-[var(--ru-color-text-subtle)]">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0">
                      <p
                        className={
                          participant.status === "active"
                            ? "truncate text-sm font-semibold text-[var(--ru-color-text)]"
                            : "truncate text-sm font-semibold text-[var(--ru-color-text-subtle)]"
                        }
                      >
                        {participant.displayName}
                      </p>
                      {participant.status === "eliminated" && (
                        <p className="mt-0.5 text-[11px] text-[var(--ru-color-text-subtle)]">
                          {participant.finishPlace
                            ? t(`${participant.finishPlace} место`)
                            : t("Выбыл")}
                        </p>
                      )}
                    </div>
                    <p className="text-right text-sm font-semibold tabular-nums text-[var(--ru-color-text)] sm:text-base">
                      {participant.status === "eliminated"
                        ? "—"
                        : participant.stack === null
                          ? "—"
                          : formatNumber(participant.stack)}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-[var(--ru-color-border)] pt-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.12em] text-[var(--ru-color-text-subtle)]">
                  {t("Последнее обновление")}
                </p>
                <p className="mt-1 text-sm font-semibold text-[var(--ru-color-text-muted)]">
                  {lastSnapshotReceivedAt
                    ? formatLastHeartbeat(lastSnapshotReceivedAt, language)
                    : "—"}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] uppercase tracking-[0.12em] text-[var(--ru-color-text-subtle)]">
                  {t("Состояние")}
                </p>
                <p className="mt-1 text-sm font-semibold text-[var(--ru-color-text-muted)]">
                  {isCachedSnapshot
                    ? t("Сохранённая копия")
                    : snapshot.timer.isPaused
                      ? t("Пауза")
                      : t("Таймер запущен")}
                </p>
              </div>
            </div>
          </aside>
        </div>

        <footer className="flex items-center justify-between gap-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--ru-color-text-subtle)]">
          <span>TWOSEVENCALL · READ ONLY</span>
          <span>{t("Обновление данных автоматически")}</span>
        </footer>
      </div>
    </main>
  );
}
