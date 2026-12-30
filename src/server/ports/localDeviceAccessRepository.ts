export type LocalDeviceRole = "viewer" | "remote";

export interface LocalDeviceSessionRecord {
  deviceId: string;
  sessionId: string;
  role: LocalDeviceRole;
  createdAt: number;
  expiresAt: number;
  lastSeenAt: number;
  revokedAt: number | null;
}

export interface CreateLocalDevicePairingInput {
  pairingId: string;
  sessionId: string;
  role: LocalDeviceRole;
  tokenHash: string;
  createdAt: number;
  expiresAt: number;
}

export interface ClaimLocalDevicePairingInput {
  tokenHash: string;
  deviceId: string;
  deviceTokenHash: string;
  now: number;
  deviceExpiresAt: number;
}

export type ClaimLocalDevicePairingResult =
  | {
      status: "claimed";
      deviceId: string;
      sessionId: string;
      role: LocalDeviceRole;
      expiresAt: number;
    }
  | { status: "invalid" }
  | { status: "expired" }
  | { status: "remote-busy" };

/**
 * Persistence boundary for short-lived LAN device invitations and sessions.
 *
 * Only token hashes are persisted. Pairing claims and remote-role exclusivity
 * must be checked atomically by the implementation.
 */
export interface LocalDeviceAccessRepository {
  createPairing(input: CreateLocalDevicePairingInput): Promise<boolean>;

  claimPairing(
    input: ClaimLocalDevicePairingInput,
  ): Promise<ClaimLocalDevicePairingResult>;

  authenticateDeviceSession(input: {
    deviceId: string;
    tokenHash: string;
    now: number;
  }): Promise<LocalDeviceSessionRecord | null>;

  listDeviceSessions(
    sessionId: string,
    now: number,
  ): Promise<LocalDeviceSessionRecord[]>;

  revokeDeviceSession(
    sessionId: string,
    deviceId: string,
    now: number,
  ): Promise<boolean>;

  revokeDeviceSessions(
    sessionId: string,
    now: number,
    role?: LocalDeviceRole,
  ): Promise<number>;

  revokePendingPairings(sessionId: string, now: number): Promise<number>;
}
