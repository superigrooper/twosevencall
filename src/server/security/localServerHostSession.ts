import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const LOCAL_SERVER_HOST_SESSION_COOKIE = "twosevencall_local_host";
export const LOCAL_SERVER_HOST_SESSION_TTL_SECONDS = 24 * 60 * 60;

const SECRET_FILE_NAME = ".local-server-host-session-key";
const SECRET_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

interface LocalServerHostSessionPayload {
  version: 1;
  issuedAt: number;
  expiresAt: number;
  nonce: string;
}

interface LocalServerBootstrapEnvironment {
  TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN?: string;
}

function readExistingSecret(dataDirectory: string): Buffer {
  const secret = readFileSync(join(dataDirectory, SECRET_FILE_NAME));
  if (secret.byteLength !== SECRET_BYTES) {
    throw new Error("Local server host-session key has an invalid length.");
  }

  return secret;
}

function getOrCreateSecret(dataDirectory: string): Buffer {
  try {
    return readExistingSecret(dataDirectory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }

  const secret = randomBytes(SECRET_BYTES);
  const secretPath = join(dataDirectory, SECRET_FILE_NAME);

  try {
    writeFileSync(secretPath, secret, {
      flag: "wx",
      mode: 0o600,
    });
    return secret;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      throw error;
    }
  }

  return readExistingSecret(dataDirectory);
}

function getExistingSecret(dataDirectory: string): Buffer | null {
  try {
    return readExistingSecret(dataDirectory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }

    return null;
  }
}

export function getConfiguredLocalServerBootstrapToken(
  env: LocalServerBootstrapEnvironment = process.env,
): string | null {
  const token = env.TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN?.trim();
  return token && TOKEN_PATTERN.test(token) ? token : null;
}

export function verifyLocalServerBootstrapToken(
  candidate: string | null,
  configuredToken: string | null,
): boolean {
  if (
    !candidate ||
    !configuredToken ||
    !TOKEN_PATTERN.test(candidate) ||
    !TOKEN_PATTERN.test(configuredToken)
  ) {
    return false;
  }

  return timingSafeEqual(
    Buffer.from(candidate, "utf8"),
    Buffer.from(configuredToken, "utf8"),
  );
}

export function createLocalServerHostSessionCookie(
  dataDirectory: string,
  now = Date.now(),
): string {
  const issuedAt = Math.floor(now / 1_000);
  const payload: LocalServerHostSessionPayload = {
    version: 1,
    issuedAt,
    expiresAt: issuedAt + LOCAL_SERVER_HOST_SESSION_TTL_SECONDS,
    nonce: randomBytes(12).toString("base64url"),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const signature = createHmac("sha256", getOrCreateSecret(dataDirectory))
    .update(encodedPayload, "utf8")
    .digest("base64url");

  return `${encodedPayload}.${signature}`;
}

export function verifyLocalServerHostSessionCookie(
  cookieValue: string | null,
  dataDirectory: string,
  now = Date.now(),
): boolean {
  if (!cookieValue || cookieValue.length > 1_024) return false;

  const parts = cookieValue.split(".");
  if (parts.length !== 2 || !parts[0] || !TOKEN_PATTERN.test(parts[1])) {
    return false;
  }

  const secret = getExistingSecret(dataDirectory);
  if (!secret) return false;

  try {
    const expectedSignature = createHmac("sha256", secret)
      .update(parts[0], "utf8")
      .digest();
    const suppliedSignature = Buffer.from(parts[1], "base64url");

    if (
      suppliedSignature.byteLength !== expectedSignature.byteLength ||
      !timingSafeEqual(suppliedSignature, expectedSignature)
    ) {
      return false;
    }

    const payload = JSON.parse(
      Buffer.from(parts[0], "base64url").toString("utf8"),
    ) as Partial<LocalServerHostSessionPayload>;
    const nowSeconds = Math.floor(now / 1_000);

    return (
      payload.version === 1 &&
      Number.isSafeInteger(payload.issuedAt) &&
      Number.isSafeInteger(payload.expiresAt) &&
      typeof payload.issuedAt === "number" &&
      typeof payload.expiresAt === "number" &&
      payload.issuedAt <= nowSeconds + 60 &&
      payload.expiresAt > nowSeconds &&
      payload.expiresAt - payload.issuedAt ===
        LOCAL_SERVER_HOST_SESSION_TTL_SECONDS &&
      typeof payload.nonce === "string" &&
      /^[A-Za-z0-9_-]{16}$/.test(payload.nonce)
    );
  } catch {
    return false;
  }
}
