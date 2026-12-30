"use client";

import LocalServerRemoteController from "@/components/LocalServerRemoteController";
import { useCallback, useEffect, useRef, useState } from "react";
import AppButton from "@/components/AppButton";
import AppDialog from "@/components/AppDialog";
import LanguageSelector from "@/components/LanguageSelector";
import TournamentOperatorIdentityField from "@/components/TournamentOperatorIdentityField";
import { useLanguage } from "@/i18n/LanguageProvider";
import type { AppLanguage } from "@/i18n/translations";
import { getTournamentEventActorIdentity } from "@/lib/tournamentEventActor";
import {
  getTournamentTvRemoteCommandStaleMessage,
  TOURNAMENT_TV_OFFLINE_PAUSE_QUEUE_TTL_MS,
  TOURNAMENT_TV_REMOTE_COMMAND_FRESHNESS_MS,
  type TournamentTvRemoteActorIdentity,
  type TournamentTvRemoteCommand,
  tournamentTvRemoteCommandEnvelopeSchema,
} from "@/lib/tournamentTvRemote";
import type { TournamentTvServerSnapshot } from "@/lib/tournamentTvRepository";

type RemoteStatus =
  | "connecting"
  | "active"
  | "busy"
  | "invalid"
  | "unavailable"
  | "offline"
  | "released";

type CommandNotice = {
  label: string;
  commandId?: string;
  status: "queued" | "pending" | "applied" | "rejected" | "error";
  message: string;
};

type PendingRemoteCommandRequest = {
  commandId: string;
  command: TournamentTvRemoteCommand;
  label: string;
  createdAt: number;
  actor?: TournamentTvRemoteActorIdentity;
  deliveryState: "local" | "sending" | "accepted";
};

type ParticipantPurchaseType = "rebuy" | "addon";

type ParticipantPurchaseConfirmation = {
  type: ParticipantPurchaseType;
  participantId: string;
  participantName: string;
};

function isCapabilityToken(value: string | null): value is string {
  return Boolean(value && /^[A-Za-z0-9_-]{43}$/.test(value));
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

function getResponseMessage(
  body: Record<string, unknown>,
  fallback: string,
): string {
  return typeof body.message === "string" && body.message.trim()
    ? body.message
    : fallback;
}

function createCommandId(): string {
  const bytes = new Uint8Array(24);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function formatNumber(value: number | null, language: AppLanguage): string {
  if (value === null) return "—";
  return new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", {
    maximumFractionDigits: 0,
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

function getRemoteStatusLabel(status: RemoteStatus): string {
  switch (status) {
    case "connecting":
      return "Подключаем пульт";
    case "active":
      return "Пульт подключён";
    case "busy":
      return "Пульт уже используется";
    case "invalid":
      return "Нет доступа";
    case "unavailable":
      return "Трансляция остановлена";
    case "offline":
      return "Нет соединения";
    case "released":
      return "Пульт отключён";
  }
}

function getCommandStatusLabel(status: CommandNotice["status"]): string {
  switch (status) {
    case "queued":
      return "В очереди на телефоне";
    case "pending":
      return "Ожидает подтверждения";
    case "applied":
      return "Команда выполнена";
    case "rejected":
      return "Команда отклонена";
    case "error":
      return "Не удалось отправить";
  }
}

function CloudTournamentRemoteController({
  streamId,
}: {
  streamId: string;
}) {
  const { t, language } = useLanguage();
  const pendingCommandStorageKey = `twosevencall:tv-remote-command:v2:${streamId}`;
  const legacyPendingCommandStorageKey = `twosevencall:tv-remote-command:v1:${streamId}`;
  const [status, setStatus] = useState<RemoteStatus>("connecting");
  const [pendingCommandRequest, setPendingCommandRequest] =
    useState<PendingRemoteCommandRequest | null>(null);
  const [message, setMessage] = useState("");
  const [snapshot, setSnapshot] = useState<TournamentTvServerSnapshot | null>(
    null,
  );
  const [managerOnline, setManagerOnline] = useState(false);
  const [remoteSessionEstablished, setRemoteSessionEstablished] =
    useState(false);
  const [now, setNow] = useState(0);
  const [selectedParticipantId, setSelectedParticipantId] = useState("");
  const [stackValue, setStackValue] = useState("");
  const [lateParticipantName, setLateParticipantName] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isReleasing, setIsReleasing] = useState(false);
  const [showEliminateConfirmation, setShowEliminateConfirmation] =
    useState(false);
  const [showReinstateConfirmation, setShowReinstateConfirmation] =
    useState(false);
  const [participantPurchaseConfirmation, setParticipantPurchaseConfirmation] =
    useState<ParticipantPurchaseConfirmation | null>(null);
  const [commandNotice, setCommandNotice] = useState<CommandNotice | null>(
    null,
  );
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const interval = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => {
      mountedRef.current = false;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    try {
      const raw =
        window.localStorage.getItem(pendingCommandStorageKey) ??
        window.sessionStorage.getItem(legacyPendingCommandStorageKey);
      if (!raw) return;
      const value: unknown = JSON.parse(raw);
      if (typeof value !== "object" || value === null) return;
      const candidate = value as Record<string, unknown>;
      const createdAt =
        typeof candidate.createdAt === "number" &&
        Number.isSafeInteger(candidate.createdAt) &&
        candidate.createdAt > 0
          ? candidate.createdAt
          : Date.now() - TOURNAMENT_TV_REMOTE_COMMAND_FRESHNESS_MS - 1;
      const parsed = tournamentTvRemoteCommandEnvelopeSchema.safeParse({
        commandId: candidate.commandId,
        createdAt,
        command: candidate.command,
        actor: candidate.actor,
      });
      if (!parsed.success || typeof candidate.label !== "string") {
        window.localStorage.removeItem(pendingCommandStorageKey);
        window.sessionStorage.removeItem(legacyPendingCommandStorageKey);
        return;
      }
      const deliveryState =
        candidate.deliveryState === "local" ||
        candidate.deliveryState === "accepted"
          ? candidate.deliveryState
          : "sending";
      const restored: PendingRemoteCommandRequest = {
        commandId: parsed.data.commandId,
        command: parsed.data.command,
        label: candidate.label,
        createdAt: parsed.data.createdAt,
        ...(parsed.data.actor ? { actor: parsed.data.actor } : {}),
        deliveryState,
      };
      setPendingCommandRequest(restored);
      window.localStorage.setItem(
        pendingCommandStorageKey,
        JSON.stringify(restored),
      );
      window.sessionStorage.removeItem(legacyPendingCommandStorageKey);
      setCommandNotice({
        ...restored,
        status: deliveryState === "local" ? "queued" : "pending",
        message:
          deliveryState === "local"
            ? "Пауза сохранена на телефоне. Ожидаем восстановления связи."
            : deliveryState === "accepted"
              ? "Сервер уже принял команду. Восстанавливаем подтверждение организатора."
              : "Уточняем, успел ли сервер принять последнюю команду.",
      });
    } catch {
      // The command remains recoverable from the original server response when storage is unavailable.
    }
  }, [pendingCommandStorageKey, legacyPendingCommandStorageKey]);

  const persistPendingCommandRequest = useCallback(
    (pending: PendingRemoteCommandRequest) => {
      setPendingCommandRequest(pending);
      try {
        window.localStorage.setItem(
          pendingCommandStorageKey,
          JSON.stringify(pending),
        );
        window.sessionStorage.removeItem(legacyPendingCommandStorageKey);
      } catch {
        // Keep the command in memory; the server-side ID is still reused for this page session.
      }
    },
    [pendingCommandStorageKey, legacyPendingCommandStorageKey],
  );

  const clearPendingCommandRequest = useCallback(() => {
    setPendingCommandRequest(null);
    try {
      window.localStorage.removeItem(pendingCommandStorageKey);
      window.sessionStorage.removeItem(legacyPendingCommandStorageKey);
    } catch {
      // Clearing browser storage must not block command reconciliation.
    }
  }, [pendingCommandStorageKey, legacyPendingCommandStorageKey]);

  useEffect(() => {
    if (!streamId || !/^[A-Za-z0-9_-]{16,64}$/.test(streamId)) {
      setStatus("invalid");
      setMessage("Ссылка на пульт имеет неверный формат.");
      return;
    }

    let disposed = false;
    let connected = false;
    let snapshotInFlight = false;
    let heartbeatInFlight = false;
    let pendingViewerToken: string | null = null;
    let shouldClearLinkTokens = false;
    const remoteTokenStorageKey = `twosevencall:tv-remote-session:v1:${streamId}`;

    const stopWithStatus = (nextStatus: RemoteStatus, nextMessage: string) => {
      if (disposed) return;
      connected = false;

      if (nextStatus === "unavailable") {
        const stoppedAt = Date.now();
        setSnapshot((currentSnapshot) => {
          if (!currentSnapshot) return currentSnapshot;

          const remainingSeconds =
            currentSnapshot.serverDeadlineAt === null
              ? currentSnapshot.timer.remainingSecondsAtCapture
              : Math.max(
                  0,
                  Math.ceil(
                    (currentSnapshot.serverDeadlineAt - stoppedAt) / 1_000,
                  ),
                );

          return {
            ...currentSnapshot,
            timer: {
              ...currentSnapshot.timer,
              isPaused: true,
              remainingSecondsAtCapture: remainingSeconds,
            },
            serverDeadlineAt: null,
          };
        });
      }

      setStatus(nextStatus);
      if (nextStatus !== "offline") setRemoteSessionEstablished(false);
      setMessage(nextMessage);
    };

    const claimViewerAccess = async (
      viewerToken: string,
    ): Promise<Response> => {
      return fetch(`/api/tournament-tv/streams/${streamId}/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viewerToken }),
        cache: "no-store",
        credentials: "same-origin",
      });
    };

    const loadSnapshot = async (): Promise<boolean> => {
      if (disposed || !connected || snapshotInFlight) return false;
      snapshotInFlight = true;

      try {
        let response = await fetch(`/api/tournament-tv/streams/${streamId}`, {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
        });

        if (response.status === 401 && pendingViewerToken) {
          const claimResponse = await claimViewerAccess(pendingViewerToken);
          if (disposed || !connected) return false;
          if (!claimResponse.ok) {
            if (claimResponse.status === 410) {
              stopWithStatus(
                "unavailable",
                "ТВ-трансляция остановлена или срок её действия истёк.",
              );
            } else if (claimResponse.status === 401) {
              stopWithStatus(
                "invalid",
                "Ссылка для просмотра недействительна. Создайте новый пульт на компьютере организатора.",
              );
            } else {
              setStatus("offline");
              setMessage("Не удалось подтвердить доступ к снимку турнира.");
            }
            return false;
          }
          response = await fetch(`/api/tournament-tv/streams/${streamId}`, {
            method: "GET",
            cache: "no-store",
            credentials: "same-origin",
          });
        }

        if (disposed || !connected) return false;
        const body = await parseResponse(response);
        if (disposed || !connected) return false;

        if (response.status === 401) {
          stopWithStatus(
            "invalid",
            "Нет доступа к турниру. Откройте пульт по QR-коду организатора.",
          );
          return false;
        }
        if (response.status === 410) {
          stopWithStatus(
            "unavailable",
            "ТВ-трансляция остановлена или срок её действия истёк.",
          );
          return false;
        }
        if (!response.ok) {
          setStatus("offline");
          setMessage(
            getResponseMessage(body, "Не удалось обновить состояние турнира."),
          );
          setManagerOnline(false);
          return false;
        }

        if (
          typeof body.snapshot !== "object" ||
          body.snapshot === null ||
          typeof body.serverNow !== "number" ||
          typeof body.lastHeartbeatAt !== "number"
        ) {
          setStatus("offline");
          setMessage("Сервер вернул неполные данные турнира.");
          return false;
        }

        setSnapshot(body.snapshot as TournamentTvServerSnapshot);
        const online = body.connectionStatus === "online";
        setManagerOnline(online);
        setStatus("active");
        setMessage(
          online
            ? ""
            : "Компьютер организатора временно не отвечает. Команды пока недоступны.",
        );

        if (shouldClearLinkTokens) {
          shouldClearLinkTokens = false;
          window.history.replaceState(
            window.history.state,
            "",
            `${window.location.pathname}${window.location.search}`,
          );
        }
        return true;
      } catch {
        if (!disposed && connected) {
          setStatus("offline");
          setMessage(
            "Нет связи с сервером. Проверьте подключение к интернету.",
          );
          setManagerOnline(false);
        }
        return false;
      } finally {
        snapshotInFlight = false;
      }
    };

    const sendHeartbeat = async () => {
      if (disposed || !connected || heartbeatInFlight) return;
      heartbeatInFlight = true;
      try {
        const response = await fetch(
          `/api/tournament-tv/streams/${streamId}/remote/heartbeat`,
          {
            method: "POST",
            cache: "no-store",
            credentials: "same-origin",
          },
        );
        const body = await parseResponse(response);
        if (disposed || !connected) return;

        if (response.status === 423) {
          stopWithStatus(
            "busy",
            "Время управления истекло или пульт открыт на другом устройстве. Подключитесь повторно.",
          );
          return;
        }
        if (response.status === 401) {
          stopWithStatus(
            "invalid",
            "Сессия пульта завершилась. Откройте ссылку из QR-кода заново.",
          );
          return;
        }
        if (response.status === 410) {
          stopWithStatus(
            "unavailable",
            "ТВ-трансляция остановлена или срок её действия истёк.",
          );
          return;
        }
        if (!response.ok) {
          setStatus("offline");
          setMessage(
            getResponseMessage(
              body,
              "Не удалось подтвердить связь с турниром.",
            ),
          );
          return;
        }

        setStatus("active");
      } catch {
        if (!disposed && connected) {
          setStatus("offline");
          setMessage("Не удалось подтвердить связь с сервером.");
        }
      } finally {
        heartbeatInFlight = false;
      }
    };

    const connect = async () => {
      setStatus("connecting");
      setMessage("");

      const fragment = new URLSearchParams(window.location.hash.slice(1));
      let remoteToken = fragment.get("remote");
      let viewerToken = fragment.get("viewer");

      if (!isCapabilityToken(remoteToken) || !isCapabilityToken(viewerToken)) {
        try {
          const storedTokens = window.sessionStorage.getItem(
            remoteTokenStorageKey,
          );
          const parsedTokens: unknown = storedTokens
            ? JSON.parse(storedTokens)
            : null;
          if (typeof parsedTokens === "object" && parsedTokens !== null) {
            const candidate = parsedTokens as Record<string, unknown>;
            if (
              typeof candidate.remoteToken === "string" &&
              isCapabilityToken(candidate.remoteToken) &&
              typeof candidate.viewerToken === "string" &&
              isCapabilityToken(candidate.viewerToken)
            ) {
              remoteToken = candidate.remoteToken;
              viewerToken = candidate.viewerToken;
            }
          }
        } catch {
          // Keep the original fragment as the recovery path if storage is unavailable.
        }
      }

      if (isCapabilityToken(remoteToken) && isCapabilityToken(viewerToken)) {
        pendingViewerToken = viewerToken;

        try {
          const claimRemoteAccess = () =>
            fetch(`/api/tournament-tv/streams/${streamId}/remote/claim`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ remoteToken }),
              cache: "no-store",
              credentials: "same-origin",
            });

          let remoteAccessEstablished = false;
          let claimResponse = await claimRemoteAccess();

          if (claimResponse.ok) {
            remoteAccessEstablished = true;
          } else if (claimResponse.status === 423) {
            const heartbeatResponse = await fetch(
              `/api/tournament-tv/streams/${streamId}/remote/heartbeat`,
              {
                method: "POST",
                cache: "no-store",
                credentials: "same-origin",
              },
            );

            if (heartbeatResponse.ok) {
              remoteAccessEstablished = true;
            } else if (
              heartbeatResponse.status === 401 ||
              heartbeatResponse.status === 423
            ) {
              // The old lease may have expired while this tab was asleep.
              // Retry the claim; another active device will still receive 423.
              claimResponse = await claimRemoteAccess();
              remoteAccessEstablished = claimResponse.ok;
            } else if (heartbeatResponse.status === 410) {
              stopWithStatus(
                "unavailable",
                "ТВ-трансляция остановлена или срок её действия истёк.",
              );
              return;
            } else {
              stopWithStatus(
                "offline",
                "Не удалось восстановить аренду управления. Проверьте интернет.",
              );
              return;
            }
          }

          if (disposed) return;
          if (!remoteAccessEstablished) {
            if (claimResponse.status === 423) {
              stopWithStatus(
                "busy",
                "Управление уже занято на другом устройстве. Попробуйте подключиться после освобождения пульта.",
              );
            } else if (
              claimResponse.status === 401 ||
              claimResponse.status === 400
            ) {
              stopWithStatus(
                "invalid",
                "Ссылка для управления недействительна. Создайте новый QR-код на компьютере организатора.",
              );
            } else if (claimResponse.status === 410) {
              stopWithStatus(
                "unavailable",
                "ТВ-трансляция остановлена или срок её действия истёк.",
              );
            } else {
              stopWithStatus(
                "offline",
                "Не удалось подключить мобильный пульт. Проверьте интернет и повторите попытку.",
              );
            }
            return;
          }

          try {
            window.sessionStorage.setItem(
              remoteTokenStorageKey,
              JSON.stringify({ remoteToken, viewerToken }),
            );
            shouldClearLinkTokens = true;
          } catch {
            // Keep the fragment so the user can reconnect if the lease expires.
          }

          const viewerClaimResponse = await claimViewerAccess(viewerToken);
          if (disposed) return;
          if (!viewerClaimResponse.ok) {
            if (viewerClaimResponse.status === 410) {
              stopWithStatus(
                "unavailable",
                "ТВ-трансляция остановлена или срок её действия истёк.",
              );
            } else if (viewerClaimResponse.status === 401) {
              stopWithStatus(
                "invalid",
                "Ссылка на просмотр недействительна. Создайте новый QR-код на компьютере организатора.",
              );
            } else {
              stopWithStatus(
                "offline",
                "Не удалось получить доступ к снимку турнира. Повторите подключение.",
              );
            }
            return;
          }
        } catch {
          stopWithStatus(
            "offline",
            "Не удалось подключить мобильный пульт. Проверьте интернет и повторите попытку.",
          );
          return;
        }
      } else {
        const heartbeatResponse = await fetch(
          `/api/tournament-tv/streams/${streamId}/remote/heartbeat`,
          {
            method: "POST",
            cache: "no-store",
            credentials: "same-origin",
          },
        );
        if (disposed) return;
        if (heartbeatResponse.status === 423) {
          stopWithStatus(
            "busy",
            "Управление уже занято или срок аренды истёк. Откройте исходную ссылку пульта.",
          );
          return;
        }
        if (heartbeatResponse.status === 401) {
          stopWithStatus(
            "invalid",
            "Ссылка не содержит ключ доступа, а сохранённая сессия пульта не найдена.",
          );
          return;
        }
        if (heartbeatResponse.status === 410) {
          stopWithStatus(
            "unavailable",
            "ТВ-трансляция остановлена или срок её действия истёк.",
          );
          return;
        }
        if (!heartbeatResponse.ok) {
          stopWithStatus(
            "offline",
            "Не удалось восстановить подключение к пульту.",
          );
          return;
        }
      }

      if (disposed) return;
      setRemoteSessionEstablished(true);
      connected = true;
      await loadSnapshot();
    };

    void connect();

    const snapshotInterval = window.setInterval(() => {
      if (connected) void loadSnapshot();
    }, 2_500);
    const heartbeatInterval = window.setInterval(() => {
      if (connected) void sendHeartbeat();
    }, 20_000);

    return () => {
      disposed = true;
      connected = false;
      window.clearInterval(snapshotInterval);
      window.clearInterval(heartbeatInterval);
    };
  }, [streamId]);

  const participants = snapshot?.participants ?? [];
  const selectedParticipant = participants.find(
    (participant) => participant.id === selectedParticipantId,
  );

  useEffect(() => {
    if (participants.length === 0) {
      setSelectedParticipantId("");
      return;
    }
    if (
      !participants.some(
        (participant) => participant.id === selectedParticipantId,
      )
    ) {
      const firstActive = participants.find(
        (participant) => participant.status === "active",
      );
      setSelectedParticipantId(firstActive?.id ?? participants[0].id);
    }
  }, [participants, selectedParticipantId]);

  useEffect(() => {
    const pending = pendingCommandRequest;
    if (!pending) return;

    let disposed = false;
    let inFlight = false;
    let retryAfter = 0;
    let retryDelayMs = 1_000;

    const updatePendingNotice = (
      nextStatus: CommandNotice["status"],
      nextMessage: string,
    ) => {
      setCommandNotice((current) =>
        current?.commandId === pending.commandId &&
        (current.status === "pending" || current.status === "queued")
          ? { ...current, status: nextStatus, message: nextMessage }
          : current,
      );
    };

    const finishCommand = (
      nextStatus: "applied" | "rejected",
      nextMessage: string,
    ) => {
      updatePendingNotice(nextStatus, nextMessage);
      clearPendingCommandRequest();
    };

    const handleFinalResponse = (body: Record<string, unknown>): boolean => {
      const remoteCommand =
        typeof body.command === "object" && body.command !== null
          ? (body.command as Record<string, unknown>)
          : null;
      if (
        remoteCommand?.status !== "applied" &&
        remoteCommand?.status !== "rejected"
      ) {
        return false;
      }
      const applied = remoteCommand.status === "applied";
      const resultMessage =
        typeof remoteCommand.message === "string"
          ? remoteCommand.message
          : applied
            ? "Изменение принято."
            : "Компьютер отклонил изменение.";
      finishCommand(applied ? "applied" : "rejected", resultMessage);
      return true;
    };

    const retrySameCommand = async () => {
      if (Date.now() < retryAfter) return;
      const staleMessage = getTournamentTvRemoteCommandStaleMessage(
        pending.command,
        pending.createdAt,
      );
      if (staleMessage) {
        finishCommand("rejected", staleMessage);
        return;
      }
      const sendingPending = {
        ...pending,
        actor: pending.actor ?? getTournamentEventActorIdentity("remote"),
        deliveryState: "sending" as const,
      };
      persistPendingCommandRequest(sendingPending);
      try {
        const response = await fetch(
          `/api/tournament-tv/streams/${streamId}/remote/commands`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              commandId: pending.commandId,
              command: pending.command,
              createdAt: pending.createdAt,
              actor: sendingPending.actor,
            }),
            cache: "no-store",
            credentials: "same-origin",
          },
        );
        const body = await parseResponse(response);
        if (disposed) return;

        if (response.status === 401 || response.status === 423) {
          setStatus(response.status === 423 ? "busy" : "invalid");
          setMessage("Сессия пульта потеряна. Подключите его повторно.");
          return;
        }
        if (response.status === 410) {
          setStatus("unavailable");
          setMessage("ТВ-трансляция остановлена.");
          updatePendingNotice("error", "Трансляция больше недоступна.");
          clearPendingCommandRequest();
          return;
        }
        if (!response.ok) {
          retryAfter = Date.now() + retryDelayMs;
          retryDelayMs = Math.min(retryDelayMs * 2, 10_000);
          return;
        }
        retryDelayMs = 1_000;
        retryAfter = 0;
        if (handleFinalResponse(body)) return;
        const acceptedPending = {
          ...sendingPending,
          deliveryState: "accepted" as const,
        };
        persistPendingCommandRequest(acceptedPending);
        updatePendingNotice(
          "pending",
          "Сервер принял команду. Ожидаем подтверждения компьютера организатора.",
        );
      } catch {
        retryAfter = Date.now() + retryDelayMs;
        retryDelayMs = Math.min(retryDelayMs * 2, 10_000);
      }
    };

    const pollCommandStatus = async () => {
      if (disposed || inFlight || pending.deliveryState === "local") return;
      inFlight = true;

      try {
        const response = await fetch(
          `/api/tournament-tv/streams/${streamId}/remote/commands/${pending.commandId}`,
          {
            method: "GET",
            cache: "no-store",
            credentials: "same-origin",
          },
        );
        const body = await parseResponse(response);
        if (disposed) return;

        if (response.status === 401 || response.status === 423) {
          setStatus(response.status === 423 ? "busy" : "invalid");
          setMessage("Сессия пульта потеряна. Подключите его повторно.");
          return;
        }
        if (response.status === 410) {
          setStatus("unavailable");
          setMessage("ТВ-трансляция остановлена.");
          updatePendingNotice("error", "Трансляция больше недоступна.");
          clearPendingCommandRequest();
          return;
        }
        if (response.status === 404) {
          // The original POST may have reached the server without its response
          // reaching this phone. Re-enqueue with the same ID, never a new one.
          await retrySameCommand();
          return;
        }
        if (!response.ok) return;

        const remoteCommand =
          typeof body.command === "object" && body.command !== null
            ? (body.command as Record<string, unknown>)
            : null;
        if (remoteCommand?.status === "pending") {
          if (pending.deliveryState !== "accepted") {
            persistPendingCommandRequest({
              ...pending,
              deliveryState: "accepted",
            });
          }
          updatePendingNotice(
            "pending",
            "Сервер принял команду. Ожидаем подтверждения компьютера организатора.",
          );
          return;
        }
        handleFinalResponse(body);
      } catch {
        // Keep the command pending and retry after the next interval.
      } finally {
        inFlight = false;
      }
    };

    void pollCommandStatus();
    const interval = window.setInterval(() => {
      void pollCommandStatus();
    }, 1_000);

    return () => {
      disposed = true;
      window.clearInterval(interval);
    };
  }, [
    streamId,
    pendingCommandRequest,
    clearPendingCommandRequest,
    persistPendingCommandRequest,
  ]);

  const canControl =
    status === "active" &&
    managerOnline &&
    !isSending &&
    !isReleasing &&
    pendingCommandRequest === null &&
    commandNotice?.status !== "pending" &&
    commandNotice?.status !== "queued";
  const canQueueOfflinePause = Boolean(
    snapshot &&
      !snapshot.timer.isPaused &&
      remoteSessionEstablished &&
      pendingCommandRequest === null &&
      !isSending &&
      !isReleasing &&
      (status === "offline" || (status === "active" && !managerOnline)),
  );
  const currentRowIndex = snapshot?.currentRowIndex;
  const levelCount = snapshot?.levelCount;
  const canMoveToPreviousLevel =
    typeof currentRowIndex === "number" && currentRowIndex > 0;
  const canMoveToNextLevel =
    typeof currentRowIndex === "number" &&
    typeof levelCount === "number" &&
    currentRowIndex + 1 < levelCount;
  const remainingSeconds = snapshot
    ? snapshot.serverDeadlineAt === null
      ? snapshot.timer.remainingSecondsAtCapture
      : Math.max(0, Math.ceil((snapshot.serverDeadlineAt - now) / 1_000))
    : 0;

  const submitCommand = useCallback(
    async (
      command: TournamentTvRemoteCommand,
      label: string,
      existingPending?: PendingRemoteCommandRequest,
    ): Promise<boolean> => {
      const canSubmitNewCommand =
        status === "active" &&
        managerOnline &&
        !isSending &&
        !isReleasing &&
        pendingCommandRequest === null &&
        commandNotice?.status !== "pending" &&
        commandNotice?.status !== "queued";
      if (
        (!existingPending && !canSubmitNewCommand) ||
        (existingPending &&
          (status !== "active" || !managerOnline || isSending || isReleasing))
      ) {
        return false;
      }

      const pending: PendingRemoteCommandRequest = existingPending
        ? {
            ...existingPending,
            actor:
              existingPending.actor ??
              getTournamentEventActorIdentity("remote"),
            deliveryState: "sending",
          }
        : {
            commandId: createCommandId(),
            command,
            label,
            createdAt: Date.now(),
            actor: getTournamentEventActorIdentity("remote"),
            deliveryState: "sending",
          };
      persistPendingCommandRequest(pending);
      setIsSending(true);
      setCommandNotice({
        label,
        commandId: pending.commandId,
        status: "pending",
        message: t("Передаём команду компьютеру организатора."),
      });

      try {
        const response = await fetch(
          `/api/tournament-tv/streams/${streamId}/remote/commands`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              commandId: pending.commandId,
              command: pending.command,
              createdAt: pending.createdAt,
              actor: pending.actor,
            }),
            cache: "no-store",
            credentials: "same-origin",
          },
        );
        const body = await parseResponse(response);

        if (response.status === 423) {
          setStatus("busy");
          setMessage("Срок управления истёк. Подключите пульт повторно.");
          clearPendingCommandRequest();
          setCommandNotice({
            label,
            status: "error",
            message: t("Сессия управления потеряна."),
          });
          return false;
        }
        if (response.status === 401) {
          setStatus("invalid");
          setMessage("Сессия пульта завершилась. Откройте QR-код заново.");
          clearPendingCommandRequest();
          setCommandNotice({
            label,
            status: "error",
            message: t("Нет доступа к пульту."),
          });
          return false;
        }
        if (response.status === 410) {
          setStatus("unavailable");
          setMessage("ТВ-трансляция остановлена.");
          clearPendingCommandRequest();
          setCommandNotice({
            label,
            status: "error",
            message: t("Трансляция больше недоступна."),
          });
          return false;
        }
        if (!response.ok && response.status < 500 && response.status !== 429) {
          clearPendingCommandRequest();
          setCommandNotice({
            label,
            status: "error",
            message: getResponseMessage(body, "Команду не удалось отправить."),
          });
          return false;
        }
        if (!response.ok) {
          setCommandNotice({
            label,
            commandId: pending.commandId,
            status: "pending",
            message:
              "Ответ сервера не получен однозначно. Проверяем результат этой же команды.",
          });
          return false;
        }

        const submittedCommand =
          typeof body.command === "object" && body.command !== null
            ? (body.command as Record<string, unknown>)
            : null;
        if (
          submittedCommand?.status === "applied" ||
          submittedCommand?.status === "rejected"
        ) {
          const applied = submittedCommand.status === "applied";
          const resultMessage =
            typeof submittedCommand.message === "string"
              ? submittedCommand.message
              : applied
                ? "Изменение принято."
                : "Компьютер отклонил изменение.";
          setCommandNotice({
            label,
            status: applied ? "applied" : "rejected",
            message: resultMessage,
          });
          clearPendingCommandRequest();
          return applied;
        }

        const acceptedPending = {
          ...pending,
          deliveryState: "accepted" as const,
        };
        persistPendingCommandRequest(acceptedPending);
        setCommandNotice({
          label,
          commandId: pending.commandId,
          status: "pending",
          message:
            "Сервер принял команду. Ожидаем подтверждения компьютера организатора.",
        });
        return false;
      } catch {
        setCommandNotice({
          label,
          commandId: pending.commandId,
          status: "pending",
          message:
            "Ответ потерян. Проверяем результат и при необходимости повторим ту же команду безопасно.",
        });
        return false;
      } finally {
        if (mountedRef.current) setIsSending(false);
      }
    },
    [
      status,
      managerOnline,
      isSending,
      isReleasing,
      pendingCommandRequest,
      commandNotice,
      streamId,
      persistPendingCommandRequest,
      clearPendingCommandRequest,
      t,
    ],
  );

  const queueOfflinePause = () => {
    if (!canQueueOfflinePause) return;
    const pending: PendingRemoteCommandRequest = {
      commandId: createCommandId(),
      command: { type: "timer.pause" },
      label: "Пауза",
      createdAt: Date.now(),
      actor: getTournamentEventActorIdentity("remote"),
      deliveryState: "local",
    };
    persistPendingCommandRequest(pending);
    setCommandNotice({
      label: pending.label,
      commandId: pending.commandId,
      status: "queued",
      message:
        "Пауза сохранена на телефоне. Она будет отправлена после восстановления связи в течение 30 секунд. Остальные команды офлайн не ставятся в очередь.",
    });
  };

  useEffect(() => {
    const pending = pendingCommandRequest;
    if (!pending || pending.deliveryState !== "local") return;

    if (now - pending.createdAt > TOURNAMENT_TV_OFFLINE_PAUSE_QUEUE_TTL_MS) {
      setCommandNotice({
        label: pending.label,
        status: "error",
        message:
          "Пауза не отправлена: срок локальной команды истёк. Проверьте текущее состояние таймера и отправьте действие заново.",
      });
      clearPendingCommandRequest();
      return;
    }

    if (
      status === "active" &&
      managerOnline &&
      remoteSessionEstablished &&
      !isSending
    ) {
      void submitCommand(pending.command, pending.label, pending);
    }
  }, [
    pendingCommandRequest,
    now,
    status,
    managerOnline,
    remoteSessionEstablished,
    isSending,
    clearPendingCommandRequest,
    submitCommand,
  ]);

  const handleLateRegistration = async () => {
    const name = lateParticipantName.trim();
    if (!name) return;
    const applied = await submitCommand(
      { type: "participant.register-late", name },
      "Поздняя регистрация",
    );
    if (applied) setLateParticipantName("");
  };

  const handleStackUpdate = async () => {
    const stack = Number(stackValue);
    if (!selectedParticipant || !Number.isSafeInteger(stack) || stack < 0) {
      setCommandNotice({
        label: "Изменение стека",
        status: "error",
        message: "Введите целое неотрицательное количество фишек.",
      });
      return;
    }
    const applied = await submitCommand(
      {
        type: "participant.set-stack",
        participantId: selectedParticipant.id,
        stack,
      },
      "Изменение стека",
    );
    if (applied) setStackValue("");
  };

  const requestParticipantPurchaseConfirmation = (
    type: ParticipantPurchaseType,
  ) => {
    if (!selectedParticipant || selectedParticipant.status !== "active") {
      return;
    }

    setParticipantPurchaseConfirmation({
      type,
      participantId: selectedParticipant.id,
      participantName: selectedParticipant.displayName,
    });
  };

  const confirmParticipantPurchase = () => {
    const confirmation = participantPurchaseConfirmation;
    if (!confirmation) return;

    const participant = participants.find(
      (item) => item.id === confirmation.participantId,
    );
    if (!canControl || participant?.status !== "active") {
      setParticipantPurchaseConfirmation(null);
      setMessage(
        "Игрок больше не находится в игре или пульт недоступен. Обновите состояние турнира и повторите попытку.",
      );
      return;
    }

    const command =
      confirmation.type === "rebuy"
        ? {
            type: "participant.rebuy" as const,
            participantId: confirmation.participantId,
          }
        : {
            type: "participant.addon" as const,
            participantId: confirmation.participantId,
          };
    const label =
      confirmation.type === "rebuy"
        ? `Ребай: ${confirmation.participantName}`
        : `Аддон: ${confirmation.participantName}`;

    void submitCommand(command, label);
    setParticipantPurchaseConfirmation(null);
  };

  const releaseRemoteControl = async () => {
    if (
      status !== "active" ||
      isReleasing ||
      isSending ||
      commandNotice?.status === "pending" ||
      commandNotice?.status === "queued"
    ) {
      return;
    }

    setIsReleasing(true);

    try {
      const response = await fetch(
        `/api/tournament-tv/streams/${streamId}/remote/release`,
        {
          method: "POST",
          cache: "no-store",
          credentials: "same-origin",
        },
      );
      const body = await parseResponse(response);

      if (response.status === 401) {
        setStatus("invalid");
        setMessage("Сессия пульта завершилась. Откройте QR-код заново.");
        return;
      }
      if (response.status === 410) {
        setStatus("unavailable");
        setMessage("ТВ-трансляция остановлена.");
        return;
      }
      if (!response.ok) {
        setMessage(
          getResponseMessage(body, "Не удалось освободить мобильный пульт."),
        );
        return;
      }

      try {
        window.sessionStorage.removeItem(
          `twosevencall:tv-remote-session:v1:${streamId}`,
        );
      } catch {
        // The server already released the lease; session storage is only a local recovery aid.
      }

      setStatus("released");
      setRemoteSessionEstablished(false);
      setManagerOnline(false);
      setSnapshot(null);
      setCommandNotice(null);
      setMessage(
        body.status === "already-released"
          ? "Управление уже было освобождено. Можно подключить другое устройство."
          : "Управление освобождено. Теперь можно подключить другое устройство.",
      );
    } catch {
      setStatus("offline");
      setMessage("Не удалось связаться с сервером для освобождения пульта.");
    } finally {
      if (mountedRef.current) setIsReleasing(false);
    }
  };

  const statusTone =
    status === "active"
      ? "border-[var(--ru-color-success)]/30 bg-[var(--ru-color-success)]/10 text-[var(--ru-color-success)]"
      : status === "busy" || status === "unavailable"
        ? "border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-warning)]/10 text-[var(--ru-color-warning)]"
        : "border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-muted)]";

  return (
    <main className="min-h-dvh bg-[var(--ru-color-app-bg)] px-4 py-6 text-[var(--ru-color-text)] sm:px-6">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
        <header className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold tracking-[0.2em] text-[var(--ru-color-text-muted)]">
              TWOSEVENCALL
            </p>
            <h1 className="mt-1 text-xl font-semibold tracking-tight">
              {t("Мобильный пульт")}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSelector />
            <span
              data-testid="tournament-remote-status"
              className={`inline-flex min-h-8 items-center rounded-md border px-2.5 text-xs font-semibold ${statusTone}`}
            >
              {t(getRemoteStatusLabel(status))}
            </span>
          </div>
        </header>

        <TournamentOperatorIdentityField defaultName={t("Оператор пульта")} />

        {message && (
          <output
            aria-live="polite"
            className="rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-sm leading-5 text-[var(--ru-color-text-muted)]"
          >
            {t(message)}
          </output>
        )}

        {(status === "busy" || status === "offline") && (
          <AppButton
            variant="secondary"
            className="w-full"
            data-testid="tournament-remote-retry"
            onClick={() => window.location.reload()}
          >
            {t("Повторить подключение")}
          </AppButton>
        )}

        {snapshot && (
          <section className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[var(--ru-color-text-muted)]">
                  {t("Текущий турнир")}
                </p>
                <h2 className="mt-1 truncate text-base font-semibold">
                  {snapshot.tournament.name}
                </h2>
              </div>
              <div className="text-right">
                <p className="text-xs text-[var(--ru-color-text-muted)]">
                  {t(snapshot.timer.isPaused ? "Пауза" : "До конца уровня")}
                </p>
                <p
                  className="mt-1 font-mono text-2xl font-semibold tabular-nums"
                  data-testid="tournament-remote-timer"
                >
                  {formatTime(remainingSeconds)}
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--ru-color-border)] pt-3">
              <div>
                <p className="text-[11px] text-[var(--ru-color-text-muted)]">
                  {t("Текущий уровень")}
                </p>
                <p className="mt-1 text-sm font-semibold">
                  {t(snapshot.currentLevel?.label ?? "Не определён")}
                </p>
                {snapshot.currentLevel && !snapshot.currentLevel.isBreak && (
                  <p className="text-xs text-[var(--ru-color-text-muted)]">
                    {formatNumber(snapshot.currentLevel.smallBlind, language)} /{" "}
                    {formatNumber(snapshot.currentLevel.bigBlind, language)}
                    {snapshot.currentLevel.ante
                      ? ` · ${t("анте")} ${formatNumber(snapshot.currentLevel.ante, language)}`
                      : ""}
                  </p>
                )}
              </div>
              <div className="text-right">
                <p className="text-[11px] text-[var(--ru-color-text-muted)]">
                  {t("Игроки в игре")}
                </p>
                <p className="mt-1 text-sm font-semibold tabular-nums">
                  {snapshot.stats.activePlayers} /{" "}
                  {snapshot.stats.registeredPlayers}
                </p>
                <p className="text-xs text-[var(--ru-color-text-muted)]">
                  {t("Средний стек")}:{" "}
                  {formatNumber(snapshot.stats.averageStack, language)}
                </p>
              </div>
            </div>
          </section>
        )}

        {snapshot && (
          <>
            <section className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">{t("Таймер")}</h2>
                <span className="text-xs text-[var(--ru-color-text-muted)]">
                  {t(snapshot.timer.isPaused ? "На паузе" : "Идёт")}
                </span>
              </div>
              <AppButton
                variant="primary"
                className="mt-3 w-full min-h-12"
                disabled={
                  snapshot.timer.isPaused
                    ? !canControl
                    : !canControl && !canQueueOfflinePause
                }
                onClick={() => {
                  if (!snapshot.timer.isPaused && !canControl) {
                    queueOfflinePause();
                    return;
                  }
                  void submitCommand(
                    {
                      type: snapshot.timer.isPaused
                        ? "timer.resume"
                        : "timer.pause",
                    },
                    snapshot.timer.isPaused ? "Продолжение таймера" : "Пауза",
                  );
                }}
              >
                {t(
                  snapshot.timer.isPaused
                    ? "Продолжить таймер"
                    : "Поставить на паузу",
                )}
              </AppButton>
            </section>

            <section className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">
                  {t("Уровень блайндов")}
                </h2>
                <span className="text-xs tabular-nums text-[var(--ru-color-text-muted)]">
                  {typeof currentRowIndex === "number" &&
                  typeof levelCount === "number"
                    ? `${currentRowIndex + 1} / ${levelCount}`
                    : "—"}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <AppButton
                  variant="secondary"
                  className="w-full px-2"
                  disabled={!canControl || !canMoveToPreviousLevel}
                  onClick={() =>
                    void submitCommand(
                      {
                        type: "timer.set-level",
                        rowIndex: (currentRowIndex ?? 0) - 1,
                      },
                      "Предыдущий уровень",
                    )
                  }
                >
                  {t("Предыдущий уровень")}
                </AppButton>
                <AppButton
                  variant="secondary"
                  className="w-full px-2"
                  disabled={!canControl || !canMoveToNextLevel}
                  onClick={() =>
                    void submitCommand(
                      {
                        type: "timer.set-level",
                        rowIndex: (currentRowIndex ?? 0) + 1,
                      },
                      "Следующий уровень",
                    )
                  }
                >
                  {t("Следующий уровень")}
                </AppButton>
              </div>
            </section>

            <section className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4">
              <h2 className="text-sm font-semibold">{t("Участники")}</h2>
              {participants.length > 0 ? (
                <>
                  <label
                    htmlFor="tournament-remote-player"
                    className="mt-3 block text-xs font-medium text-[var(--ru-color-text-muted)]"
                  >
                    {t("Выберите игрока")}
                  </label>
                  <select
                    id="tournament-remote-player"
                    data-testid="tournament-remote-player"
                    value={selectedParticipantId}
                    onChange={(event) =>
                      setSelectedParticipantId(event.target.value)
                    }
                    className="mt-1 min-h-11 w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-sm text-[var(--ru-color-text)] outline-none focus-visible:border-[var(--ru-color-focus)]"
                  >
                    {participants.map((participant) => (
                      <option key={participant.id} value={participant.id}>
                        {participant.displayName} ·{" "}
                        {participant.status === "active"
                          ? `${formatNumber(participant.stack, language)} ${t("фишек")}`
                          : t("выбыл")}
                      </option>
                    ))}
                  </select>

                  {selectedParticipant && (
                    <div className="mt-3 rounded-lg bg-[var(--ru-color-surface-muted)] p-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="truncate text-sm font-semibold">
                          {selectedParticipant.displayName}
                        </span>
                        <span className="text-xs text-[var(--ru-color-text-muted)]">
                          {selectedParticipant.status === "active"
                            ? t("В игре")
                            : t("Выбыл")}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                        {t("Стек:")}{" "}
                        {formatNumber(selectedParticipant.stack, language)}
                      </p>
                    </div>
                  )}

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <AppButton
                      variant="secondary"
                      className="w-full px-2"
                      disabled={
                        !canControl || selectedParticipant?.status !== "active"
                      }
                      onClick={() =>
                        requestParticipantPurchaseConfirmation("rebuy")
                      }
                    >
                      {t("Ребай")}
                    </AppButton>
                    <AppButton
                      variant="secondary"
                      className="w-full px-2"
                      disabled={
                        !canControl || selectedParticipant?.status !== "active"
                      }
                      onClick={() =>
                        requestParticipantPurchaseConfirmation("addon")
                      }
                    >
                      {t("Аддон")}
                    </AppButton>
                  </div>

                  <div className="mt-4 border-t border-[var(--ru-color-border)] pt-3">
                    <label
                      htmlFor="tournament-remote-stack"
                      className="block text-xs font-medium text-[var(--ru-color-text-muted)]"
                    >
                      {t("Изменить стек")}
                    </label>
                    <div className="mt-1 flex gap-2">
                      <input
                        id="tournament-remote-stack"
                        data-testid="tournament-remote-stack"
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        value={stackValue}
                        onChange={(event) => setStackValue(event.target.value)}
                        placeholder={t("Количество фишек")}
                        className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-sm text-[var(--ru-color-text)] outline-none focus-visible:border-[var(--ru-color-focus)]"
                      />
                      <AppButton
                        variant="secondary"
                        className="shrink-0 px-3"
                        disabled={
                          !canControl || !selectedParticipant || !stackValue
                        }
                        onClick={() => void handleStackUpdate()}
                      >
                        {t("Сохранить")}
                      </AppButton>
                    </div>
                  </div>

                  <div className="mt-3">
                    {selectedParticipant?.status === "active" ? (
                      <AppButton
                        variant="danger"
                        className="w-full"
                        disabled={!canControl}
                        onClick={() => setShowEliminateConfirmation(true)}
                      >
                        {t("Отметить выбытие")}
                      </AppButton>
                    ) : (
                      <AppButton
                        variant="secondary"
                        className="w-full"
                        disabled={!canControl || !selectedParticipant}
                        onClick={() => setShowReinstateConfirmation(true)}
                      >
                        {t("Вернуть в игру")}
                      </AppButton>
                    )}
                  </div>
                </>
              ) : (
                <p className="mt-3 text-sm text-[var(--ru-color-text-muted)]">
                  {t("В турнире пока нет участников.")}
                </p>
              )}

              <div className="mt-4 border-t border-[var(--ru-color-border)] pt-3">
                <label
                  htmlFor="tournament-remote-late-name"
                  className="block text-xs font-medium text-[var(--ru-color-text-muted)]"
                >
                  {t("Поздняя регистрация")}
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="tournament-remote-late-name"
                    value={lateParticipantName}
                    onChange={(event) =>
                      setLateParticipantName(event.target.value)
                    }
                    maxLength={80}
                    placeholder={t("Имя игрока")}
                    className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-sm text-[var(--ru-color-text)] outline-none focus-visible:border-[var(--ru-color-focus)]"
                  />
                  <AppButton
                    variant="secondary"
                    className="shrink-0 px-3"
                    disabled={!canControl || !lateParticipantName.trim()}
                    onClick={() => void handleLateRegistration()}
                  >
                    {t("Добавить")}
                  </AppButton>
                </div>
              </div>
            </section>
          </>
        )}

        {commandNotice && (
          <section
            data-testid="tournament-remote-command-status"
            className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4"
            aria-live="polite"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {t(commandNotice.label)}
              </h2>
              <span className="text-xs font-semibold text-[var(--ru-color-text-muted)]">
                {t(getCommandStatusLabel(commandNotice.status))}
              </span>
            </div>
            <p className="mt-1 text-xs leading-5 text-[var(--ru-color-text-muted)]">
              {t(commandNotice.message)}
            </p>
            {pendingCommandRequest?.deliveryState === "local" && (
              <AppButton
                variant="secondary"
                className="mt-3 w-full"
                onClick={() => {
                  clearPendingCommandRequest();
                  setCommandNotice({
                    label: "Пауза",
                    status: "error",
                    message:
                      "Локальная команда паузы отменена. Таймер не изменён.",
                  });
                }}
              >
                {t("Отменить локальную паузу")}
              </AppButton>
            )}
          </section>
        )}

        {status === "active" && (
          <section className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-3">
            <AppButton
              variant="secondary"
              className="w-full"
              disabled={
                isReleasing ||
                isSending ||
                commandNotice?.status === "pending" ||
                commandNotice?.status === "queued"
              }
              onClick={() => void releaseRemoteControl()}
            >
              {t(isReleasing ? "Освобождаем пульт…" : "Освободить пульт")}
            </AppButton>
            <p className="mt-2 text-center text-[11px] leading-5 text-[var(--ru-color-text-muted)]">
              {t(
                "Передать управление другому устройству без ожидания окончания аренды.",
              )}
            </p>
          </section>
        )}

        <p className="px-1 text-center text-[11px] leading-5 text-[var(--ru-color-text-muted)]">
          {t(
            "Компьютер организатора остаётся источником данных. Если телефон отключится без освобождения пульта, аренда завершится автоматически.",
          )}
        </p>
      </div>

      {participantPurchaseConfirmation && (
        <AppDialog
          title={t(
            participantPurchaseConfirmation.type === "rebuy"
              ? "Подтвердить ребай?"
              : "Подтвердить аддон?",
          )}
          description={t(
            `${participantPurchaseConfirmation.participantName}: действие будет передано компьютеру организатора и учтено в турнире.`,
          )}
          confirmLabel={t(
            participantPurchaseConfirmation.type === "rebuy"
              ? "Подтвердить ребай"
              : "Подтвердить аддон",
          )}
          cancelLabel={t("Отмена")}
          dialogRole="alertdialog"
          closeOnBackdrop
          onConfirm={confirmParticipantPurchase}
          onCancel={() => setParticipantPurchaseConfirmation(null)}
        />
      )}

      {showEliminateConfirmation && selectedParticipant && (
        <AppDialog
          title={t("Отметить выбытие?")}
          description={t(
            `${selectedParticipant.displayName} будет отмечен как выбывший. Изменение применится на компьютере организатора.`,
          )}
          confirmLabel={t("Подтвердить выбытие")}
          cancelLabel={t("Отмена")}
          danger
          dialogRole="alertdialog"
          closeOnBackdrop
          onConfirm={() => {
            void submitCommand(
              {
                type: "participant.eliminate",
                participantId: selectedParticipant.id,
              },
              `Выбытие: ${selectedParticipant.displayName}`,
            );
            setShowEliminateConfirmation(false);
          }}
          onCancel={() => setShowEliminateConfirmation(false)}
        />
      )}

      {showReinstateConfirmation && selectedParticipant && (
        <AppDialog
          title={t("Вернуть игрока в игру?")}
          description={t(
            `${selectedParticipant.displayName} будет возвращён в турнир. Места выбывших участников могут измениться.`,
          )}
          confirmLabel={t("Вернуть в игру")}
          cancelLabel={t("Отмена")}
          dialogRole="alertdialog"
          closeOnBackdrop
          onConfirm={() => {
            void submitCommand(
              {
                type: "participant.reinstate",
                participantId: selectedParticipant.id,
              },
              `Возврат: ${selectedParticipant.displayName}`,
            );
            setShowReinstateConfirmation(false);
          }}
          onCancel={() => setShowReinstateConfirmation(false)}
        />
      )}
    </main>
  );
}

export default function TournamentRemoteController({
  streamId,
  localMode = false,
  deviceId = "",
}: {
  streamId: string;
  localMode?: boolean;
  deviceId?: string;
}) {
  if (localMode) {
    return <LocalServerRemoteController deviceId={deviceId} />;
  }

  return <CloudTournamentRemoteController streamId={streamId} />;
}

