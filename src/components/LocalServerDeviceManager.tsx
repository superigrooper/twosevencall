"use client";

import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppButton from "@/components/AppButton";
import AppDialog from "@/components/AppDialog";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  createLocalServerDevicePairing,
  decideLocalServerDeviceRequest,
  getLocalServerNetworkAddresses,
  LocalServerApiError,
  type LocalServerDevicePairing,
  type LocalServerDeviceRole,
  type LocalServerDeviceSession,
  type LocalServerNetworkAddress,
  type LocalServerPendingDeviceRequest,
  listLocalServerDevices,
  listLocalServerPendingDeviceRequests,
  revokeAllLocalServerDevices,
  revokeLocalServerDevice,
  revokeLocalServerPendingPairings,
} from "@/lib/localServerClient";

interface LocalServerDeviceManagerProps {
  sessionId: string;
  canCreatePairings: boolean;
  onAuthenticationRequired?: () => void;
}

type RevokeRequest =
  { type: "device"; deviceId: string } | { type: "all" } | null;

type PairingDecisionRequest = {
  request: LocalServerPendingDeviceRequest;
  decision: "approve" | "reject";
} | null;

function buildPairingUrl(
  origin: string,
  address: string,
  token: string,
  role: LocalServerDeviceRole,
): string {
  const pathname =
    role === "remote"
      ? "/tournaments/remote?mode=local"
      : "/tournaments/tv?mode=local";
  const url = new URL(pathname, origin);
  url.hostname = address;
  url.hash = token;
  return url.toString();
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

function getRoleLabel(
  role: LocalServerDeviceRole,
  t: (source: string) => string,
): string {
  return role === "viewer"
    ? t("Экран просмотра (Viewer)")
    : t("Мобильный пульт (Remote)");
}

export default function LocalServerDeviceManager({
  sessionId,
  canCreatePairings,
  onAuthenticationRequired,
}: LocalServerDeviceManagerProps) {
  const { t, language } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [devices, setDevices] = useState<LocalServerDeviceSession[]>([]);
  const [pendingRequests, setPendingRequests] = useState<
    LocalServerPendingDeviceRequest[]
  >([]);
  const [addresses, setAddresses] = useState<LocalServerNetworkAddress[]>([]);
  const [selectedAddress, setSelectedAddress] = useState("");
  const [origin, setOrigin] = useState("");
  const [pairings, setPairings] = useState<LocalServerDevicePairing[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [revokeRequest, setRevokeRequest] = useState<RevokeRequest>(null);
  const [pairingDecisionRequest, setPairingDecisionRequest] =
    useState<PairingDecisionRequest>(null);
  const onAuthenticationRequiredRef = useRef(onAuthenticationRequired);
  onAuthenticationRequiredRef.current = onAuthenticationRequired;

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(language === "en" ? "en-US" : "ru-RU", {
        dateStyle: "medium",
        timeStyle: "short",
      }),
    [language],
  );

  const handleRequestError = useCallback(
    (error: unknown, fallback: string) => {
      if (error instanceof LocalServerApiError && error.status === 401) {
        onAuthenticationRequiredRef.current?.();
        return;
      }

      setErrorMessage(t(fallback));
    },
    [t],
  );

  const refreshDevices = useCallback(async () => {
    try {
      const [nextDevices, nextRequests] = await Promise.all([
        listLocalServerDevices(sessionId),
        listLocalServerPendingDeviceRequests(sessionId),
      ]);
      setDevices(nextDevices);
      setPendingRequests(nextRequests);
    } catch (error) {
      handleRequestError(
        error,
        "Не удалось обновить список подключённых устройств.",
      );
    }
  }, [handleRequestError, sessionId]);

  const loadPanel = useCallback(async () => {
    setIsLoading(true);
    setNow(Date.now());
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const [nextDevices, nextAddresses, nextRequests] = await Promise.all([
        listLocalServerDevices(sessionId),
        getLocalServerNetworkAddresses(),
        listLocalServerPendingDeviceRequests(sessionId),
      ]);
      setDevices(nextDevices);
      setPendingRequests(nextRequests);
      setAddresses(nextAddresses);
      setSelectedAddress((current) =>
        nextAddresses.some((item) => item.address === current)
          ? current
          : (nextAddresses[0]?.address ?? ""),
      );
      setOrigin(window.location.origin);
    } catch (error) {
      handleRequestError(
        error,
        "Не удалось загрузить список устройств и LAN-адреса.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [handleRequestError, sessionId]);

  useEffect(() => {
    if (!isOpen) return;

    void loadPanel();
    const refreshInterval = window.setInterval(() => {
      void refreshDevices();
    }, 2_500);

    return () => window.clearInterval(refreshInterval);
  }, [isOpen, loadPanel, refreshDevices]);

  const visiblePairings = useMemo(
    () => pairings.filter((pairing) => pairing.expiresAt > now),
    [now, pairings],
  );

  useEffect(() => {
    if (
      !isOpen ||
      (visiblePairings.length === 0 && pendingRequests.length === 0)
    ) {
      return;
    }

    const clockInterval = window.setInterval(() => {
      const currentTime = Date.now();
      setNow(currentTime);
      setPairings((current) =>
        current.filter((pairing) => pairing.expiresAt > currentTime),
      );
    }, 1_000);

    return () => window.clearInterval(clockInterval);
  }, [isOpen, pendingRequests.length, visiblePairings.length]);

  const handleCreatePairing = async (role: LocalServerDeviceRole) => {
    if (isMutating || !selectedAddress) return;

    setIsMutating(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const response = await createLocalServerDevicePairing(sessionId, role);
      setPairings((current) => [...current, response.pairing]);
      setNow(Date.now());
      setSuccessMessage(
        t("Приглашение создано. Оно действительно пять минут."),
      );
    } catch (error) {
      if (error instanceof LocalServerApiError && error.status === 409) {
        handleRequestError(
          error,
          role === "remote"
            ? "Мобильный пульт уже подключён к этому турниру."
            : "Турнир больше не запущен. Обновите состояние и повторите попытку.",
        );
      } else {
        handleRequestError(
          error,
          "Не удалось создать приглашение для устройства.",
        );
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleCopyLink = async (value: string) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard API is unavailable.");
      }
      await navigator.clipboard.writeText(value);
      setSuccessMessage(t("Ссылка скопирована."));
    } catch {
      setErrorMessage(
        t("Не удалось скопировать ссылку. Скопируйте её из поля."),
      );
    }
  };

  const handleRevokePendingPairings = async () => {
    if (isMutating) return;

    setIsMutating(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      await revokeLocalServerPendingPairings(sessionId);
      setPairings([]);
      setPendingRequests([]);
      setSuccessMessage(t("Все ожидающие приглашения отменены."));
    } catch (error) {
      handleRequestError(
        error,
        "Не удалось отменить приглашения для устройств.",
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleDecidePairingRequest = async () => {
    if (!pairingDecisionRequest || isMutating) return;

    const { request, decision } = pairingDecisionRequest;
    setIsMutating(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const result = await decideLocalServerDeviceRequest(
        sessionId,
        request.requestId,
        decision,
      );
      setPendingRequests((current) =>
        current.filter((item) => item.requestId !== request.requestId),
      );
      setPairingDecisionRequest(null);
      setSuccessMessage(
        result.status === "approved"
          ? t("Устройство подключено. Доступ разрешён.")
          : t("Запрос подключения отклонён."),
      );
      await refreshDevices();
    } catch (error) {
      handleRequestError(
        error,
        decision === "approve"
          ? "Не удалось подтвердить подключение. Запрос мог истечь или мобильный пульт уже подключён."
          : "Не удалось отклонить запрос подключения.",
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeRequest || isMutating) return;

    setIsMutating(true);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      if (revokeRequest.type === "device") {
        await revokeLocalServerDevice(sessionId, revokeRequest.deviceId);
        setDevices((current) =>
          current.filter(
            (device) => device.deviceId !== revokeRequest.deviceId,
          ),
        );
        setSuccessMessage(t("Доступ устройства отозван."));
      } else {
        await revokeAllLocalServerDevices(sessionId);
        setDevices([]);
        setPairings([]);
        setPendingRequests([]);
        setSuccessMessage(t("Доступ всех устройств и приглашения отозваны."));
      }
      setRevokeRequest(null);
    } catch (error) {
      handleRequestError(error, "Не удалось отозвать доступ устройства.");
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <section
      aria-label={t("Устройства локального турнира")}
      className="mt-4 rounded-xl border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[var(--ru-color-text)]">
            {t("Устройства и QR-подключение")}
          </h3>
          <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
            {t("Подключайте телевизор для просмотра и телефон для управления.")}
          </p>
        </div>
        <AppButton
          variant="secondary"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((current) => !current)}
        >
          {isOpen ? t("Скрыть устройства") : t("Устройства и QR-подключение")}
        </AppButton>
      </div>

      {isOpen && (
        <div className="mt-4 space-y-5">
          {isLoading && (
            <p
              role="status"
              className="text-sm text-[var(--ru-color-text-muted)]"
            >
              {t("Загружаем устройства и адреса сети…")}
            </p>
          )}

          {errorMessage && (
            <p
              role="alert"
              className="rounded-lg border border-[var(--ru-color-danger)]/25 bg-[var(--ru-color-danger)]/5 px-3 py-2 text-sm text-[var(--ru-color-danger)]"
            >
              {errorMessage}
            </p>
          )}

          {successMessage && (
            <p role="status" className="text-sm text-[var(--ru-color-success)]">
              {successMessage}
            </p>
          )}

          <div className="rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-3 sm:p-4">
            <label className="block text-xs font-semibold text-[var(--ru-color-text-muted)]">
              {t("Адрес локальной сети для подключения")}
              <select
                value={selectedAddress}
                onChange={(event) => setSelectedAddress(event.target.value)}
                disabled={addresses.length === 0}
                className="mt-2 min-h-11 w-full rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] px-3 py-2 text-sm font-medium text-[var(--ru-color-text)] outline-none focus:border-[var(--ru-color-focus)] focus:ring-2 focus:ring-[var(--ru-color-focus)]/15"
              >
                {addresses.map((item) => (
                  <option key={item.address} value={item.address}>
                    {item.address} · {item.interfaceName}
                  </option>
                ))}
              </select>
            </label>
            {addresses.length === 0 && !isLoading && (
              <p className="mt-2 text-sm text-[var(--ru-color-warning)]">
                {t(
                  "Не найдены частные IPv4-адреса. Проверьте подключение компьютера к локальной сети.",
                )}
              </p>
            )}
            <p className="mt-2 text-xs leading-5 text-[var(--ru-color-text-subtle)]">
              {t(
                "Телефон и телевизор должны быть подключены к той же локальной сети. Порт сервера сохраняется автоматически.",
              )}
            </p>
          </div>

          {canCreatePairings ? (
            <div className="flex flex-wrap gap-2">
              <AppButton
                disabled={isLoading || isMutating || !selectedAddress}
                onClick={() => void handleCreatePairing("viewer")}
              >
                {t("Создать QR для телевизора")}
              </AppButton>
              <AppButton
                variant="secondary"
                disabled={isLoading || isMutating || !selectedAddress}
                onClick={() => void handleCreatePairing("remote")}
              >
                {t("Создать QR для мобильного пульта")}
              </AppButton>
            </div>
          ) : (
            <p className="text-sm text-[var(--ru-color-text-muted)]">
              {t(
                "Новые устройства можно подключить только пока турнир запущен.",
              )}
            </p>
          )}

          {pendingRequests.length > 0 && (
            <section className="space-y-3 rounded-lg border border-[var(--ru-color-warning)]/30 bg-[var(--ru-color-surface)] p-3 sm:p-4">
              <div>
                <h4 className="text-sm font-semibold text-[var(--ru-color-text)]">
                  {t("Ожидают подтверждения")} ({pendingRequests.length})
                </h4>
                <p className="mt-1 text-xs leading-5 text-[var(--ru-color-text-muted)]">
                  {t(
                    "Сверьте шестизначный код на Mac с кодом на нужном устройстве. Разрешайте доступ только при полном совпадении.",
                  )}
                </p>
              </div>

              <div className="space-y-2">
                {pendingRequests.map((request) => (
                  <article
                    key={request.requestId}
                    className="flex flex-col gap-3 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--ru-color-text)]">
                        {getRoleLabel(request.role, t)}
                      </p>
                      <p className="mt-1 font-mono text-2xl font-semibold tracking-[0.16em] tabular-nums text-[var(--ru-color-text)]">
                        {formatConfirmationCode(request.confirmationCode)}
                      </p>
                      <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                        {t("Запрос действует ещё")}{" "}
                        {formatCountdown(request.expiresAt - now)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 sm:shrink-0">
                      <AppButton
                        variant="secondary"
                        disabled={isMutating}
                        onClick={() =>
                          setPairingDecisionRequest({
                            request,
                            decision: "reject",
                          })
                        }
                      >
                        {t("Отклонить")}
                      </AppButton>
                      <AppButton
                        disabled={isMutating}
                        onClick={() =>
                          setPairingDecisionRequest({
                            request,
                            decision: "approve",
                          })
                        }
                      >
                        {t("Разрешить доступ")}
                      </AppButton>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {visiblePairings.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-[var(--ru-color-text)]">
                  {t("Активные QR-приглашения")}
                </h4>
                <AppButton
                  variant="secondary"
                  disabled={isMutating}
                  onClick={() => void handleRevokePendingPairings()}
                >
                  {t("Отменить все приглашения")}
                </AppButton>
              </div>

              <div className="grid gap-3 lg:grid-cols-2">
                {visiblePairings.map((pairing) => {
                  const link =
                    origin && selectedAddress
                      ? buildPairingUrl(
                          origin,
                          selectedAddress,
                          pairing.token,
                          pairing.role,
                        )
                      : "";

                  return (
                    <article
                      key={pairing.token}
                      className="flex min-w-0 flex-col gap-3 rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)] p-3 sm:flex-row sm:items-start"
                    >
                      <div className="flex shrink-0 justify-center rounded-lg bg-white p-2">
                        {link && (
                          <QRCodeSVG
                            value={link}
                            size={176}
                            level="M"
                            title={t("QR-приглашение для устройства")}
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[var(--ru-color-text)]">
                          {getRoleLabel(pairing.role, t)}
                        </p>
                        <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                          {t("Срок действия")}:{" "}
                          {formatCountdown(pairing.expiresAt - now)}
                        </p>
                        <label className="mt-3 block text-xs font-medium text-[var(--ru-color-text-muted)]">
                          {t("Ссылка для подключения")}
                          <input
                            readOnly
                            aria-label={t("Ссылка для подключения")}
                            value={link}
                            className="mt-1 min-h-10 w-full rounded-md border border-[var(--ru-color-border)] bg-[var(--ru-color-surface-muted)] px-2 py-2 text-xs text-[var(--ru-color-text)]"
                            onFocus={(event) => event.currentTarget.select()}
                          />
                        </label>
                        <AppButton
                          variant="secondary"
                          className="mt-2 w-full"
                          disabled={!link}
                          onClick={() => void handleCopyLink(link)}
                        >
                          {t("Копировать ссылку")}
                        </AppButton>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-[var(--ru-color-text)]">
                {t("Подключённые устройства")} ({devices.length})
              </h4>
              <div className="flex flex-wrap gap-2">
                <AppButton
                  variant="secondary"
                  disabled={isLoading || isMutating}
                  onClick={() => void refreshDevices()}
                >
                  {t("Обновить список")}
                </AppButton>
                {devices.length > 0 && (
                  <AppButton
                    variant="secondary"
                    disabled={isMutating}
                    onClick={() => setRevokeRequest({ type: "all" })}
                  >
                    {t("Отключить все")}
                  </AppButton>
                )}
              </div>
            </div>

            {devices.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[var(--ru-color-border)] px-3 py-4 text-sm text-[var(--ru-color-text-muted)]">
                {t("Пока нет подключённых устройств.")}
              </p>
            ) : (
              <ul className="divide-y divide-[var(--ru-color-border)] rounded-lg border border-[var(--ru-color-border)] bg-[var(--ru-color-surface)]">
                {devices.map((device) => (
                  <li
                    key={device.deviceId}
                    className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--ru-color-text)]">
                        {getRoleLabel(device.role, t)}
                      </p>
                      <p className="mt-1 break-all text-xs text-[var(--ru-color-text-subtle)]">
                        ID: {device.deviceId}
                      </p>
                      <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                        {t("Последняя активность")}:{" "}
                        {dateFormatter.format(device.lastSeenAt)}
                      </p>
                      <p className="mt-1 text-xs text-[var(--ru-color-text-muted)]">
                        {t("Действует до")}:{" "}
                        {dateFormatter.format(device.expiresAt)}
                      </p>
                    </div>
                    <AppButton
                      variant="secondary"
                      disabled={isMutating}
                      onClick={() =>
                        setRevokeRequest({
                          type: "device",
                          deviceId: device.deviceId,
                        })
                      }
                    >
                      {t("Отключить")}
                    </AppButton>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {pairingDecisionRequest && (
        <AppDialog
          dialogRole="alertdialog"
          title={t(
            pairingDecisionRequest.decision === "approve"
              ? "Подтвердить подключение устройства?"
              : "Отклонить запрос подключения?",
          )}
          description={t(
            pairingDecisionRequest.decision === "approve"
              ? `Разрешайте доступ только если код ${formatConfirmationCode(pairingDecisionRequest.request.confirmationCode)} совпадает с кодом на нужном устройстве. После подтверждения устройство получит доступ к этому турниру.`
              : "Запрос будет отклонён, и это устройство не получит доступ. Само QR-приглашение останется активным до истечения срока и его можно будет отсканировать повторно.",
          )}
          confirmLabel={t(
            pairingDecisionRequest.decision === "approve"
              ? "Разрешить устройство"
              : "Отклонить запрос",
          )}
          cancelLabel={t("Отмена")}
          danger={pairingDecisionRequest.decision === "reject"}
          onCancel={() => setPairingDecisionRequest(null)}
          onConfirm={() => void handleDecidePairingRequest()}
        />
      )}

      {revokeRequest && (
        <AppDialog
          dialogRole="alertdialog"
          title={t(
            revokeRequest.type === "all"
              ? "Отключить все устройства?"
              : "Отозвать доступ устройства?",
          )}
          description={t(
            revokeRequest.type === "all"
              ? "Все подключённые устройства и ожидающие приглашения потеряют доступ к этому турниру."
              : "Устройство будет отключено от турнира. Его открытая ТВ-страница или пульт потеряют доступ.",
          )}
          confirmLabel={t("Отозвать доступ")}
          cancelLabel={t("Отмена")}
          danger
          onCancel={() => setRevokeRequest(null)}
          onConfirm={() => void handleConfirmRevoke()}
        />
      )}
    </section>
  );
}
