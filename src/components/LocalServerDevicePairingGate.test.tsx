// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { beginMock, createSecretsMock, pollMock } = vi.hoisted(() => ({
  beginMock: vi.fn(),
  createSecretsMock: vi.fn(() => ({
    requestToken: "b".repeat(43),
    deviceToken: "c".repeat(43),
  })),
  pollMock: vi.fn(),
}));

vi.mock("@/lib/localServerClient", () => ({
  beginLocalServerDevicePairing: beginMock,
  createLocalServerDevicePairingSecrets: createSecretsMock,
  pollLocalServerDevicePairing: pollMock,
  LocalServerApiError: class LocalServerApiError extends Error {
    constructor(message: string) {
      super(message);
    }
  },
}));

import LocalServerDevicePairingGate from "@/components/LocalServerDevicePairingGate";
import { LanguageProvider } from "@/i18n/LanguageProvider";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("LocalServerDevicePairingGate", () => {
  it("shows a confirmation code and opens the device page only after Host approval", async () => {
    window.history.replaceState(
      null,
      "",
      `/tournaments/tv?mode=local#${"a".repeat(43)}`,
    );
    beginMock.mockResolvedValue({
      requestToken: "b".repeat(43),
      deviceToken: "c".repeat(43),
      role: "viewer",
      confirmationCode: "321654",
      expiresAt: Date.now() + 120_000,
    });
    pollMock
      .mockResolvedValueOnce({
        status: "pending",
        expiresAt: Date.now() + 120_000,
      })
      .mockResolvedValueOnce({
        status: "approved",
        device: {
          deviceId: "00000000-0000-4000-8000-000000000001",
          sessionId: "session-1",
          role: "viewer",
          expiresAt: Date.now() + 12 * 60 * 60_000,
        },
      });

    render(
      <StrictMode>
        <LanguageProvider>
          <LocalServerDevicePairingGate deviceRole="viewer">
            {(deviceId) => <p>TV VIEWER {deviceId}</p>}
          </LocalServerDevicePairingGate>
        </LanguageProvider>
      </StrictMode>,
    );

    expect(await screen.findByText("321 654")).toBeTruthy();
    expect(
      screen.getByText("Ожидаем подтверждения организатора…"),
    ).toBeTruthy();
    expect(screen.queryByText(/TV VIEWER/)).toBeNull();

    await waitFor(
      () => {
        expect(
          screen.getByText("TV VIEWER 00000000-0000-4000-8000-000000000001"),
        ).toBeTruthy();
      },
      { timeout: 5_000, interval: 100 },
    );

    expect(beginMock).toHaveBeenCalledOnce();
    expect(beginMock).toHaveBeenCalledWith(
      "a".repeat(43),
      expect.objectContaining({
        requestToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
        deviceToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      }),
    );
    expect(pollMock).toHaveBeenCalledTimes(2);
    expect(window.location.hash).toBe("");
    expect(window.location.search).toContain(
      "deviceId=00000000-0000-4000-8000-000000000001",
    );
  });

  it("reuses the same short-lived device secrets after a page reload", async () => {
    window.history.replaceState(
      null,
      "",
      `/tournaments/tv?mode=local#${"g".repeat(43)}`,
    );
    beginMock.mockResolvedValue({
      requestToken: "h".repeat(43),
      deviceToken: "i".repeat(43),
      role: "viewer",
      confirmationCode: "111222",
      expiresAt: Date.now() + 120_000,
    });
    pollMock.mockResolvedValue({
      status: "pending",
      expiresAt: Date.now() + 120_000,
    });

    const firstRender = render(
      <LanguageProvider>
        <LocalServerDevicePairingGate deviceRole="viewer">
          {(deviceId) => <p>TV VIEWER {deviceId}</p>}
        </LocalServerDevicePairingGate>
      </LanguageProvider>,
    );

    expect(await screen.findByText("111 222")).toBeTruthy();
    const firstSecrets = beginMock.mock.calls[0]?.[1];
    expect(firstSecrets).toMatchObject({
      requestToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      deviceToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    });
    firstRender.unmount();

    render(
      <LanguageProvider>
        <LocalServerDevicePairingGate deviceRole="viewer">
          {(deviceId) => <p>TV VIEWER {deviceId}</p>}
        </LocalServerDevicePairingGate>
      </LanguageProvider>,
    );

    expect(await screen.findByText("111 222")).toBeTruthy();
    expect(beginMock).toHaveBeenCalledTimes(2);
    expect(beginMock.mock.calls[1]?.[1]).toEqual(firstSecrets);
    expect(createSecretsMock).toHaveBeenCalledOnce();
  });

  it("does not render a device page when the Host rejects the request", async () => {
    window.history.replaceState(
      null,
      "",
      `/tournaments/remote?mode=local#${"d".repeat(43)}`,
    );
    beginMock.mockResolvedValue({
      requestToken: "e".repeat(43),
      deviceToken: "f".repeat(43),
      role: "remote",
      confirmationCode: "654321",
      expiresAt: Date.now() + 120_000,
    });
    pollMock
      .mockResolvedValueOnce({
        status: "pending",
        expiresAt: Date.now() + 120_000,
      })
      .mockResolvedValueOnce({ status: "rejected" });

    render(
      <LanguageProvider>
        <LocalServerDevicePairingGate deviceRole="remote">
          {(deviceId) => <p>REMOTE CONTROL {deviceId}</p>}
        </LocalServerDevicePairingGate>
      </LanguageProvider>,
    );

    expect(await screen.findByText("654 321")).toBeTruthy();
    expect(
      await screen.findByText(
        "Организатор отклонил запрос. Можно повторно отсканировать тот же QR, пока приглашение не истекло.",
        {},
        { timeout: 4_000 },
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/REMOTE CONTROL/)).toBeNull();
  });
});
