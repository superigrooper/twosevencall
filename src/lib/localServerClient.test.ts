import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bootstrapLocalServerHost,
  detectLocalServerProfile,
  listLocalServerSessions,
  LocalServerApiError,
  submitLocalServerCommand,
} from "@/lib/localServerClient";

afterEach(() => {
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
