import type { TournamentApplicationCommand } from "@/lib/tournamentApplicationCommand";
import type { TournamentTvRemoteCommand } from "@/lib/tournamentTvRemote";
import type { TournamentTvSnapshotPayload } from "@/lib/tournamentTvSnapshot";
import type {
  TournamentGameType,
  TournamentSession,
  TournamentSettings,
  TournamentTemplate,
} from "@/types/tournament";

export type LocalServerDeviceRole = "viewer" | "remote";

export interface LocalServerDeviceSession {
  deviceId: string;
  sessionId: string;
  role: LocalServerDeviceRole;
  createdAt: number;
  expiresAt: number;
  lastSeenAt: number;
  revokedAt: number | null;
}

export interface LocalServerDevicePairing {
  token: string;
  role: LocalServerDeviceRole;
  createdAt: number;
  expiresAt: number;
}

export interface LocalServerPendingDeviceRequest {
  requestId: string;
  sessionId: string;
  deviceId: string;
  role: LocalServerDeviceRole;
  confirmationCode: string;
  createdAt: number;
  expiresAt: number;
}

export interface LocalServerDevicePairingHandshake {
  requestToken: string;
  deviceToken: string;
  role: LocalServerDeviceRole;
  confirmationCode: string;
  expiresAt: number;
}

export interface LocalServerDevicePairingSecrets {
  requestToken: string;
  deviceToken: string;
}

export type LocalServerDevicePairingStatus =
  | { status: "pending"; expiresAt: number }
  | {
      status: "approved";
      device: {
        deviceId: string;
        sessionId: string;
        role: LocalServerDeviceRole;
        expiresAt: number;
      };
    }
  | { status: "rejected" | "expired" };

export interface LocalServerNetworkAddress {
  interfaceName: string;
  address: string;
}

export interface LocalServerSessionRecord {
  session: TournamentSession;
  revision: number;
}

export interface LocalServerBackupPreview {
  status: "preview";
  sourceHash: string;
  sourceApp: "twosevencall" | "raise-up";
  backupCreatedAt: string;
  sourceStoreVersion: number | null;
  sessions: number;
  templates: number;
  participants: number;
  events: number;
  warnings: string[];
}

export interface LocalServerBackupImportResult {
  status: "imported" | "duplicate";
  sessionsImported: number;
  templatesImported: number;
  preImportBackup?: string;
  warnings: string[];
}

export interface LocalServerCommandReceipt {
  commandId: string;
  status: "applied" | "rejected";
  revision: number;
  code: string | null;
  message: string | null;
  processedAt: number;
}

export type LocalServerCommandResponse =
  | {
      status: "applied" | "duplicate";
      current: LocalServerSessionRecord | null;
      receipt: LocalServerCommandReceipt;
      notification?: {
        sessionId: string;
        revision: number;
      };
    }
  | {
      status: "rejected";
      current: LocalServerSessionRecord | null;
      receipt: LocalServerCommandReceipt;
      code: string | null;
      message: string | null;
    }
  | {
      status: "conflict";
      current: LocalServerSessionRecord | null;
      error: "revision_conflict";
      message: string;
    }
  | {
      status: "idempotency-key-reuse";
      current: LocalServerSessionRecord | null;
      receipt: LocalServerCommandReceipt;
      error: "idempotency_key_reuse";
      message: string;
    };

export type LocalServerCreateDraftInput =
  | {
      name: string;
      settings: TournamentSettings;
      gameType?: TournamentGameType;
      players?: string[];
      templateId?: never;
    }
  | {
      templateId: string;
      name?: string;
      gameType?: TournamentGameType;
      players?: string[];
      settings?: never;
    };

export interface LocalServerCommandInput {
  commandId: string;
  expectedRevision: number;
  command: TournamentApplicationCommand;
}

export interface LocalServerRemoteCommandInput {
  commandId: string;
  expectedRevision: number;
  command: TournamentTvRemoteCommand;
}

export type LocalServerRemoteCommandResponse =
  | {
      status: "applied" | "duplicate";
      current: {
        revision: number;
        snapshot: TournamentTvSnapshotPayload | null;
      } | null;
      receipt: LocalServerCommandReceipt;
      notification?: {
        sessionId: string;
        revision: number;
      };
    }
  | {
      status: "rejected";
      current: {
        revision: number;
        snapshot: TournamentTvSnapshotPayload | null;
      } | null;
      receipt: LocalServerCommandReceipt;
      code: string | null;
      message: string | null;
    }
  | {
      status: "conflict";
      current: {
        revision: number;
        snapshot: TournamentTvSnapshotPayload | null;
      } | null;
      error: "revision_conflict";
      message: string;
    }
  | {
      status: "idempotency-key-reuse";
      current: {
        revision: number;
        snapshot: TournamentTvSnapshotPayload | null;
      } | null;
      receipt: LocalServerCommandReceipt;
      error: "idempotency_key_reuse";
      message: string;
    };

export type LocalServerProfileState =
  | { profile: "web" }
  | { profile: "local"; storage: "sqlite" }
  | { profile: "unavailable"; code: string };

export class LocalServerApiError extends Error {
  readonly code: string;
  readonly status: number | null;
  readonly details: unknown;

  constructor(
    code: string,
    message: string,
    status: number | null,
    details: unknown = null,
  ) {
    super(message);
    this.name = "LocalServerApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getErrorDetails(
  payload: unknown,
  status: number,
): { code: string; message: string } {
  if (isRecord(payload)) {
    return {
      code: typeof payload.error === "string" ? payload.error : "http_error",
      message:
        typeof payload.message === "string"
          ? payload.message
          : `Локальный сервер вернул HTTP ${status}.`,
    };
  }

  return {
    code: "http_error",
    message: `Локальный сервер вернул HTTP ${status}.`,
  };
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  acceptedErrorStatuses: number[] = [],
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      cache: "no-store",
      credentials: "same-origin",
      headers,
    });
  } catch {
    throw new LocalServerApiError(
      "network_error",
      "Не удалось связаться с локальным сервером.",
      null,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok && !acceptedErrorStatuses.includes(response.status)) {
    const error = getErrorDetails(payload, response.status);
    throw new LocalServerApiError(
      error.code,
      error.message,
      response.status,
      payload,
    );
  }

  if (payload === null) {
    throw new LocalServerApiError(
      "invalid_response",
      "Локальный сервер вернул некорректный ответ.",
      response.status,
    );
  }

  return payload as T;
}

/**
 * Detects the explicit local profile without exposing environment variables.
 * A 404 means the local profile is disabled; a 503 means it is enabled but
 * its local storage is unavailable.
 */
export async function detectLocalServerProfile(): Promise<LocalServerProfileState> {
  let response: Response;
  try {
    response = await fetch("/api/local/health", {
      cache: "no-store",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
  } catch {
    return { profile: "unavailable", code: "network_error" };
  }

  if (response.status === 404) {
    return { profile: "web" };
  }

  const payload: unknown = await response.json().catch(() => null);
  if (
    response.ok &&
    isRecord(payload) &&
    payload.status === "ok" &&
    payload.profile === "local" &&
    payload.storage === "sqlite"
  ) {
    return { profile: "local", storage: "sqlite" };
  }

  const code =
    isRecord(payload) && typeof payload.code === "string"
      ? payload.code
      : `http_${response.status}`;

  return { profile: "unavailable", code };
}

export function bootstrapLocalServerHost(bootstrapToken: string): Promise<{
  authenticated: true;
  role: "host";
  expiresInSeconds: number;
}> {
  if (!bootstrapToken) {
    throw new LocalServerApiError(
      "missing_bootstrap_token",
      "Введите bootstrap-секрет локального сервера.",
      null,
    );
  }

  return requestJson<{
    authenticated: true;
    role: "host";
    expiresInSeconds: number;
  }>("/api/local/auth/bootstrap", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${bootstrapToken}`,
    },
  });
}

export function logoutLocalServerHost(): Promise<{ authenticated: false }> {
  return requestJson<{ authenticated: false }>("/api/local/auth/logout", {
    method: "POST",
  });
}

export async function listLocalServerSessions(): Promise<
  LocalServerSessionRecord[]
> {
  const response = await requestJson<{
    sessions: LocalServerSessionRecord[];
  }>("/api/local/sessions");
  return response.sessions;
}

export function getLocalServerSession(
  sessionId: string,
): Promise<LocalServerSessionRecord> {
  return requestJson<LocalServerSessionRecord>(
    `/api/local/sessions/${encodeURIComponent(sessionId)}`,
  );
}

export function createLocalServerDraft(
  input: LocalServerCreateDraftInput,
): Promise<LocalServerSessionRecord> {
  return requestJson<LocalServerSessionRecord>("/api/local/sessions", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function listLocalServerTemplates(): Promise<
  TournamentTemplate[]
> {
  const response = await requestJson<{
    templates: TournamentTemplate[];
  }>("/api/local/templates");
  return response.templates;
}

export function createLocalServerTemplate(
  sessionId: string,
  name?: string,
): Promise<{ template: TournamentTemplate }> {
  return requestJson<{ template: TournamentTemplate }>("/api/local/templates", {
    method: "POST",
    body: JSON.stringify({
      sessionId,
      ...(name === undefined ? {} : { name }),
    }),
  });
}

export function renameLocalServerTemplate(
  templateId: string,
  name: string,
): Promise<{ template: TournamentTemplate }> {
  return requestJson<{ template: TournamentTemplate }>(
    `/api/local/templates/${encodeURIComponent(templateId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ name }),
    },
  );
}

export function deleteLocalServerTemplate(templateId: string): Promise<{
  deleted: true;
  updatedSessions: Array<{ sessionId: string; revision: number }>;
}> {
  return requestJson<{
    deleted: true;
    updatedSessions: Array<{ sessionId: string; revision: number }>;
  }>(`/api/local/templates/${encodeURIComponent(templateId)}`, {
    method: "DELETE",
  });
}

export function submitLocalServerCommand(
  sessionId: string,
  input: LocalServerCommandInput,
): Promise<LocalServerCommandResponse> {
  return requestJson<LocalServerCommandResponse>(
    `/api/local/sessions/${encodeURIComponent(sessionId)}/commands`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    [409, 422],
  );
}

export function previewLocalServerBackup(
  rawBackup: string,
): Promise<LocalServerBackupPreview> {
  return requestJson<LocalServerBackupPreview>(
    "/api/local/import/backup?action=preview",
    {
      method: "POST",
      body: rawBackup,
    },
  );
}

export function applyLocalServerBackup(
  rawBackup: string,
  sourceHash: string,
): Promise<LocalServerBackupImportResult> {
  return requestJson<LocalServerBackupImportResult>(
    "/api/local/import/backup?action=apply",
    {
      method: "POST",
      headers: {
        "x-twosevencall-backup-confirmation": sourceHash,
      },
      body: rawBackup,
    },
  );
}

export async function listLocalServerDevices(
  sessionId: string,
): Promise<LocalServerDeviceSession[]> {
  const response = await requestJson<{
    devices: LocalServerDeviceSession[];
  }>(`/api/local/sessions/${encodeURIComponent(sessionId)}/devices`);
  return response.devices;
}

export function createLocalServerDevicePairing(
  sessionId: string,
  role: LocalServerDeviceRole,
): Promise<{ pairing: LocalServerDevicePairing }> {
  return requestJson(
    `/api/local/sessions/${encodeURIComponent(sessionId)}/devices/pairings`,
    {
      method: "POST",
      body: JSON.stringify({ role }),
    },
  );
}

function createLocalServerPairingSecret(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join(
    "",
  );
  return globalThis
    .btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/g, "");
}

export function createLocalServerDevicePairingSecrets(): LocalServerDevicePairingSecrets {
  return {
    requestToken: createLocalServerPairingSecret(),
    deviceToken: createLocalServerPairingSecret(),
  };
}

export async function beginLocalServerDevicePairing(
  token: string,
  secrets: LocalServerDevicePairingSecrets = createLocalServerDevicePairingSecrets(),
): Promise<LocalServerDevicePairingHandshake> {
  const { requestToken, deviceToken } = secrets;
  const response = await requestJson<{
    request: {
      role: LocalServerDeviceRole;
      confirmationCode: string;
      expiresAt: number;
      status: "pending";
    };
  }>(
    "/api/local/devices/claim",
    {
      method: "POST",
      body: JSON.stringify({ token, requestToken, deviceToken }),
    },
    [202],
  );

  return {
    requestToken,
    deviceToken,
    role: response.request.role,
    confirmationCode: response.request.confirmationCode,
    expiresAt: response.request.expiresAt,
  };
}

export function pollLocalServerDevicePairing(
  handshake: Pick<
    LocalServerDevicePairingHandshake,
    "requestToken" | "deviceToken"
  >,
): Promise<LocalServerDevicePairingStatus> {
  return requestJson<LocalServerDevicePairingStatus>(
    "/api/local/devices/claim/status",
    {
      method: "POST",
      body: JSON.stringify({
        requestToken: handshake.requestToken,
        deviceToken: handshake.deviceToken,
      }),
    },
    [202],
  );
}

export interface StoredLocalServerDevicePairing {
  pairingToken: string;
  requestToken: string;
  deviceToken: string;
  role: LocalServerDeviceRole;
  confirmationCode: string | null;
  expiresAt: number | null;
}

const localDevicePairingStorage = new Map<
  LocalServerDeviceRole,
  StoredLocalServerDevicePairing
>();
const LOCAL_DEVICE_PAIRING_STORAGE_PREFIX =
  "twosevencall:local-device-pairing:";
const LOCAL_PAIRING_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function readStoredLocalServerDevicePairing(
  role: LocalServerDeviceRole,
): StoredLocalServerDevicePairing | null {
  const memoryValue = localDevicePairingStorage.get(role) ?? null;

  try {
    const raw = window.sessionStorage.getItem(
      `${LOCAL_DEVICE_PAIRING_STORAGE_PREFIX}${role}`,
    );
    if (!raw) return memoryValue;

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return memoryValue;

    if (
      parsed.role !== role ||
      typeof parsed.pairingToken !== "string" ||
      !LOCAL_PAIRING_TOKEN_PATTERN.test(parsed.pairingToken) ||
      typeof parsed.requestToken !== "string" ||
      !LOCAL_PAIRING_TOKEN_PATTERN.test(parsed.requestToken) ||
      typeof parsed.deviceToken !== "string" ||
      !LOCAL_PAIRING_TOKEN_PATTERN.test(parsed.deviceToken) ||
      (parsed.confirmationCode !== null &&
        (typeof parsed.confirmationCode !== "string" ||
          !/^\d{6}$/.test(parsed.confirmationCode))) ||
      (parsed.expiresAt !== null &&
        (typeof parsed.expiresAt !== "number" ||
          !Number.isSafeInteger(parsed.expiresAt)))
    ) {
      window.sessionStorage.removeItem(
        `${LOCAL_DEVICE_PAIRING_STORAGE_PREFIX}${role}`,
      );
      return memoryValue;
    }

    const value: StoredLocalServerDevicePairing = {
      pairingToken: parsed.pairingToken,
      requestToken: parsed.requestToken,
      deviceToken: parsed.deviceToken,
      role,
      confirmationCode: parsed.confirmationCode,
      expiresAt: parsed.expiresAt,
    };
    localDevicePairingStorage.set(role, value);
    return value;
  } catch {
    return memoryValue;
  }
}

export function storeLocalServerDevicePairing(
  role: LocalServerDeviceRole,
  value: StoredLocalServerDevicePairing,
): void {
  localDevicePairingStorage.set(role, value);

  try {
    window.sessionStorage.setItem(
      `${LOCAL_DEVICE_PAIRING_STORAGE_PREFIX}${role}`,
      JSON.stringify(value),
    );
  } catch {
    // The in-memory copy still supports the current page when storage is blocked.
  }
}

export function clearStoredLocalServerDevicePairing(
  role: LocalServerDeviceRole,
): void {
  localDevicePairingStorage.delete(role);

  try {
    window.sessionStorage.removeItem(
      `${LOCAL_DEVICE_PAIRING_STORAGE_PREFIX}${role}`,
    );
  } catch {
    // Ignore storage access failures; the pending secrets are not reused in memory.
  }
}

function waitForPairingPoll(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, 1_000);
    const onAbort = () => {
      window.clearTimeout(timeout);
      reject(new DOMException("Device pairing was cancelled.", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export async function connectLocalServerDevicePairing(
  role: LocalServerDeviceRole,
  pairingToken: string | null,
  signal: AbortSignal,
  onConfirmationCode: (code: string) => void,
): Promise<{
  deviceId: string;
  sessionId: string;
  role: LocalServerDeviceRole;
  expiresAt: number;
}> {
  if (signal.aborted) {
    throw new DOMException("Device pairing was cancelled.", "AbortError");
  }

  const stored = readStoredLocalServerDevicePairing(role);
  let context: StoredLocalServerDevicePairing;

  if (pairingToken && LOCAL_PAIRING_TOKEN_PATTERN.test(pairingToken)) {
    if (
      stored?.pairingToken === pairingToken &&
      (stored.expiresAt === null || stored.expiresAt > Date.now())
    ) {
      context = stored;
    } else {
      const secrets = createLocalServerDevicePairingSecrets();
      context = {
        pairingToken,
        ...secrets,
        role,
        confirmationCode: null,
        expiresAt: null,
      };
      storeLocalServerDevicePairing(role, context);
    }
  } else if (
    !pairingToken &&
    stored &&
    (stored.expiresAt === null || stored.expiresAt > Date.now())
  ) {
    context = stored;
  } else {
    clearStoredLocalServerDevicePairing(role);
    throw new LocalServerApiError(
      stored ? "pairing_expired" : "invalid_pairing_token",
      stored
        ? "Срок действия QR-приглашения истёк. Попросите организатора показать новый код."
        : "QR-приглашение недействительно. Попросите организатора показать новый код.",
      stored ? 410 : 400,
    );
  }

  if (
    context.expiresAt === null ||
    context.confirmationCode === null ||
    context.expiresAt <= Date.now()
  ) {
    const handshake = await beginLocalServerDevicePairing(
      context.pairingToken,
      {
        requestToken: context.requestToken,
        deviceToken: context.deviceToken,
      },
    );
    if (handshake.role !== role) {
      clearStoredLocalServerDevicePairing(role);
      throw new LocalServerApiError(
        "pairing_role_mismatch",
        "QR-приглашение предназначено для другого типа устройства.",
        403,
      );
    }
    context = {
      ...context,
      ...handshake,
    };
    storeLocalServerDevicePairing(role, context);
    if (signal.aborted) {
      throw new DOMException("Device pairing was cancelled.", "AbortError");
    }
  }

  try {
    const url = new URL(window.location.href);
    if (url.hash) {
      url.hash = "";
      window.history.replaceState(
        window.history.state,
        "",
        `${url.pathname}${url.search}`,
      );
    }
  } catch {
    // Removing the fragment is a privacy improvement; pairing still works without it.
  }

  const confirmationCode = context.confirmationCode;
  const deadline = context.expiresAt;
  if (confirmationCode === null || deadline === null) {
    clearStoredLocalServerDevicePairing(role);
    throw new LocalServerApiError(
      "invalid_pairing_response",
      "Локальный сервер вернул неполные данные запроса на подключение.",
      502,
    );
  }

  onConfirmationCode(confirmationCode);

  while (!signal.aborted && Date.now() < deadline) {
    try {
      const result = await pollLocalServerDevicePairing(context);
      if (result.status === "approved") {
        if (
          result.device.role !== role ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            result.device.deviceId,
          )
        ) {
          clearStoredLocalServerDevicePairing(role);
          throw new LocalServerApiError(
            "invalid_pairing_response",
            "Локальный сервер вернул некорректное подтверждение устройства.",
            502,
          );
        }
        clearStoredLocalServerDevicePairing(role);
        return result.device;
      }
      if (result.status === "rejected") {
        clearStoredLocalServerDevicePairing(role);
        throw new LocalServerApiError(
          "pairing_rejected",
          "Организатор отклонил запрос на подключение.",
          410,
        );
      }
      if (result.status === "expired") {
        clearStoredLocalServerDevicePairing(role);
        throw new LocalServerApiError(
          "pairing_expired",
          "Срок действия запроса на подключение истёк.",
          410,
        );
      }
    } catch (error) {
      if (signal.aborted) {
        throw new DOMException("Device pairing was cancelled.", "AbortError");
      }
      if (
        error instanceof LocalServerApiError &&
        error.code !== "network_error" &&
        (error.status === null || error.status < 500)
      ) {
        throw error;
      }
      // A transient network/server error must not consume the pending request.
    }

    await waitForPairingPoll(signal);
  }

  if (signal.aborted) {
    throw new DOMException("Device pairing was cancelled.", "AbortError");
  }

  clearStoredLocalServerDevicePairing(role);
  throw new LocalServerApiError(
    "pairing_expired",
    "Срок действия QR-приглашения истёк.",
    410,
  );
}

export async function listLocalServerPendingDeviceRequests(
  sessionId: string,
): Promise<LocalServerPendingDeviceRequest[]> {
  const response = await requestJson<{
    requests: LocalServerPendingDeviceRequest[];
  }>(`/api/local/sessions/${encodeURIComponent(sessionId)}/devices/requests`);
  return response.requests;
}

export function decideLocalServerDeviceRequest(
  sessionId: string,
  requestId: string,
  decision: "approve" | "reject",
): Promise<{
  status: "approved" | "rejected";
  requestId: string;
  device?: {
    deviceId: string;
    role: LocalServerDeviceRole;
    expiresAt: number;
  };
}> {
  return requestJson(
    `/api/local/sessions/${encodeURIComponent(sessionId)}/devices/requests`,
    {
      method: "POST",
      body: JSON.stringify({ requestId, decision }),
    },
  );
}

export function revokeLocalServerDevice(
  sessionId: string,
  deviceId: string,
): Promise<{ revoked: true; deviceId: string }> {
  return requestJson(
    `/api/local/sessions/${encodeURIComponent(sessionId)}/devices/${encodeURIComponent(deviceId)}`,
    { method: "DELETE" },
  );
}

export function revokeAllLocalServerDevices(
  sessionId: string,
): Promise<{ revokedDevices: number; revokedPairings: number }> {
  return requestJson(
    `/api/local/sessions/${encodeURIComponent(sessionId)}/devices`,
    { method: "DELETE" },
  );
}

export function revokeLocalServerPendingPairings(
  sessionId: string,
): Promise<{ revokedPairings: number }> {
  return requestJson(
    "/api/local/sessions/" +
      encodeURIComponent(sessionId) +
      "/devices/pairings",
    { method: "DELETE" },
  );
}

export async function getLocalServerNetworkAddresses(): Promise<
  LocalServerNetworkAddress[]
> {
  const response = await requestJson<{
    addresses: LocalServerNetworkAddress[];
  }>("/api/local/network");
  return response.addresses;
}

export function submitLocalServerRemoteCommand(
  deviceId: string,
  input: LocalServerRemoteCommandInput,
): Promise<LocalServerRemoteCommandResponse> {
  return requestJson<LocalServerRemoteCommandResponse>(
    `/api/local/devices/${encodeURIComponent(deviceId)}/commands`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    [409, 422],
  );
}
