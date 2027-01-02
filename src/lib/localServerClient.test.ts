// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bootstrapLocalServerHost,
  connectLocalServerDevicePairing,
  detectLocalServerProfile,
  LocalServerApiError,
  listLocalServerSessions,
  submitLocalServerCommand,
} from "@/lib/localServerClient";

afterEach(() => {
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("detectLocalServerProfile", () => {
  it("detects the local SQLite profile without caching the response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "ok",
          profile: "local",
          storage: "sqlite",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(detectLocalServerProfile()).resolves.toEqual({
      profile: "local",
      storage: "sqlite",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/local/health",
      expect.objectContaining({
        cache: "no-store",
        credentials: "same-origin",
      }),
    );
  });

  it("treats a disabled local profile as the existing web profile", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 404 })),
    );

    await expect(detectLocalServerProfile()).resolves.toEqual({
      profile: "web",
    });
  });

  it("distinguishes an unavailable local server from the web profile", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status: "unavailable",
            code: "LOCAL_STORAGE_UNAVAILABLE",
          }),
          {
            status: 503,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ),
    );

    await expect(detectLocalServerProfile()).resolves.toEqual({
      profile: "unavailable",
      code: "LOCAL_STORAGE_UNAVAILABLE",
    });
  });

  it("reports network failures as unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(detectLocalServerProfile()).resolves.toEqual({
      profile: "unavailable",
      code: "network_error",
    });
  });
});

describe("local server device pairing approval", () => {
  it("resumes a pending approval from sessionStorage after the QR fragment is gone", async () => {
    window.sessionStorage.clear();
    let randomSequence = 0;
    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array) => {
        randomSequence += 1;
        bytes.forEach((_, index) => {
          bytes[index] = (randomSequence * 31 + index) % 256;
        });
        return bytes;
      },
    });

    const pairingToken = "P".repeat(43);
    const expiresAt = Date.now() + 120_000;
    const firstAttempt = new AbortController();
    let beginBody: Record<string, string> | null = null;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<
          string,
          string
        >;

          if (url === "/api/local/devices/claim") {
            beginBody = body;
            firstAttempt.abort();
            return new Response(
              JSON.stringify({
                request: {
                  role: "viewer",
                  confirmationCode: "482915",
                  expiresAt,
                  status: "pending",
                },
              }),
              {
                status: 202,
                headers: { "Content-Type": "application/json" },
              },
            );
          }
  
          if (url === "/api/local/devices/claim/status") {
            return new Response(
              JSON.stringify({
                status: "approved",
                device: {
                  deviceId: "123e4567-e89b-42d3-a456-426614174000",
                  sessionId: "session-1",
                  role: "viewer",
                  expiresAt: Date.now() + 60 * 60_000,
                },
              }),
              {
                status: 200,
                headers: { "Content-Type": "application/json" },
              },
            );
          }
  
          throw new Error(`Unexpected request: ${url}`);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      connectLocalServerDevicePairing(
        "viewer",
        pairingToken,
        firstAttempt.signal,
        vi.fn(),
      ),
    ).rejects.toMatchObject({ name: "AbortError" });

    const stored = JSON.parse(
      window.sessionStorage.getItem(
        "twosevencall:local-device-pairing:viewer",
      ) ?? "null",
    ) as {
      pairingToken: string;
      requestToken: string;
      deviceToken: string;
      confirmationCode: string;
    } | null;
    expect(stored).toMatchObject({
      pairingToken,
      confirmationCode: "482915",
    });
    expect(stored?.requestToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(stored?.deviceToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(beginBody).toMatchObject({
      token: pairingToken,
      requestToken: stored?.requestToken,
      deviceToken: stored?.deviceToken,
    });

    const onConfirmationCode = vi.fn();
    await expect(
      connectLocalServerDevicePairing(
        "viewer",
        null,
        new AbortController().signal,
        onConfirmationCode,
      ),
    ).resolves.toMatchObject({
      deviceId: "123e4567-e89b-42d3-a456-426614174000",
      sessionId: "session-1",
      role: "viewer",
    });

    expect(onConfirmationCode).toHaveBeenCalledWith("482915");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const pollBody = JSON.parse(
      String(fetchMock.mock.calls[1]?.[1]?.body),
    ) as Record<string, string>;
    expect(pollBody).toEqual({
      requestToken: stored?.requestToken,
      deviceToken: stored?.deviceToken,
    });
    expect(
      window.sessionStorage.getItem(
        "twosevencall:local-device-pairing:viewer",
      ),
    ).toBeNull();
  });
});

describe("local server host API", () => {
  it("exchanges the bootstrap secret through an Authorization header", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          authenticated: true,
          role: "host",
          expiresInSeconds: 86400,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(bootstrapLocalServerHost("local-secret")).resolves.toEqual({
      authenticated: true,
      role: "host",
      expiresInSeconds: 86400,
    });

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    const headers = new Headers(init?.headers);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/local/auth/bootstrap",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      }),
    );
    expect(headers.get("Authorization")).toBe("Bearer local-secret");
    expect(headers.has("Content-Type")).toBe(false);
  });

  it("sends authenticated reads without enabling browser caching", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessions: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(listLocalServerSessions()).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/local/sessions",
      expect.objectContaining({
        credentials: "same-origin",
        cache: "no-store",
      }),
    );
  });

  it("preserves status and server error details for authentication failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: "unauthorized",
            message: "Требуется активная сессия организатора.",
          }),
          {
            status: 401,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ),
    );

    await expect(listLocalServerSessions()).rejects.toMatchObject({
      name: "LocalServerApiError",
      code: "unauthorized",
      status: 401,
      details: {
        error: "unauthorized",
      },
    });
  });

  it("returns rejected command receipts as typed domain results", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status: "rejected",
            current: null,
            receipt: {
              commandId: "command-1234567890",
              status: "rejected",
              revision: 3,
              code: "draft_required",
              message: "Турнир уже запущен.",
              processedAt: 123,
            },
            code: "draft_required",
            message: "Турнир уже запущен.",
          }),
          {
            status: 422,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ),
    );

    await expect(
      submitLocalServerCommand("session-1", {
        commandId: "command-1234567890",
        expectedRevision: 3,
        command: { type: "tournament.start" },
      }),
    ).resolves.toMatchObject({
      status: "rejected",
      receipt: { code: "draft_required", revision: 3 },
    });
  });

  it("returns revision conflicts with the latest server state", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status: "conflict",
            current: { session: { id: "session-1" }, revision: 4 },
            error: "revision_conflict",
            message: "Турнир уже изменился.",
          }),
          {
            status: 409,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ),
    );

    await expect(
      submitLocalServerCommand("session-1", {
        commandId: "command-1234567890",
        expectedRevision: 3,
        command: { type: "tournament.start" },
      }),
    ).resolves.toMatchObject({
      status: "conflict",
      current: { revision: 4 },
      error: "revision_conflict",
    });
  });

  it("rejects an empty bootstrap secret before making a request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    expect(() => bootstrapLocalServerHost("")).toThrow(LocalServerApiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
