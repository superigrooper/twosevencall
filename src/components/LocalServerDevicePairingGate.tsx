"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import AppButton from "@/components/AppButton";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  beginLocalServerDevicePairing,
  createLocalServerDevicePairingSecrets,
  LocalServerApiError,
  type LocalServerDevicePairingSecrets,
  type LocalServerDeviceRole,
  pollLocalServerDevicePairing,
} from "@/lib/localServerClient";

const pairingStartPromises = new Map<
  string,
  ReturnType<typeof beginLocalServerDevicePairing>
>();
const pairingStoragePrefix = "twosevencall:device-pairing:";

function pairingStorageKey(token: string): string {
  return pairingStoragePrefix + token;
}

function readOrCreatePairingSecrets(
  token: string,
): LocalServerDevicePairingSecrets {
  const key = pairingStorageKey(token);

  try {
    const stored = sessionStorage.getItem(key);
    if (stored) {
      const parsed: unknown = JSON.parse(stored);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "requestToken" in parsed &&
        "deviceToken" in parsed &&
        typeof parsed.requestToken === "string" &&
        typeof parsed.deviceToken === "string" &&
        /^[A-Za-z0-9_-]{43}$/.test(parsed.requestToken) &&
        /^[A-Za-z0-9_-]{43}$/.test(parsed.deviceToken)
      ) {
        return {
          requestToken: parsed.requestToken,
          deviceToken: parsed.deviceToken,
        };
      }
    }
  } catch {
    // Fall back to new in-memory secrets when tab storage is unavailable.
  }

  const secrets = createLocalServerDevicePairingSecrets();
  try {
    sessionStorage.setItem(key, JSON.stringify(secrets));
  } catch {
    // Pairing can still continue when browser storage is disabled.
  }
  return secrets;
}

function clearPairingSecrets(token: string): void {
  try {
    sessionStorage.removeItem(pairingStorageKey(token));
  } catch {
    // The short-lived secrets are also discarded when this page closes.
  }
}

function beginLocalServerDevicePairingOnce(
  token: string,
  secrets: LocalServerDevicePairingSecrets,
): ReturnType<typeof beginLocalServerDevicePairing> {
  const existing = pairingStartPromises.get(token);
  if (existing) return existing;

  const pending = beginLocalServerDevicePairing(token, secrets).finally(() => {
    pairingStartPromises.delete(token);
  });
  pairingStartPromises.set(token, pending);
  return pending;
}

type PairingStage =
  | "starting"
  | "waiting"
  | "approved"
  | "rejected"
  | "expired"
  | "invalid"
  | "failed";

interface LocalServerDevicePairingGateProps {
  deviceRole: LocalServerDeviceRole;
  deviceId?: string;
  children: (deviceId: string) => ReactNode;
}

function formatCountdown(remainingMs: number): string {
  const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1_000));
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatConfirmationCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

export default function LocalServerDevicePairingGate({
  deviceRole,
  deviceId = "",
  children,
}: LocalServerDevicePairingGateProps) {
  const { t } = useLanguage();
  const translateRef = useRef(t);
  translateRef.current = t;
  const [approvedDeviceId, setApprovedDeviceId] = useState(deviceId);
  const [stage, setStage] = useState<PairingStage>(
    deviceId ? "approved" : "starting",
  );
  const [confirmationCode, setConfirmationCode] = useState("");
  const [expiresAt, setExpiresAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [message, setMessage] = useState("");
  const [isRetrying, setIsRetrying] = useState(false);

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    if (deviceId) {
      setApprovedDeviceId(deviceId);
      setStage("approved");
      return;
    }

    let disposed = false;
    let pollTimer: number | null = null;

    const clearPollTimer = () => {
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
      }
    };

    const schedulePoll = (callback: () => void) => {
      clearPollTimer();
      pollTimer = window.setTimeout(callback, 1_500);
    };

    const approveAndOpen = (nextDeviceId: string) => {
      if (disposed) return;
      clearPollTimer();
      const currentToken = decodeURIComponent(window.location.hash.slice(1));
      clearPairingSecrets(currentToken);
      const url = new URL(window.location.href);
      url.searchParams.set("mode", "local");
      url.searchParams.set("deviceId", nextDeviceId);
      url.hash = "";
      window.history.replaceState(
        window.history.state,
        "",
        url.pathname + url.search,
      );
      setApprovedDeviceId(nextDeviceId);
      setStage("approved");
    };

    const start = async () => {
      let token: string;
      try {
        token = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        setStage("invalid");
        setMessage(
          translateRef.current(
            "QR-приглашение повреждено. Создайте новый код на компьютере.",
          ),
        );
        return;
      }

      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
        setStage("invalid");
        setMessage(
          translateRef.current(
            "QR-приглашение отсутствует или имеет неверный формат.",
          ),
        );
        return;
      }

      const secrets = readOrCreatePairingSecrets(token);

      try {
        const handshake = await beginLocalServerDevicePairingOnce(
          token,
          secrets,
        );
        if (disposed) return;

        if (handshake.role !== deviceRole) {
          setStage("invalid");
          setMessage(
            translateRef.current(
              "Тип QR-приглашения не соответствует этой странице.",
            ),
          );
          return;
        }

        setConfirmationCode(handshake.confirmationCode);
        setExpiresAt(handshake.expiresAt);
        setStage("waiting");

        const poll = async () => {
          if (disposed) return;

          try {
            const result = await pollLocalServerDevicePairing(handshake);
            if (disposed) return;

            switch (result.status) {
              case "approved":
                if (result.device.role !== deviceRole) {
                  setStage("invalid");
                  setMessage(
                    translateRef.current(
                      "Организатор подтвердил другой тип устройства.",
                    ),
                  );
                  return;
                }
                approveAndOpen(result.device.deviceId);
                return;
              case "rejected":
                clearPairingSecrets(token);
                setStage("rejected");
                return;
              case "expired":
                clearPairingSecrets(token);
                setStage("expired");
                return;
              case "pending":
                setExpiresAt(result.expiresAt);
                setIsRetrying(false);
                schedulePoll(() => void poll());
                return;
            }
          } catch (error) {
            if (disposed) return;
            setIsRetrying(true);
            setMessage(
              error instanceof LocalServerApiError
                ? error.message
                : translateRef.current(
                    "Нет связи с компьютером. Повторяем проверку подключения.",
                  ),
            );
            schedulePoll(() => void poll());
          }
        };

        schedulePoll(() => void poll());
      } catch (error) {
        if (disposed) return;
        setStage("failed");
        setMessage(
          error instanceof LocalServerApiError
            ? error.message
            : translateRef.current(
                "Не удалось создать запрос на подключение. Отсканируйте QR-код ещё раз.",
              ),
        );
      }
    };

    void start();

    return () => {
      disposed = true;
      clearPollTimer();
    };
  }, [deviceId, deviceRole]);

  if (approvedDeviceId) {
    return children(approvedDeviceId);
  }

  const remainingMs = Math.max(0, expiresAt - now);
  const roleLabel =
    deviceRole === "viewer" ? t("ТВ-экран") : t("Мобильный пульт");

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--ru-color-app-bg)] px-4 py-8 text-[var(--ru-color-text)]">
      <section className="w-full max-w-md rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-6 sm:p-8">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--ru-color-text-subtle)]">
          TWOSEVENCALL / {t("Подключение устройства")}
        </p>
        <h1 className="mt-2 text-xl font-semibold tracking-tight">
          {t("Подключение")} · {roleLabel}
        </h1>

        {stage === "starting" && (
          <p
            role="status"
            className="mt-4 text-sm text-[var(--ru-color-text-muted)]"
          >
            {t("Создаём защищённый запрос на подключение…")}
          </p>
        )}

        {stage === "waiting" && (
          <>
            <p className="mt-4 text-sm leading-6 text-[var(--ru-color-text-muted)]">
              {t(
                "Сверьте этот код с кодом на компьютере организатора. Доступ появится только после подтверждения.",
              )}
            </p>
            <div className="mt-5 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-4 py-5 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ru-color-text-muted)]">
                {t("Код подтверждения")}
              </p>
              <p className="mt-2 font-mono text-4xl font-semibold tracking-[0.18em] tabular-nums">
                {formatConfirmationCode(confirmationCode)}
              </p>
            </div>
            <p role="status" className="mt-4 text-sm font-medium">
              {isRetrying
                ? t("Восстанавливаем связь с компьютером…")
                : t("Ожидаем подтверждения организатора…")}
            </p>
            {message && (
              <p className="mt-2 text-xs text-[var(--ru-color-text-muted)]">
                {message}
              </p>
            )}
            <p className="mt-3 text-xs text-[var(--ru-color-text-subtle)]">
              {t("Запрос действует ещё")} {formatCountdown(remainingMs)}
            </p>
          </>
        )}

        {stage === "rejected" && (
          <p
            role="alert"
            className="mt-4 text-sm text-[var(--ru-color-danger)]"
          >
            {t(
              "Организатор отклонил запрос. Можно повторно отсканировать тот же QR, пока приглашение не истекло.",
            )}
          </p>
        )}

        {stage === "expired" && (
          <p
            role="alert"
            className="mt-4 text-sm text-[var(--ru-color-danger)]"
          >
            {t(
              "Время подтверждения истекло. Отсканируйте тот же QR ещё раз; если истёк срок приглашения, попросите новый.",
            )}
          </p>
        )}

        {(stage === "invalid" || stage === "failed") && (
          <p
            role="alert"
            className="mt-4 text-sm text-[var(--ru-color-danger)]"
          >
            {message}
          </p>
        )}

        {(stage === "rejected" ||
          stage === "expired" ||
          stage === "failed") && (
          <AppButton
            className="mt-5 w-full"
            onClick={() => {
              window.location.reload();
            }}
          >
            {t("Повторить подключение")}
          </AppButton>
        )}
      </section>
    </main>
  );
}
