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

export interface LocalServerDevicePairingRequest {
  requestId: string;
  deviceId: string;
  sessionId: string;
  role: LocalServerDeviceRole;
  confirmationCode: string;
  createdAt: number;
  expiresAt: number;
}

export interface LocalServerDevicePairingApproval {
  requestId: string;
  requestToken: string;
  role: LocalServerDeviceRole;
  confirmationCode: string;
  expiresAt: number;
}

export interface LocalServerDevicePairing {
  token: string;
  role: LocalServerDeviceRole;
  createdAt: number;
  expiresAt: number;
}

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

export async function listLocalServerPendingDeviceRequests(
  sessionId: string,
): Promise<LocalServerDevicePairingRequest[]> {
  const response = await requestJson<{
    requests: LocalServerDevicePairingRequest[];
  }>(`/api/local/sessions/${encodeURIComponent(sessionId)}/devices/requests`);
  return response.requests;
}

export function approveLocalServerDevicePairingRequest(
  sessionId: string,
  requestId: string,
): Promise<{
  status: "approved";
  device: Pick<
    LocalServerDeviceSession,
    "deviceId" | "sessionId" | "role" | "expiresAt"
  >;
}> {
  return requestJson(
    `/api/local/sessions/${encodeURIComponent(sessionId)}/devices/requests/${encodeURIComponent(requestId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ action: "approve" }),
    },
  );
}

export function rejectLocalServerDevicePairingRequest(
  sessionId: string,
  requestId: string,
): Promise<{ status: "rejected" }> {
  return requestJson(
    `/api/local/sessions/${encodeURIComponent(sessionId)}/devices/requests/${encodeURIComponent(requestId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ action: "reject" }),
    },
  );
}

const localDevicePairingRequestPromises = new Map<
  string,
  Promise<LocalServerDevicePairingApproval>
>();

export function createLocalServerDevicePairingRequest(
  pairingToken: string,
  expectedRole: LocalServerDeviceRole,
): Promise<LocalServerDevicePairingApproval> {
  const existing = localDevicePairingRequestPromises.get(pairingToken);
  if (existing) return existing;

  const pending = requestJson<{
    request: LocalServerDevicePairingApproval & { role: LocalServerDeviceRole };
  }>("/api/local/devices/claim", {
    method: "POST",
    body: JSON.stringify({ token: pairingToken }),
  })
    .then(({ request: pairingRequest }) => {
      if (pairingRequest.role !== expectedRole) {
        throw new LocalServerApiError(
          "pairing_role_mismatch",
          "Приглашение предназначено для другого типа устройства.",
          403,
        );
      }

      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          pairingRequest.requestId,
        ) ||
        !/^[A-Za-z0-9_-]{43}$/.test(pairingRequest.requestToken) ||
        !/^\d{6}$/.test(pairingRequest.confirmationCode) ||
        !Number.isSafeInteger(pairingRequest.expiresAt) ||
        pairingRequest.expiresAt <= Date.now()
      ) {
        throw new LocalServerApiError(
          "invalid_pairing_response",
          "Локальный сервер вернул некорректный запрос на подключение.",
          502,
        );
      }

      return pairingRequest;
    })
    .finally(() => localDevicePairingRequestPromises.delete(pairingToken));

  localDevicePairingRequestPromises.set(pairingToken, pending);
  return pending;
}

export async function waitForLocalServerDevicePairingApproval(
  pairingRequest: LocalServerDevicePairingApproval,
  signal: AbortSignal,
): Promise<
  Pick<
    LocalServerDeviceSession,
    "deviceId" | "sessionId" | "role" | "expiresAt"
  >
> {
  const requestUrl = `/api/local/devices/pairing-requests/${encodeURIComponent(pairingRequest.requestId)}`;

  while (!signal.aborted) {
    if (Date.now() >= pairingRequest.expiresAt) {
      throw new LocalServerApiError(
        "pairing_expired",
        "Срок действия запроса на подключение истёк.",
        410,
      );
    }

    const response = await requestJson<{
      status: "pending" | "approved";
      device?: Pick<
        LocalServerDeviceSession,
        "deviceId" | "sessionId" | "role" | "expiresAt"
      >;
    }>(requestUrl, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${pairingRequest.requestToken}`,
        },
        signal,
      },
    );

    if (response.status === "approved" && response.device) {
      if (
        response.device.role !== pairingRequest.role ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          response.device.deviceId,
        )
      ) {
        throw new LocalServerApiError(
          "invalid_pairing_response",
          "Ответ о подтверждении устройства имеет неверный формат.",
          502,
        );
      }
      return response.device;
    }

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        signal.removeEventListener("abort", abortWait);
        resolve();
      }, 1_250);
      const abortWait = () => {
        window.clearTimeout(timeout);
        reject(
          new DOMException("Pairing approval was cancelled.", "AbortError"),
        );
      };
      signal.addEventListener("abort", abortWait, { once: true });
    });
  }

  throw new DOMException("Pairing approval was cancelled.", "AbortError");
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
