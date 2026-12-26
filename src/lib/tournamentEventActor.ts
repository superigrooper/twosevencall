import type {
  TournamentEventActor,
  TournamentEventActorIdentity,
  TournamentEventActorSource,
} from "@/types/tournamentEventActor";

const DEVICE_ID_STORAGE_KEY = "twosevencall:device-id:v1";
const OPERATOR_NAME_STORAGE_KEY = "twosevencall:operator-name:v1";
let fallbackDeviceId: string | null = null;

function createDeviceId(): string {
  const value =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
  return `device-${value}`;
}

function getDeviceId(): string | undefined {
  if (typeof window === "undefined") return undefined;

  try {
    const stored = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (stored) return stored;
    const created = createDeviceId();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    fallbackDeviceId ??= createDeviceId();
    return fallbackDeviceId;
  }
}

export function getTournamentEventDeviceLabel(userAgent: string): string {
  const platform = /iPhone/i.test(userAgent)
    ? "iPhone"
    : /iPad/i.test(userAgent)
      ? "iPad"
      : /Android/i.test(userAgent)
        ? "Android"
        : /Macintosh|Mac OS X/i.test(userAgent)
          ? "macOS"
          : /Windows/i.test(userAgent)
            ? "Windows"
            : /Linux/i.test(userAgent)
              ? "Linux"
              : "Устройство";
  const normalizedUserAgent = userAgent.toLowerCase();
  const browser = normalizedUserAgent.includes("edg/")
    ? "Edge"
    : normalizedUserAgent.includes("edgios/")
      ? "Edge"
      : normalizedUserAgent.includes("firefox/") ||
          normalizedUserAgent.includes("fxios/")
        ? "Firefox"
        : normalizedUserAgent.includes("chrome/") ||
            normalizedUserAgent.includes("crios/")
          ? "Chrome"
          : normalizedUserAgent.includes("safari/")
            ? "Safari"
            : "Браузер";

  return `${platform} · ${browser}`;
}

export function getStoredTournamentOperatorName(
  defaultName = "Организатор",
): string {
  if (typeof window === "undefined") return defaultName;
  try {
    return (
      window.localStorage.getItem(OPERATOR_NAME_STORAGE_KEY)?.trim() ||
      defaultName
    );
  } catch {
    return defaultName;
  }
}

export function setStoredTournamentOperatorName(value: string): void {
  if (typeof window === "undefined") return;
  const name = value.trim().slice(0, 80);
  try {
    if (name) {
      window.localStorage.setItem(OPERATOR_NAME_STORAGE_KEY, name);
    } else {
      window.localStorage.removeItem(OPERATOR_NAME_STORAGE_KEY);
    }
  } catch {
    // Event attribution remains available with a generic role name.
  }
}

export function getTournamentEventActor(
  source: TournamentEventActorSource,
  identity?: TournamentEventActorIdentity,
): TournamentEventActor {
  if (source === "system") {
    return {
      source,
      actorName: "Система",
      deviceLabel: "Автоматическая операция",
    };
  }

  const defaultName = source === "app" ? "Организатор" : "Оператор пульта";
  const actorName =
    identity?.actorName?.trim().slice(0, 80) ||
    getStoredTournamentOperatorName(defaultName);
  const deviceId = identity?.deviceId?.trim().slice(0, 128) || getDeviceId();
  const deviceLabel =
    identity?.deviceLabel?.trim().slice(0, 100) ||
    (typeof window === "undefined"
      ? source === "app"
        ? "Устройство приложения"
        : "Мобильный пульт"
      : getTournamentEventDeviceLabel(window.navigator.userAgent));

  return {
    source,
    actorName,
    ...(deviceId ? { deviceId } : {}),
    deviceLabel,
  };
}

export function getTournamentEventActorIdentity(
  source: "app" | "remote",
): TournamentEventActorIdentity {
  const actor = getTournamentEventActor(source);
  return {
    actorName: actor.actorName,
    ...(actor.deviceId ? { deviceId: actor.deviceId } : {}),
    ...(actor.deviceLabel ? { deviceLabel: actor.deviceLabel } : {}),
  };
}
