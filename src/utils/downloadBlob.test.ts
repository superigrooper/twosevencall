// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import downloadBlob from "./downloadBlob";

const objectUrl = "blob:twosevencall-download";

describe("downloadBlob", () => {
  let createObjectURL: ReturnType<typeof vi.fn>;
  let revokeObjectURL: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    createObjectURL = vi.fn(() => objectUrl);
    revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("creates and clicks a hidden download link, then removes it and revokes its URL", async () => {
    const blob = new Blob(["Tournament report"], { type: "application/pdf" });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    downloadBlob(blob, "tournament-report.pdf");

    const anchor = document.querySelector<HTMLAnchorElement>(
      '[data-file-download="true"]',
    );

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(anchor).not.toBeNull();

    if (!anchor) {
      throw new Error("Download link was not created");
    }

    expect(anchor.getAttribute("href")).toBe(objectUrl);
    expect(anchor.download).toBe("tournament-report.pdf");
    expect(anchor.hidden).toBe(true);
    expect(anchor.parentElement).toBe(document.body);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(999);

    expect(anchor.isConnected).toBe(true);
    expect(revokeObjectURL).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);

    expect(anchor.isConnected).toBe(false);
    expect(revokeObjectURL).toHaveBeenCalledWith(objectUrl);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
  });
});
