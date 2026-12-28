"use client";

import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import AppButton from "@/components/AppButton";
import AppDialog from "@/components/AppDialog";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  getTournamentTvRemoteCommandStaleMessage,
  tournamentTvRemoteCommandEnvelopeSchema,
} from "@/lib/tournamentTvRemote";
import { projectTournamentTvSnapshot } from "@/lib/tournamentTvSnapshot";
import { useTournamentStore } from "@/store/useTournamentStore";
import type { TournamentSession } from "@/types/tournament";

const STORAGE_PREFIX = "twosevencall:tv-publisher:v1:";
const PUBLISHER_LEASE_HEADER = "X-Tournament-TV-Publisher-Lease";

type PublisherStatus =
  "connecting" | "connected" | "offline" | "busy" | "expired";

type RemoteControlPresence =
  "checking" | "connected" | "disconnected" | "unavailable";

interface PublisherConnection {
  streamId: string;
  publisherLeaseToken: string;
  viewerToken: string;
  remoteToken: string | null;
  status: PublisherStatus;
}

interface StoredPublisherConnection {
  streamId: string;
  publisherLeaseToken: string;
  viewerToken: string;
  remoteToken?: string;
}

interface StoredStreamIdentity {
  streamId: string;
  viewerToken: string;
  remoteToken?: string;
}

interface PendingSnapshot {
  payload: NonNullable<ReturnType<typeof projectTournamentTvSnapshot>>;
  sessionUpdatedAt: number;
}

function isStoredPublisherConnection(
  value: unknown,
): value is StoredPublisherConnection {
  if (typeof value !== "object" || value === null) return false;

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.streamId === "string" &&
    /^[A-Za-z0-9_-]{32}$/.test(candidate.streamId) &&
    typeof candidate.publisherLeaseToken === "string" &&
    /^[A-Za-z0-9_-]{43}$/.test(candidate.publisherLeaseToken) &&
    typeof candidate.viewerToken === "string" &&
    /^[A-Za-z0-9_-]{43}$/.test(candidate.viewerToken) &&
    (candidate.remoteToken === undefined ||
      (typeof candidate.remoteToken === "string" &&
        /^[A-Za-z0-9_-]{43}$/.test(candidate.remoteToken)))
  );
}

function isStoredStreamIdentity(value: unknown): value is StoredStreamIdentity {
  if (typeof value !== "object" || value === null) return false;

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.streamId === "string" &&
    /^[A-Za-z0-9_-]{32}$/.test(candidate.streamId) &&
    typeof candidate.viewerToken === "string" &&
    /^[A-Za-z0-9_-]{43}$/.test(candidate.viewerToken) &&
    (candidate.remoteToken === undefined ||
      (typeof candidate.remoteToken === "string" &&
        /^[A-Za-z0-9_-]{43}$/.test(candidate.remoteToken)))
  );
}

function createPublisherLeaseToken(): string {
  const bytes = new Uint8Array(32);
  window.crypto.getRandomValues(bytes);

  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

async function getResponseBody(
  response: Response,
): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null) {
      return body as Record<string, unknown>;
    }
  } catch {
    // The API may return a non-JSON network or proxy error.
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

function getPublisherStatusLabel(status: PublisherStatus): string {
  switch (status) {
    case "connected":
      return "Трансляция работает";
    case "connecting":
      return "Подключаем трансляцию";
    case "offline":
      return "Нет соединения с сервером";
    case "busy":
      return "Управление в другой вкладке";
    case "expired":
      return "Трансляция истекла";
  }
}

export default function TournamentTvPublisher({
  session,
}: {
  session: TournamentSession;
}) {
  const { t } = useLanguage();
  const storageKey = `${STORAGE_PREFIX}${session.id}`;
  const identityStorageKey = `twosevencall:tv-stream:v1:${session.id}`;
  const [connection, setConnection] = useState<PublisherConnection | null>(
    null,
  );
  const [origin, setOrigin] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [showStopDialog, setShowStopDialog] = useState(false);
  const [copyLabel, setCopyLabel] = useState("Скопировать ссылку");
  const [remoteCopyLabel, setRemoteCopyLabel] = useState("Скопировать ссылку");
  const [notice, setNotice] = useState("");
  const [remoteControlPresence, setRemoteControlPresence] =
    useState<RemoteControlPresence>("checking");
  const connectionRef = useRef<PublisherConnection | null>(null);
  const pendingSnapshotRef = useRef<PendingSnapshot | null>(null);
  const publishingRef = useRef(false);
  const heartbeatInFlightRef = useRef(false);
  const remotePollInFlightRef = useRef(false);
  const remoteCommandAckPendingRef = useRef(false);
  const publisherLeaseRecoveryRef =
    useRef<Promise<PublisherConnection | null> | null>(null);
  const sendHeartbeatRef = useRef<() => Promise<void>>(async () => {});
  const pollRemoteCommandsRef = useRef<() => Promise<void>>(async () => {});
  const flushPendingSnapshotRef = useRef<() => Promise<void>>(async () => {});
  const revokeStreamRef = useRef<(showNotice?: boolean) => Promise<void>>(
    async () => {},
  );
  const publishTimerRef = useRef<number | null>(null);
  const lastPublishedSessionUpdatedAtRef = useRef<number | null>(null);
  const storageKeyRef = useRef(storageKey);
  const identityStorageKeyRef = useRef(identityStorageKey);
  storageKeyRef.current = storageKey;
  identityStorageKeyRef.current = identityStorageKey;

  const persistConnection = (next: PublisherConnection) => {
    connectionRef.current = next;
    setConnection(next);
    try {
      const stored: StoredPublisherConnection = {
        streamId: next.streamId,
        publisherLeaseToken: next.publisherLeaseToken,
        viewerToken: next.viewerToken,
        ...(next.remoteToken ? { remoteToken: next.remoteToken } : {}),
      };
      window.sessionStorage.setItem(
        storageKeyRef.current,
        JSON.stringify(stored),
      );
      const identity: StoredStreamIdentity = {
        streamId: next.streamId,
        viewerToken: next.viewerToken,
        ...(next.remoteToken ? { remoteToken: next.remoteToken } : {}),
      };
      window.localStorage.setItem(
        identityStorageKeyRef.current,
        JSON.stringify(identity),
      );
    } catch {
      setNotice(
        "Браузер не разрешил сохранить данные трансляции для этой вкладки. Не закрывайте страницу организатора.",
      );
    }
  };

  const clearConnection = (message: string) => {
    connectionRef.current = null;
    setConnection(null);
    setRemoteControlPresence("checking");
    pendingSnapshotRef.current = null;
    lastPublishedSessionUpdatedAtRef.current = null;
    try {
      window.sessionStorage.removeItem(storageKeyRef.current);
      window.localStorage.removeItem(identityStorageKeyRef.current);
    } catch {
      // The stream is still revoked on the server even when session storage is unavailable.
    }
    setNotice(message);
  };

  const handleOwnerAuthorizationLost = (streamId: string) => {
    if (connectionRef.current?.streamId !== streamId) return;

    clearConnection(
      "Сессия организатора истекла или потеряна. Создайте новую ТВ-трансляцию.",
    );
    setShowStopDialog(false);
  };

  const acquirePublisherLease = async (
    current: PublisherConnection,
  ): Promise<PublisherConnection | null> => {
    const latest = connectionRef.current;
    if (
      latest?.streamId === current.streamId &&
      latest.publisherLeaseToken !== current.publisherLeaseToken &&
      latest.status === "connected"
    ) {
      // Another recovery path already renewed this stream's lease. A delayed
      // 423 response must not start a second claim with a different token.
      return latest;
    }

    const activeRecovery = publisherLeaseRecoveryRef.current;
    if (activeRecovery) return activeRecovery;

    const recovery = (async (): Promise<PublisherConnection | null> => {
      const publisherLeaseToken = createPublisherLeaseToken();
      const response = await fetch(
        `/api/tournament-tv/streams/${current.streamId}/lease`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ publisherLeaseToken }),
          cache: "no-store",
          credentials: "same-origin",
        },
      );
      const body = await getResponseBody(response);

      if (response.ok) {
        const next = {
          ...current,
          publisherLeaseToken,
          status: "connected" as const,
        };
        persistConnection(next);
        setNotice("");
        return next;
      }

      if (response.status === 423 && body.error === "publisher_lease_busy") {
        const currentConnection = connectionRef.current;
        if (
          currentConnection?.streamId === current.streamId &&
          currentConnection.publisherLeaseToken !==
            current.publisherLeaseToken &&
          currentConnection.status === "connected"
        ) {
          return currentConnection;
        }

        const next = { ...current, status: "busy" as const };
        persistConnection(next);
        setNotice(
          "Трансляцией управляет другая вкладка. Закройте её или освободите управление, затем повторите попытку.",
        );
        return null;
      }

      if (response.status === 401) {
        handleOwnerAuthorizationLost(current.streamId);
        return null;
      }

      if (response.status === 410) {
        clearConnection(
          "Срок действия трансляции истёк. Создайте новую трансляцию.",
        );
        return null;
      }

      const next = { ...current, status: "offline" as const };
      persistConnection(next);
      setNotice(
        getResponseMessage(body, "Не удалось получить управление трансляцией."),
      );
      return null;
    })();

    publisherLeaseRecoveryRef.current = recovery;
    try {
      return await recovery;
    } finally {
      if (publisherLeaseRecoveryRef.current === recovery) {
        publisherLeaseRecoveryRef.current = null;
      }
    }
  };

  const sendHeartbeat = async () => {
    if (heartbeatInFlightRef.current) return;
    const current = connectionRef.current;
    if (!current || current.status === "busy" || current.status === "expired") {
      return;
    }

    heartbeatInFlightRef.current = true;
    try {
      const response = await fetch(
        `/api/tournament-tv/streams/${current.streamId}/heartbeat`,
        {
          method: "POST",
          headers: {
            [PUBLISHER_LEASE_HEADER]: current.publisherLeaseToken,
          },
          cache: "no-store",
          credentials: "same-origin",
        },
      );
      const body = await getResponseBody(response);

      if (response.ok) {
        const latest = connectionRef.current;
        if (latest?.streamId === current.streamId) {
          persistConnection({ ...latest, status: "connected" });
          setNotice("");
        }
        return;
      }

      if (response.status === 423) {
        await acquirePublisherLease(current);
        return;
      }

      if (response.status === 401) {
        handleOwnerAuthorizationLost(current.streamId);
        return;
      }

      if (response.status === 410) {
        clearConnection("Трансляция остановлена или срок её действия истёк.");
        return;
      }

      if (connectionRef.current?.streamId === current.streamId) {
        persistConnection({ ...current, status: "offline" });
      }
      setNotice(
        getResponseMessage(body, "Нет соединения с сервером трансляции."),
      );
    } catch {
      if (connectionRef.current?.streamId === current.streamId) {
        persistConnection({ ...current, status: "offline" });
      }
      setNotice(
        "Не удалось связаться с сервером. Локальный турнир продолжает работать.",
      );
    } finally {
      heartbeatInFlightRef.current = false;
    }
  };

  const pollRemoteCommands = async () => {
    if (remotePollInFlightRef.current) return;

    const current = connectionRef.current;
    if (
      !current ||
      current.status === "offline" ||
      current.status === "busy" ||
      current.status === "expired"
    ) {
      return;
    }

    remotePollInFlightRef.current = true;
    try {
      const response = await fetch(
        `/api/tournament-tv/streams/${current.streamId}/remote/commands`,
        {
          method: "GET",
          headers: {
            [PUBLISHER_LEASE_HEADER]: current.publisherLeaseToken,
          },
          cache: "no-store",
          credentials: "same-origin",
        },
      );
      const body = await getResponseBody(response);

      if (response.status === 401) {
        handleOwnerAuthorizationLost(current.streamId);
        return;
      }
      if (response.status === 410) {
        clearConnection("Трансляция остановлена или срок её действия истёк.");
        return;
      }
      if (
        !response.ok ||
        !Array.isArray(body.commands) ||
        typeof body.remoteConnected !== "boolean"
      ) {
        if (connectionRef.current?.streamId === current.streamId) {
          setRemoteControlPresence("unavailable");
        }
        return;
      }

      if (connectionRef.current?.streamId === current.streamId) {
        setRemoteControlPresence(
          body.remoteConnected ? "connected" : "disconnected",
        );
      }

      for (const rawCommand of body.commands) {
        if (connectionRef.current?.streamId !== current.streamId) return;

        const parsed =
          tournamentTvRemoteCommandEnvelopeSchema.safeParse(rawCommand);
        if (!parsed.success) continue;

        remoteCommandAckPendingRef.current = true;
        const processedAt = Date.now();
        const serverNow =
          typeof body.serverNow === "number" && Number.isFinite(body.serverNow)
            ? body.serverNow
            : processedAt;
        const tournamentStore = useTournamentStore.getState();
        const hasProcessedCommand = tournamentStore.sessions
          .find((item) => item.id === session.id)
          ?.processedRemoteCommands?.some(
            (item) => item.commandId === parsed.data.commandId,
          );
        const staleMessage = getTournamentTvRemoteCommandStaleMessage(
          parsed.data.command,
          parsed.data.createdAt,
          serverNow,
        );
        const application =
          hasProcessedCommand || !staleMessage
            ? tournamentStore.applyRemoteCommand(
                session.id,
                parsed.data.commandId,
                parsed.data.command,
                processedAt,
                parsed.data.actor,
              )
            : { status: "rejected" as const, message: staleMessage };

        let acknowledgement: Response;
        try {
          acknowledgement = await fetch(
            `/api/tournament-tv/streams/${current.streamId}/remote/commands/${parsed.data.commandId}/ack`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                [PUBLISHER_LEASE_HEADER]: current.publisherLeaseToken,
              },
              body: JSON.stringify({
                status: application.status,
                ...(application.message
                  ? { message: application.message }
                  : {}),
              }),
              cache: "no-store",
              credentials: "same-origin",
            },
          );
        } catch {
          // The command remains queued. A later poll will read its durable result
          // from the local tournament ledger and retry only the acknowledgement.
          continue;
        }

        if (acknowledgement.status === 401) {
          handleOwnerAuthorizationLost(current.streamId);
          return;
        }
        if (acknowledgement.status === 410) {
          clearConnection("Трансляция остановлена или срок её действия истёк.");
          return;
        }
        if (acknowledgement.status === 423 || !acknowledgement.ok) return;

        const latestSession = useTournamentStore
          .getState()
          .sessions.find((item) => item.id === session.id);
        if (latestSession?.status === "completed") {
          // Keep polling until Redis confirms the entire pending queue is empty.
          // Another command may still be awaiting acknowledgement in this batch.
          remoteCommandAckPendingRef.current = true;
          continue;
        }
        remoteCommandAckPendingRef.current = false;
      }

      const latestSession = useTournamentStore
        .getState()
        .sessions.find((item) => item.id === session.id);
      if (
        remoteCommandAckPendingRef.current &&
        latestSession?.status === "completed" &&
        Array.isArray(body.commands) &&
        body.commands.length === 0
      ) {
        // A previous acknowledgement may have succeeded while its HTTP response
        // was lost. An empty durable queue confirms there is nothing left to ack.
        remoteCommandAckPendingRef.current = false;
        void revokeStreamRef.current(false);
      }
    } catch {
      // A missed poll is harmless; the command remains available in Redis.
      // Do not keep showing the last successful presence result as current.
      if (connectionRef.current?.streamId === current.streamId) {
        setRemoteControlPresence("unavailable");
      }
    } finally {
      remotePollInFlightRef.current = false;
    }
  };

  pollRemoteCommandsRef.current = pollRemoteCommands;

  const sendSnapshot = async (pending: PendingSnapshot) => {
    let current = connectionRef.current;
    if (!current || current.status !== "connected") {
      return;
    }

    const send = async (publisherLeaseToken: string) =>
      fetch(`/api/tournament-tv/streams/${current?.streamId}/snapshot`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          [PUBLISHER_LEASE_HEADER]: publisherLeaseToken,
        },
        body: JSON.stringify(pending.payload),
        cache: "no-store",
        credentials: "same-origin",
      });

    try {
      let response = await send(current.publisherLeaseToken);

      if (response.status === 423) {
        const recovered = await acquirePublisherLease(current);
        if (!recovered) return;
        current = recovered;
        response = await send(recovered.publisherLeaseToken);
      }

      const body = await getResponseBody(response);
      if (response.status === 401) {
        handleOwnerAuthorizationLost(current.streamId);
        return;
      }
      if (response.status === 410) {
        clearConnection("Трансляция остановлена или срок её действия истёк.");
        return;
      }
      if (!response.ok) {
        if (connectionRef.current?.streamId === current.streamId) {
          persistConnection({ ...current, status: "offline" });
        }
        setNotice(
          getResponseMessage(
            body,
            "Не удалось обновить снимок турнира на ТВ-экране.",
          ),
        );
        return;
      }

      if (connectionRef.current?.streamId === current.streamId) {
        persistConnection({ ...current, status: "connected" });
        setNotice("");
      }
      lastPublishedSessionUpdatedAtRef.current = pending.sessionUpdatedAt;
    } catch {
      if (connectionRef.current?.streamId === current.streamId) {
        persistConnection({ ...current, status: "offline" });
      }
      setNotice(
        "Не удалось отправить обновление. Повторная отправка произойдёт автоматически.",
      );
    }
  };

  const flushPendingSnapshot = async () => {
    if (publishingRef.current) return;
    const pending = pendingSnapshotRef.current;
    if (!pending) return;

    pendingSnapshotRef.current = null;
    publishingRef.current = true;
    try {
      await sendSnapshot(pending);
    } finally {
      publishingRef.current = false;
      if (pendingSnapshotRef.current) {
        void flushPendingSnapshotRef.current();
      }
    }
  };

  flushPendingSnapshotRef.current = flushPendingSnapshot;

  useEffect(() => {
    setOrigin(window.location.origin);
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isStoredPublisherConnection(parsed)) {
          const restored: PublisherConnection = {
            ...parsed,
            remoteToken: parsed.remoteToken ?? null,
            status: "connecting",
          };
          connectionRef.current = restored;
          setConnection(restored);
          return;
        }
        window.sessionStorage.removeItem(storageKey);
      }

      const sharedRaw = window.localStorage.getItem(identityStorageKey);
      if (!sharedRaw) return;
      const shared: unknown = JSON.parse(sharedRaw);
      if (!isStoredStreamIdentity(shared)) {
        window.localStorage.removeItem(identityStorageKey);
        return;
      }

      const restored: PublisherConnection = {
        ...shared,
        remoteToken: shared.remoteToken ?? null,
        publisherLeaseToken: createPublisherLeaseToken(),
        status: "connecting",
      };
      connectionRef.current = restored;
      setConnection(restored);
      window.sessionStorage.setItem(
        storageKey,
        JSON.stringify({
          streamId: restored.streamId,
          publisherLeaseToken: restored.publisherLeaseToken,
          viewerToken: restored.viewerToken,
          ...(restored.remoteToken
            ? { remoteToken: restored.remoteToken }
            : {}),
        }),
      );
    } catch {
      window.sessionStorage.removeItem(storageKey);
      window.localStorage.removeItem(identityStorageKey);
    }
  }, [storageKey, identityStorageKey]);

  sendHeartbeatRef.current = sendHeartbeat;

  useEffect(() => {
    if (!connection?.streamId) return;

    void sendHeartbeatRef.current();
    const interval = window.setInterval(() => {
      void sendHeartbeatRef.current();
    }, 20_000);

    return () => window.clearInterval(interval);
  }, [connection?.streamId]);

  useEffect(() => {
    if (!connection?.streamId) return;
    setRemoteControlPresence("checking");
  }, [connection?.streamId]);

  useEffect(() => {
    if (!connection?.streamId) return;

    void pollRemoteCommandsRef.current();
    const interval = window.setInterval(() => {
      void pollRemoteCommandsRef.current();
    }, 1_200);

    return () => window.clearInterval(interval);
  }, [connection?.streamId]);

  useEffect(() => {
    if (
      session.status !== "running" ||
      !connection?.streamId ||
      connection.status !== "connected"
    ) {
      return;
    }
    if (lastPublishedSessionUpdatedAtRef.current === session.updatedAt) return;

    const payload = projectTournamentTvSnapshot(session, Date.now());
    if (!payload) return;

    pendingSnapshotRef.current = {
      payload,
      sessionUpdatedAt: session.updatedAt,
    };

    if (publishTimerRef.current !== null) {
      window.clearTimeout(publishTimerRef.current);
    }
    publishTimerRef.current = window.setTimeout(() => {
      publishTimerRef.current = null;
      void flushPendingSnapshotRef.current();
    }, 200);

    return () => {
      if (publishTimerRef.current !== null) {
        window.clearTimeout(publishTimerRef.current);
        publishTimerRef.current = null;
      }
    };
  }, [session, connection?.streamId, connection?.status]);

  useEffect(
    () => () => {
      if (publishTimerRef.current !== null) {
        window.clearTimeout(publishTimerRef.current);
      }
    },
    [],
  );

  const startStream = async () => {
    if (isCreating || session.status !== "running") return;
    setIsCreating(true);
    setNotice("");

    try {
      const snapshot = projectTournamentTvSnapshot(session, Date.now());
      if (!snapshot) {
        throw new Error(
          "ТВ-трансляцию можно включить только для запущенного турнира.",
        );
      }

      const response = await fetch("/api/tournament-tv/streams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(snapshot),
        cache: "no-store",
        credentials: "same-origin",
      });
      const body = await getResponseBody(response);
      if (!response.ok) {
        throw new Error(
          getResponseMessage(body, "Не удалось создать ТВ-трансляцию."),
        );
      }

      if (
        typeof body.streamId !== "string" ||
        typeof body.viewerToken !== "string" ||
        typeof body.publisherLeaseToken !== "string" ||
        typeof body.remoteToken !== "string" ||
        !/^[A-Za-z0-9_-]{43}$/.test(body.remoteToken)
      ) {
        throw new Error("Сервер вернул неполные данные трансляции.");
      }

      const next: PublisherConnection = {
        streamId: body.streamId,
        viewerToken: body.viewerToken,
        publisherLeaseToken: body.publisherLeaseToken,
        remoteToken: body.remoteToken,
        status: "connecting",
      };
      lastPublishedSessionUpdatedAtRef.current = session.updatedAt;
      persistConnection(next);
      setNotice("");
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Не удалось создать ТВ-трансляцию.",
      );
    } finally {
      setIsCreating(false);
    }
  };

  const revokeStream = async (showNotice = true) => {
    const current = connectionRef.current;
    if (!current || isStopping) return;
    setIsStopping(true);

    try {
      const response = await fetch(
        `/api/tournament-tv/streams/${current.streamId}`,
        {
          method: "DELETE",
          cache: "no-store",
          credentials: "same-origin",
        },
      );
      const body = await getResponseBody(response);
      if (response.status === 401) {
        handleOwnerAuthorizationLost(current.streamId);
        return;
      }
      if (!response.ok && response.status !== 410) {
        throw new Error(
          getResponseMessage(body, "Не удалось остановить ТВ-трансляцию."),
        );
      }

      clearConnection("ТВ-трансляция остановлена.");
      setShowStopDialog(false);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Не удалось остановить ТВ-трансляцию.",
      );
    } finally {
      setIsStopping(false);
      if (!showNotice) setShowStopDialog(false);
    }
  };

  useEffect(() => {
    if (session.status === "completed" && connection?.streamId) {
      if (remoteCommandAckPendingRef.current) return;
      void revokeStreamRef.current(false);
    }
  }, [session.status, connection?.streamId]);

  revokeStreamRef.current = revokeStream;

  const shareUrl =
    connection && origin
      ? `${origin}/tournaments/tv?id=${encodeURIComponent(connection.streamId)}#${connection.viewerToken}`
      : "";

  const remoteShareUrl =
    connection?.remoteToken && origin
      ? `${origin}/tournaments/remote?id=${encodeURIComponent(connection.streamId)}#remote=${encodeURIComponent(connection.remoteToken)}&viewer=${encodeURIComponent(connection.viewerToken)}`
      : "";

  const copyShareUrl = async () => {
    if (!shareUrl) return;

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopyLabel("Ссылка скопирована");
    } catch {
      setCopyLabel("Выделите ссылку и скопируйте вручную");
    }
  };

  const copyRemoteShareUrl = async () => {
    if (!remoteShareUrl) return;

    try {
      await navigator.clipboard.writeText(remoteShareUrl);
      setRemoteCopyLabel("Ссылка скопирована");
    } catch {
      setRemoteCopyLabel("Выделите ссылку и скопируйте вручную");
    }
  };

  if (session.status !== "running" && !connection && !notice) return null;

  return (
    <>
      <section
        data-testid="tournament-tv-publisher"
        className="rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold tracking-tight text-[var(--ru-color-text)]">
              {t("Удалённая ТВ-трансляция")}
            </h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-[var(--ru-color-text-muted)]">
              {t(
                "Показывает текущие уровни, таймер, участников и известные стеки на другом устройстве. Локальный турнир продолжает работать независимо от сети.",
              )}
            </p>
          </div>
          {connection ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <span
                data-testid="tournament-tv-publisher-status"
                className={`inline-flex min-h-8 items-center rounded-md border px-2.5 text-xs font-semibold ${
                  connection.status === "connected"
                    ? "border-[var(--ru-color-success)]/30 bg-[var(--ru-color-success)]/10 text-[var(--ru-color-success)]"
                    : connection.status === "busy" ||
                        connection.status === "expired"
                      ? "border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-warning)]/10 text-[var(--ru-color-warning)]"
                      : "border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-muted)]"
                }`}
              >
                {t(getPublisherStatusLabel(connection.status))}
              </span>
              <AppButton
                variant="danger"
                className="min-h-8 px-3 py-1 text-xs"
                onClick={() => setShowStopDialog(true)}
                disabled={isStopping}
              >
                {t("Остановить трансляцию")}
              </AppButton>
            </div>
          ) : session.status === "running" ? (
            <AppButton
              onClick={() => void startStream()}
              className="min-h-9 px-3 py-2 text-xs"
              disabled={isCreating}
              data-testid="tournament-tv-start"
            >
              {t("Включить ТВ-трансляцию")}
            </AppButton>
          ) : null}
        </div>

        {notice && (
          <output
            data-testid="tournament-tv-publisher-notice"
            className="mt-3 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs leading-5 text-[var(--ru-color-text-muted)]"
          >
            {t(notice)}
          </output>
        )}

        {connection && (
          <div className="mt-4 grid gap-4 border-t border-[var(--ru-color-border)] pt-4 sm:grid-cols-[200px_minmax(0,1fr)]">
            <div className="flex flex-col items-center gap-2 rounded-lg border border-[var(--ru-color-border)] bg-white p-3">
              {shareUrl ? (
                <QRCodeSVG
                  value={shareUrl}
                  size={176}
                  level="Q"
                  includeMargin
                  title={t("QR-код подключения к ТВ-трансляции")}
                  data-testid="tournament-tv-qr"
                />
              ) : (
                <div className="h-44 w-44 animate-pulse rounded bg-slate-100" />
              )}
              <p className="text-center text-[11px] font-semibold text-slate-700">
                {t("Откройте камерой телефона")}
              </p>
            </div>

            <div className="flex min-w-0 flex-col gap-3">
              <div>
                <label
                  htmlFor="tournament-tv-share-url"
                  className="text-xs font-semibold text-[var(--ru-color-text)]"
                >
                  {t("Ссылка для ТВ-экрана")}
                </label>
                <input
                  id="tournament-tv-share-url"
                  data-testid="tournament-tv-share-url"
                  value={shareUrl}
                  readOnly
                  className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs text-[var(--ru-color-text)] outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <AppButton
                  variant="secondary"
                  className="min-h-9 px-3 py-2 text-xs"
                  onClick={() => void copyShareUrl()}
                  disabled={!shareUrl}
                >
                  {t(copyLabel)}
                </AppButton>
                {connection.status === "busy" && (
                  <AppButton
                    variant="secondary"
                    className="min-h-9 px-3 py-2 text-xs"
                    onClick={() => void acquirePublisherLease(connection)}
                  >
                    {t("Запросить управление")}
                  </AppButton>
                )}
              </div>

              <p className="text-xs leading-5 text-[var(--ru-color-text-muted)]">
                {t(
                  "Любой, у кого есть эта ссылка или QR-код, сможет видеть имя турнира, имена участников и показываемые стеки. Не публикуйте код доступа в открытом доступе.",
                )}
              </p>
            </div>
          </div>
        )}

        {connection?.remoteToken && remoteShareUrl && (
          <div
            data-testid="tournament-remote-share"
            className="mt-4 grid gap-4 border-t border-[var(--ru-color-border)] pt-4 sm:grid-cols-[200px_minmax(0,1fr)]"
          >
            <div className="flex flex-col items-center gap-2 rounded-lg border border-[var(--ru-color-border)] bg-white p-3">
              <QRCodeSVG
                value={remoteShareUrl}
                size={176}
                level="Q"
                includeMargin
                title={t("QR-код мобильного пульта управления")}
                data-testid="tournament-remote-qr"
              />
              <p className="text-center text-[11px] font-semibold text-slate-700">
                {t("Откройте камерой телефона")}
              </p>
            </div>

            <div className="flex min-w-0 flex-col gap-3">
              <div
                data-testid="tournament-remote-presence"
                aria-live="polite"
                className={`inline-flex w-fit min-h-8 items-center rounded-md border px-2.5 text-xs font-semibold ${
                  connection.status === "connected" &&
                  remoteControlPresence === "connected"
                    ? "border-[var(--ru-color-success)]/30 bg-[var(--ru-color-success)]/10 text-[var(--ru-color-success)]"
                    : "border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] text-[var(--ru-color-text-muted)]"
                }`}
              >
                {t(
                  connection.status !== "connected"
                    ? "Статус мобильного пульта недоступен"
                    : remoteControlPresence === "connected"
                      ? "Мобильный пульт подключён"
                      : remoteControlPresence === "disconnected"
                        ? "Мобильный пульт не подключён"
                        : remoteControlPresence === "unavailable"
                          ? "Не удалось проверить подключение мобильного пульта"
                          : "Проверяем подключение мобильного пульта",
                )}
              </div>

              <div>
                <label
                  htmlFor="tournament-remote-share-url"
                  className="text-xs font-semibold text-[var(--ru-color-text)]"
                >
                  {t("Ссылка для мобильного пульта")}
                </label>
                <input
                  id="tournament-remote-share-url"
                  data-testid="tournament-remote-share-url"
                  value={remoteShareUrl}
                  readOnly
                  className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-3 py-2 text-xs text-[var(--ru-color-text)] outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <AppButton
                  variant="secondary"
                  className="min-h-9 px-3 py-2 text-xs"
                  onClick={() => void copyRemoteShareUrl()}
                  disabled={!remoteShareUrl}
                >
                  {t(remoteCopyLabel)}
                </AppButton>
              </div>

              <p className="text-xs leading-5 text-[var(--ru-color-text-muted)]">
                {t(
                  "Пульт позволяет управлять таймером и участниками. Статус обновляется автоматически по активной аренде управления. Ссылка содержит ключ доступа — передавайте её только доверенному устройству. QR-код ТВ-экрана выше остаётся доступом только для просмотра.",
                )}
              </p>
            </div>
          </div>
        )}

        {connection && !connection.remoteToken && (
          <p className="mt-4 rounded-lg border border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-warning)]/10 px-3 py-2 text-xs leading-5 text-[var(--ru-color-text-muted)]">
            {t(
              "Эта ТВ-трансляция создана старой версией приложения и не содержит ключ мобильного пульта. Остановите её и создайте заново.",
            )}
          </p>
        )}
      </section>

      {showStopDialog && (
        <AppDialog
          title={t("Остановить ТВ-трансляцию?")}
          description={t(
            "Все подключённые ТВ-экраны потеряют доступ к снимку турнира. Сам турнир на этом устройстве продолжит работать.",
          )}
          confirmLabel={t(
            isStopping ? "Останавливаем…" : "Остановить трансляцию",
          )}
          cancelLabel={t("Продолжить трансляцию")}
          danger
          onConfirm={() => void revokeStream()}
          onCancel={() => setShowStopDialog(false)}
        />
      )}
    </>
  );
}
